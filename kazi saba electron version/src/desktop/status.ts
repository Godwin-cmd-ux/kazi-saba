import type { SyncStatus } from "../sync/engine.js";
import type { ConnectivityStatus, DesktopAuthSnapshot, DesktopStatusPayload } from "./types.js";

export type StatusInput = {
  appVersion: string;
  platform: string;
  websiteUrl: string;
  dataDirectory: string;
  databasePath: string;
  resources: number;
  snapshotAt: string | null;
  connectivity: ConnectivityStatus;
  auth: DesktopAuthSnapshot;
  sync: SyncStatus;
};

/**
 * Shape sent to the renderer. Deliberately excludes session tokens, user
 * identity, server responses and anything else that is not UI state.
 */
export function buildStatusPayload(input: StatusInput, now: Date = new Date()): DesktopStatusPayload {
  return {
    appVersion: input.appVersion,
    platform: input.platform,
    websiteUrl: input.websiteUrl,
    dataDirectory: input.dataDirectory,
    connectivity: input.connectivity,
    auth: {
      state: input.auth.state,
      fullName: input.auth.fullName,
      roles: [...input.auth.roles],
      permissions: [...input.auth.permissions],
      departmentCode: input.auth.departmentCode,
      expiresAt: input.auth.expiresAt,
      error: input.auth.error,
    },
    sync: {
      phase: input.sync.phase,
      online: input.sync.online,
      pending: input.sync.pending,
      pendingCreate: input.sync.pendingCreate,
      pendingUpdate: input.sync.pendingUpdate,
      pendingDelete: input.sync.pendingDelete,
      conflicts: input.sync.conflicts,
      rejected: input.sync.rejected,
      lastSyncedAt: input.sync.lastSyncedAt,
      lastSnapshotAt: input.snapshotAt ?? input.sync.lastSnapshotAt,
      lastError: input.sync.lastError,
    },
    database: {
      path: input.databasePath,
      resources: input.resources,
      snapshotAt: input.snapshotAt,
    },
    serverTime: now.toISOString(),
  };
}
