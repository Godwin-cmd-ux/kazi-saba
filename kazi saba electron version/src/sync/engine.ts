import type { LocalStore, OperationType, RecordRow } from "../db/store.js";
import {
  SyncAuthError,
  SyncHttpError,
  SyncUnsupportedError,
  type ConnectivityState,
  type OperationInput,
  type OperationResult,
  type SyncClient,
} from "./client.js";

export type SyncPhase =
  | "idle"
  | "uploading"
  | "downloading"
  | "complete"
  | "failed"
  | "offline"
  | "unauthenticated"
  | "unsupported";

export type SyncStatus = {
  phase: SyncPhase;
  online: boolean;
  pending: number;
  pendingCreate: number;
  pendingUpdate: number;
  pendingDelete: number;
  conflicts: number;
  rejected: number;
  lastSyncedAt: string | null;
  lastSnapshotAt: string | null;
  lastError: string | null;
};

export type SyncReport = {
  skipped: boolean;
  uploaded: number;
  failed: number;
  conflicts: number;
  rejected: number;
  snapshotRows: number | null;
  phase: SyncPhase;
  error?: string;
};

export type SyncEngineOptions = {
  store: LocalStore;
  client: Pick<SyncClient, "manifest" | "snapshotPage" | "submitOperations" | "membership">;
  deviceId: string;
  batchSize?: number;
  maxBackoffMs?: number;
  fullSnapshotIntervalMs?: number;
  /** How long a downloaded snapshot stays fresh enough to skip a refresh. */
  snapshotMaxAgeMs?: number;
  pageSize?: number;
  maxRounds?: number;
  now?: () => Date;
  random?: () => number;
  logger?: (message: string, detail?: unknown) => void;
};

export type SyncListener = (status: SyncStatus) => void;

function isAuthError(error: unknown): boolean {
  return error instanceof SyncAuthError || (error instanceof SyncHttpError && (error.status === 401 || error.status === 403));
}

function isUnsupported(error: unknown): boolean {
  return error instanceof SyncUnsupportedError || (error instanceof SyncHttpError && error.status === 404);
}

/**
 * ONE global synchronization engine for the whole application. It is not tied
 * to any page or module: it drains the single outbox written by every
 * department, then refreshes the snapshot.
 */
export class SyncEngine {
  private readonly store: LocalStore;
  private readonly client: Pick<
    SyncClient,
    "manifest" | "snapshotPage" | "submitOperations" | "membership"
  >;
  private readonly deviceId: string;
  private readonly batchSize: number;
  private readonly maxBackoffMs: number;
  private readonly fullSnapshotIntervalMs: number;
  private readonly snapshotMaxAgeMs: number;
  private readonly pageSize: number;
  private readonly maxRounds: number;
  private readonly now: () => Date;
  private readonly random: () => number;
  private readonly logger: (message: string, detail?: unknown) => void;

  private listeners = new Set<SyncListener>();
  private running = false;
  private phase: SyncPhase = "idle";
  private online = true;
  private lastError: string | null = null;

  constructor(options: SyncEngineOptions) {
    this.store = options.store;
    this.client = options.client;
    this.deviceId = options.deviceId;
    this.batchSize = Math.max(1, Math.min(options.batchSize ?? 50, 200));
    this.maxBackoffMs = options.maxBackoffMs ?? 5 * 60 * 1000;
    this.fullSnapshotIntervalMs = options.fullSnapshotIntervalMs ?? 24 * 60 * 60 * 1000;
    this.snapshotMaxAgeMs = options.snapshotMaxAgeMs ?? 15 * 60 * 1000;
    this.pageSize = Math.max(1, Math.min(options.pageSize ?? 500, 1000));
    this.maxRounds = options.maxRounds ?? 50;
    this.now = options.now ?? (() => new Date());
    this.random = options.random ?? Math.random;
    this.logger = options.logger ?? (() => {});
  }

  subscribe(listener: SyncListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    const status = this.status();
    for (const listener of this.listeners) {
      try {
        listener(status);
      } catch {
        // A UI listener must never break synchronization.
      }
    }
  }

  private setPhase(phase: SyncPhase, error?: string | null): void {
    this.phase = phase;
    if (error !== undefined) this.lastError = error;
    this.emit();
  }

  status(): SyncStatus {
    const counts = this.store.pendingCounts();
    return {
      phase: this.phase,
      online: this.online,
      pending: counts.total,
      pendingCreate: counts.create,
      pendingUpdate: counts.update,
      pendingDelete: counts.delete,
      conflicts: counts.conflict,
      rejected: counts.rejected,
      lastSyncedAt: this.store.getMeta("sync.lastSyncedAt"),
      lastSnapshotAt: this.store.getMeta("snapshot.lastCompletedAt"),
      lastError: this.lastError,
    };
  }

  /** Called once at startup: operations interrupted by a crash become pending. */
  recover(): number {
    return (
      this.store.recoverInterruptedOperations() + this.store.requeueServerStampRejections()
    );
  }

  private backoffMs(attempts: number): number {
    const base = Math.min(this.maxBackoffMs, 1000 * 2 ** Math.min(attempts, 8));
    return Math.round(base * (0.5 + this.random() * 0.5));
  }

  private toInput(operation: ReturnType<LocalStore["listOutbox"]>[number]): OperationInput {
    return {
      id: operation.id,
      type: operation.operation,
      resource: operation.resource,
      recordId: operation.recordId,
      payload: operation.payload,
      baseVersion: operation.baseVersion,
      createdAt: operation.createdAt,
    };
  }

  private applyResult(
    operation: ReturnType<LocalStore["listOutbox"]>[number],
    result: OperationResult | undefined,
  ): "uploaded" | "failed" | "conflict" | "rejected" {
    if (!result) {
      this.store.markRetry(operation.id, operation.attempts + 1, "No acknowledgement from backend", this.backoffMs(operation.attempts + 1));
      return "failed";
    }

    switch (result.status) {
      case "applied":
      case "duplicate": {
        if (result.record) {
          this.store.applyServerRecord(operation.resource, result.record);
        } else if (operation.operation === "DELETE") {
          this.store.applyServerDeletion(operation.resource, operation.recordId);
        }
        this.store.markSynced(operation.id);
        return "uploaded";
      }
      case "conflict":
        this.store.markConflict(operation, result.record ?? null);
        return "conflict";
      case "rejected":
        this.store.markRejected(operation.id, result.error ?? "Rejected by the backend");
        return "rejected";
      default:
        this.store.markRetry(
          operation.id,
          operation.attempts + 1,
          result.error ?? "Backend asked the desktop to retry",
          this.backoffMs(operation.attempts + 1),
        );
        return "failed";
    }
  }

  private async uploadPending(): Promise<{
    uploaded: number;
    failed: number;
    conflicts: number;
    rejected: number;
  }> {
    const totals = { uploaded: 0, failed: 0, conflicts: 0, rejected: 0 };

    for (let round = 0; round < this.maxRounds; round += 1) {
      const operations = this.store.listOutbox({
        statuses: ["PENDING", "FAILED"],
        dueAt: this.now(),
        limit: this.batchSize,
      });
      if (operations.length === 0) break;

      this.store.markInFlight(operations.map((operation) => operation.id));

      let results: OperationResult[];
      try {
        const response = await this.client.submitOperations(
          operations.map((operation) => this.toInput(operation)),
          this.deviceId,
        );
        results = response.results;
      } catch (error) {
        const message = error instanceof Error ? error.message : "Synchronization request failed";
        for (const operation of operations) {
          this.store.markRetry(operation.id, operation.attempts + 1, message, this.backoffMs(operation.attempts + 1));
        }
        this.logger("upload failed", { message, count: operations.length });
        throw error;
      }

      const byId = new Map(results.map((result) => [result.id, result]));
      let progressed = false;
      for (const operation of operations) {
        const outcome = this.applyResult(operation, byId.get(operation.id));
        totals[outcome === "uploaded" ? "uploaded" : outcome === "conflict" ? "conflicts" : outcome === "rejected" ? "rejected" : "failed"] += 1;
        if (outcome === "uploaded" || outcome === "conflict" || outcome === "rejected") progressed = true;
      }

      this.emit();
      if (!progressed) break;
      if (results.length === 0) break;
    }

    return totals;
  }

  /**
   * Downloads the authorized cloud dataset. Every page is fetched and
   * validated before the local snapshot is touched, so a failed download
   * leaves the previous snapshot intact.
   */
  async refreshSnapshot(options: { full?: boolean } = {}): Promise<number> {
    const manifest = await this.client.manifest();
    const lastFullAt = this.store.getMeta("snapshot.lastFullAt");
    const since = this.store.getMeta("snapshot.serverTime");
    const stale =
      !lastFullAt || this.now().getTime() - new Date(lastFullAt).getTime() > this.fullSnapshotIntervalMs;
    // Incremental refresh needs a previous snapshot and backend support.
    const full = options.full ?? (manifest.supportsIncremental === false ? true : !since || stale);

    const resources: Record<string, RecordRow[]> = {};
    for (const resource of manifest.resources) {
      const rows: RecordRow[] = [];
      let cursor: string | null = null;
      let pages = 0;
      do {
        const page = await this.client.snapshotPage(resource.name, {
          cursor,
          since: full ? null : since,
          limit: this.pageSize,
        });
        rows.push(...page.rows);
        cursor = page.nextCursor;
        pages += 1;
        if (pages > 5000) throw new Error(`Snapshot for ${resource.name} exceeded 5000 pages`);
      } while (cursor);
      resources[resource.name] = rows;
    }

    const applied = this.store.applySnapshot({
      serverTime: manifest.serverTime,
      mode: full ? "full" : "incremental",
      resources,
      allowedResources: manifest.resources.map((resource) => resource.name),
    });

    // Role membership has composite keys and no `id`, so it travels through a
    // dedicated feed. It is only requested when this user may administer
    // accounts or roles; a failure must not invalidate the snapshot.
    const mayAdminister = manifest.resources.some(
      (resource) => resource.name === "User" || resource.name === "Role",
    );
    if (mayAdminister) {
      try {
        const membership = await this.client.membership();
        this.store.replaceMembership(membership);
      } catch (error) {
        if (error instanceof SyncAuthError) throw error;
        this.logger("membership refresh skipped", { error: String(error) });
      }
    }

    const completedAt = this.now().toISOString();
    this.store.setMeta("snapshot.lastAt", completedAt);
    if (full) this.store.setMeta("snapshot.lastFullAt", completedAt);
    this.logger("snapshot applied", {
      mode: full ? "full" : "incremental",
      rows: applied.rowCount,
      skipped: applied.failedResources.map((entry) => entry.resource),
    });
    return applied.rowCount;
  }

  async syncNow(options: { forceSnapshot?: boolean } = {}): Promise<SyncReport> {
    const baseReport: SyncReport = {
      skipped: false,
      uploaded: 0,
      failed: 0,
      conflicts: 0,
      rejected: 0,
      snapshotRows: null,
      phase: this.phase,
    };

    if (this.running) return { ...baseReport, skipped: true };
    this.running = true;
    try {
      this.recover();
      this.setPhase("uploading", null);

      const upload = await this.uploadPending();
      Object.assign(baseReport, upload);

      // Conflicts and rejections wait for the user and must not stop downloads.
      const remaining = this.store.retryablePendingCount();
      const neverSynced = this.store.getMeta("snapshot.lastCompletedAt") === null;
      const lastSnapshotAt = this.store.getMeta("snapshot.lastAt");
      const snapshotStale =
        !lastSnapshotAt ||
        this.now().getTime() - new Date(lastSnapshotAt).getTime() >= this.snapshotMaxAgeMs;
      if (
        remaining === 0 &&
        (upload.uploaded > 0 || options.forceSnapshot || neverSynced || snapshotStale)
      ) {
        this.setPhase("downloading");
        baseReport.snapshotRows = await this.refreshSnapshot();
      }

      const completedAt = this.now().toISOString();
      this.store.setMeta("sync.lastSyncedAt", completedAt);
      this.setPhase("complete", null);
      baseReport.phase = this.phase;
      return baseReport;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Synchronization failed";
      this.logger("sync failed", { message });
      if (isAuthError(error)) this.setPhase("unauthenticated", message);
      else if (isUnsupported(error)) this.setPhase("unsupported", message);
      else this.setPhase(this.online ? "failed" : "offline", message);
      baseReport.phase = this.phase;
      baseReport.error = message;
      return baseReport;
    } finally {
      this.running = false;
      this.emit();
    }
  }

  /**
   * Reacts to the connectivity monitor: an online transition triggers the
   * global sync automatically; offline transitions are surfaced to the UI.
   */
  attachConnectivity(monitor: { subscribe: (listener: (state: ConnectivityState) => void) => () => void }): () => void {
    return monitor.subscribe((state) => {
      this.online = state === "online";
      if (state === "online") {
        this.setPhase("idle");
        void this.syncNow();
      } else if (state === "unauthenticated") {
        this.setPhase("unauthenticated", "The desktop session has expired");
      } else if (state === "unsupported") {
        this.setPhase("unsupported", "Synchronization is not available on the configured backend");
      } else {
        this.setPhase("offline", "Working from the local snapshot");
      }
    });
  }
}

export type { OperationType };
