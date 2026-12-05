import { randomUUID } from "node:crypto";
import type { SqliteDatabase } from "./database.js";
import { MODEL_META, hasModel, modelMeta, type FieldMeta, type ModelMeta } from "./models.js";
import { fromStorageValue, toStorageValue } from "./values.js";

export type RecordRow = Record<string, unknown>;

export type OperationType = "CREATE" | "UPDATE" | "DELETE";

export type OutboxStatus =
  | "PENDING"
  | "IN_FLIGHT"
  | "FAILED"
  | "REJECTED"
  | "CONFLICT"
  | "SYNCED"
  | "CANCELLED";

/** Statuses that still represent unsynchronized local work. */
export const OPEN_STATUSES: OutboxStatus[] = ["PENDING", "IN_FLIGHT", "FAILED", "REJECTED", "CONFLICT"];

const RETRYABLE_OPEN_STATUSES: OutboxStatus[] = ["PENDING", "FAILED"];

export type OutboxOperation = {
  seq: number;
  id: string;
  resource: string;
  recordId: string;
  operation: OperationType;
  payload: RecordRow | null;
  baseVersion: string | null;
  userId: string;
  status: OutboxStatus;
  attempts: number;
  nextAttemptAt: string | null;
  lastError: string | null;
  dependsOn: string[];
  createdAt: string;
  updatedAt: string;
};

export type WriteContext = {
  userId: string;
  /** Overrides the clock, used by deterministic tests. */
  now?: Date;
  /**
   * Server-only payload fields that travel with the outbox operation but are
   * not local columns (an invoice's lines, a work order's payee). They are
   * merged into the queued payload and never stored on the local row.
   */
  serverPayload?: RecordRow;
};

export type ListOptions = {
  limit?: number;
  offset?: number;
  where?: Record<string, string | number | boolean | null>;
  search?: string;
  orderBy?: { field: string; direction?: "asc" | "desc" };
  includeHidden?: boolean;
};

export type SnapshotMode = "full" | "incremental";

export type SyncIssue = {
  /** Conflict row id for conflicts, outbox row id for rejected operations. */
  id: string;
  kind: "conflict" | "rejected";
  resource: string;
  recordId: string;
  operation: OperationType;
  message: string;
  /** The change as it was queued; the review dialog may rewrite and resend it. */
  payload: RecordRow | null;
  serverVersion: string | null;
  updatedAt: string;
};

export type SnapshotPayload = {
  serverTime: string;
  mode: SnapshotMode;
  resources: Record<string, RecordRow[]>;
  /**
   * Full snapshots also remove locally cached resources that are no longer
   * authorized (for example after a role change or account revocation).
   */
  allowedResources?: string[];
};

export class LocalStoreError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "LocalStoreError";
    this.code = code;
  }
}

export function isLocalStoreError(error: unknown): error is LocalStoreError {
  return error instanceof LocalStoreError;
}

function quote(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Escapes user text so `%` and `_` are matched literally in a LIKE pattern. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

/**
 * Authoritative local store for the whole application.
 *
 * Every module uses this class through the Electron bridge: it owns the
 * snapshot tables, the transactional outbox, and the reconciliation between
 * cloud records and records created offline.
 */
export class LocalStore {
  private readonly db: SqliteDatabase;
  private readonly clock: () => Date;

  constructor(db: SqliteDatabase, clock: () => Date = () => new Date()) {
    this.db = db;
    this.clock = clock;
  }

  get raw(): SqliteDatabase {
    return this.db;
  }

  private nowIso(): string {
    return this.clock().toISOString();
  }

  now(): string {
    return this.nowIso();
  }

  // ---------------------------------------------------------------------
  // Metadata
  // ---------------------------------------------------------------------

  getMeta(key: string): string | null {
    const row = this.db.prepare(`SELECT value FROM "_ks_meta" WHERE key = ?`).get(key) as
      | { value: string }
      | undefined;
    return row?.value ?? null;
  }

  setMeta(key: string, value: string): void {
    this.db
      .prepare(
        `INSERT INTO "_ks_meta" (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      )
      .run(key, value, this.nowIso());
  }

  /** Stable per-installation identifier used for device attribution. */
  deviceId(): string {
    let id = this.getMeta("device.id");
    if (!id) {
      id = randomUUID();
      this.setMeta("device.id", id);
    }
    return id;
  }

  log(level: "info" | "warn" | "error", message: string, detail?: unknown): void {
    this.db
      .prepare(`INSERT INTO "_ks_sync_log" (at, level, message, detail) VALUES (?, ?, ?, ?)`)
      .run(
        this.nowIso(),
        level,
        message,
        detail === undefined ? null : JSON.stringify(detail),
      );
  }

  // ---------------------------------------------------------------------
  // Resource reads
  // ---------------------------------------------------------------------

  hasResource(resource: string): boolean {
    return hasModel(resource);
  }

  private hydrate(resource: string, row: Record<string, unknown>): RecordRow {
    const meta = modelMeta(resource);
    const result: RecordRow = {};
    for (const [key, value] of Object.entries(row)) {
      const field = meta.fields[key];
      result[key] = field ? fromStorageValue(field, value) : value;
    }
    return result;
  }

  /** Reads a row including locally deleted ones (used for conflict detection). */
  getRaw(resource: string, id: string): RecordRow | null {
    modelMeta(resource);
    const row = this.db.prepare(`SELECT * FROM ${quote(resource)} WHERE "id" = ?`).get(id) as
      | Record<string, unknown>
      | undefined;
    return row ? this.hydrate(resource, row) : null;
  }

  get(resource: string, id: string, options: { includeHidden?: boolean } = {}): RecordRow | null {
    const row = this.getRaw(resource, id);
    if (!row) return null;
    const state = this.recordState(resource, id);
    if (!state) return options.includeHidden ? row : null;
    if (state.hidden === 1 && !options.includeHidden) return null;
    return row;
  }

  private recordState(
    resource: string,
    id: string,
  ): { origin: string; hidden: number; serverVersion: string | null } | null {
    const row = this.db
      .prepare(
        `SELECT origin, hidden, server_version AS serverVersion FROM "_ks_record_state"
         WHERE resource = ? AND record_id = ?`,
      )
      .get(resource, id) as
      | { origin: string; hidden: number; serverVersion: string | null }
      | undefined;
    return row ?? null;
  }

  list(resource: string, options: ListOptions = {}): RecordRow[] {
    const meta = modelMeta(resource);
    const params: unknown[] = [resource];
    const where: string[] = [options.includeHidden ? "1 = 1" : "s.hidden = 0"];

    if (options.where) {
      for (const [field, value] of Object.entries(options.where)) {
        if (!meta.fields[field]) throw new LocalStoreError("UNKNOWN_FIELD", `Unknown field ${resource}.${field}`);
        where.push(`t.${quote(field)} = ?`);
        params.push(toStorageValue(meta.fields[field], value, field));
      }
    }

    if (options.search?.trim()) {
      const term = `%${escapeLike(options.search.trim())}%`;
      const textFields = Object.entries(meta.fields).filter(
        ([, field]) => field.type === "String" && !field.isList,
      );
      if (textFields.length > 0) {
        where.push(
          `(${textFields.map(([name]) => `t.${quote(name)} LIKE ? ESCAPE '\\'`).join(" OR ")})`,
        );
        for (const _ of textFields) params.push(term);
      }
    }

    let orderBy = "";
    if (options.orderBy) {
      if (!meta.fields[options.orderBy.field]) {
        throw new LocalStoreError("UNKNOWN_FIELD", `Unknown order field ${resource}.${options.orderBy.field}`);
      }
      orderBy = `t.${quote(options.orderBy.field)} ${options.orderBy.direction === "asc" ? "ASC" : "DESC"}`;
    } else if (meta.versionField) {
      orderBy = `t.${quote(meta.versionField)} DESC, t."id" ASC`;
    } else {
      orderBy = `t."id" ASC`;
    }

    const limit = Math.max(1, Math.min(options.limit ?? 100, 5_000));
    const offset = Math.max(0, options.offset ?? 0);

    const sql = `SELECT t.* FROM ${quote(resource)} t
      JOIN "_ks_record_state" s ON s.resource = ? AND s.record_id = t."id"
      WHERE ${where.join(" AND ")}
      ORDER BY ${orderBy}
      LIMIT ? OFFSET ?`;
    params.push(limit, offset);

    const rows = this.db.prepare(sql).all(...params) as Record<string, unknown>[];
    return rows.map((row) => this.hydrate(resource, row));
  }

  count(
    resource: string,
    options: Pick<ListOptions, "where" | "search" | "includeHidden"> = {},
  ): number {
    const meta = modelMeta(resource);
    const params: unknown[] = [resource];
    const where: string[] = [options.includeHidden ? "1 = 1" : "s.hidden = 0"];
    if (options.where) {
      for (const [field, value] of Object.entries(options.where)) {
        if (!meta.fields[field]) throw new LocalStoreError("UNKNOWN_FIELD", `Unknown field ${resource}.${field}`);
        where.push(`t.${quote(field)} = ?`);
        params.push(toStorageValue(meta.fields[field], value, field));
      }
    }
    const sql = `SELECT COUNT(*) AS total FROM ${quote(resource)} t
      JOIN "_ks_record_state" s ON s.resource = ? AND s.record_id = t."id"
      WHERE ${where.join(" AND ")}`;
    const row = this.db.prepare(sql).get(...params) as { total: number };
    return Number(row?.total ?? 0);
  }

  // ---------------------------------------------------------------------
  // Role membership (desktop-only tables)
  //
  // `UserRole` and `RolePermission` have composite primary keys and no `id`, so
  // they cannot be stored by the generic resource path. They are fed by the
  // server's membership endpoint and edited locally with a pending flag, which
  // keeps an offline change until its outbox operation has been uploaded.
  // ---------------------------------------------------------------------

  listUserRoles(): Array<{ userId: string; roleId: string }> {
    return this.db
      .prepare(
        `SELECT user_id AS userId, role_id AS roleId FROM "_ks_user_role" ORDER BY user_id, role_id`,
      )
      .all() as Array<{ userId: string; roleId: string }>;
  }

  listRolePermissions(): Array<{ roleId: string; permissionId: string }> {
    return this.db
      .prepare(
        `SELECT role_id AS roleId, permission_id AS permissionId FROM "_ks_role_permission" ORDER BY role_id, permission_id`,
      )
      .all() as Array<{ roleId: string; permissionId: string }>;
  }

  private pendingRecordIds(resource: string): Set<string> {
    const rows = this.db
      .prepare(
        `SELECT DISTINCT record_id FROM "_ks_outbox" WHERE resource = ?
           AND status IN ('PENDING', 'IN_FLIGHT', 'FAILED', 'REJECTED', 'CONFLICT')`,
      )
      .all(resource) as Array<{ record_id: string }>;
    return new Set(rows.map((row) => row.record_id));
  }

  /** Applies the server's membership feed, preserving locally edited rows. */
  replaceMembership(rows: {
    userRoles: Array<{ userId: string; roleId: string }>;
    rolePermissions: Array<{ roleId: string; permissionId: string }>;
  }): void {
    const pendingUsers = this.pendingRecordIds("User");
    const pendingRoles = this.pendingRecordIds("Role");
    const run = this.db.transaction(() => {
      // Rows belonging to an account (or role) with an open operation keep
      // their local state; every other account is replaced by the server feed.
      const storedUsers = (
        this.db.prepare(`SELECT DISTINCT user_id AS id FROM "_ks_user_role"`).all() as Array<{ id: string }>
      ).map((row) => row.id);
      const deleteUserRoles = this.db.prepare(`DELETE FROM "_ks_user_role" WHERE user_id = ?`);
      for (const userId of storedUsers) {
        if (!pendingUsers.has(userId)) deleteUserRoles.run(userId);
      }
      const insertUserRole = this.db.prepare(
        `INSERT OR REPLACE INTO "_ks_user_role" (user_id, role_id, pending) VALUES (?, ?, 0)`,
      );
      for (const row of rows.userRoles) {
        if (!pendingUsers.has(row.userId)) insertUserRole.run(row.userId, row.roleId);
      }

      const storedRoles = (
        this.db.prepare(`SELECT DISTINCT role_id AS id FROM "_ks_role_permission"`).all() as Array<{ id: string }>
      ).map((row) => row.id);
      const deleteRolePermissions = this.db.prepare(
        `DELETE FROM "_ks_role_permission" WHERE role_id = ?`,
      );
      for (const roleId of storedRoles) {
        if (!pendingRoles.has(roleId)) deleteRolePermissions.run(roleId);
      }
      const insertRolePermission = this.db.prepare(
        `INSERT OR REPLACE INTO "_ks_role_permission" (role_id, permission_id, pending) VALUES (?, ?, 0)`,
      );
      for (const row of rows.rolePermissions) {
        if (!pendingRoles.has(row.roleId)) insertRolePermission.run(row.roleId, row.permissionId);
      }
    });
    run();
  }

  setUserRoles(userId: string, roleIds: string[]): void {
    const run = this.db.transaction(() => {
      this.db.prepare(`DELETE FROM "_ks_user_role" WHERE user_id = ?`).run(userId);
      const insert = this.db.prepare(
        `INSERT OR REPLACE INTO "_ks_user_role" (user_id, role_id, pending) VALUES (?, ?, 1)`,
      );
      for (const roleId of roleIds) insert.run(userId, roleId);
    });
    run();
  }

  setRolePermissions(roleId: string, permissionIds: string[]): void {
    const run = this.db.transaction(() => {
      this.db.prepare(`DELETE FROM "_ks_role_permission" WHERE role_id = ?`).run(roleId);
      const insert = this.db.prepare(
        `INSERT OR REPLACE INTO "_ks_role_permission" (role_id, permission_id, pending) VALUES (?, ?, 1)`,
      );
      for (const permissionId of permissionIds) insert.run(roleId, permissionId);
    });
    run();
  }

  clearRolePermissions(roleId: string): void {
    this.db.prepare(`DELETE FROM "_ks_role_permission" WHERE role_id = ?`).run(roleId);
    this.db.prepare(`DELETE FROM "_ks_user_role" WHERE role_id = ?`).run(roleId);
  }

  // ---------------------------------------------------------------------
  // Local writes (always recorded in the outbox)
  // ---------------------------------------------------------------------

  private sanitize(resource: string, input: unknown, options: { partial: boolean }): RecordRow {
    const meta = modelMeta(resource);
    if (!isPlainObject(input)) {
      throw new LocalStoreError("VALIDATION", `Payload for ${resource} must be an object`);
    }
    const result: RecordRow = {};
    for (const [key, value] of Object.entries(input)) {
      if (key === "id") continue;
      const field = meta.fields[key];
      if (!field) {
        throw new LocalStoreError("UNKNOWN_FIELD", `Unknown field ${resource}.${key}`);
      }
      if (field.isUpdatedAt) continue;
      if (value === undefined) continue;
      if (value === null && !field.optional && !field.hasDefault) {
        throw new LocalStoreError("VALIDATION", `${resource}.${key} is required`);
      }
      result[key] = value;
    }
    if (options.partial && Object.keys(result).length === 0) {
      throw new LocalStoreError("VALIDATION", "No writable fields supplied");
    }
    return result;
  }

  private assertRequired(resource: string, row: RecordRow): void {
    const meta = modelMeta(resource);
    const missing = Object.entries(meta.fields)
      .filter(
        ([, field]) =>
          !field.optional && !field.hasDefault && !field.isUpdatedAt && !field.isId,
      )
      .filter(([name]) => row[name] === null || row[name] === undefined)
      .map(([name]) => name);
    if (missing.length > 0) {
      throw new LocalStoreError(
        "VALIDATION",
        `${resource} is missing required fields: ${missing.join(", ")}`,
      );
    }
  }

  create(resource: string, input: unknown, context: WriteContext): RecordRow {
    const meta = modelMeta(resource);
    const clean = this.sanitize(resource, input, { partial: false });
    const inputId = isPlainObject(input) ? input.id : undefined;
    const id = typeof inputId === "string" && inputId.trim() ? inputId.trim() : randomUUID();
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
      throw new LocalStoreError("VALIDATION", `Invalid record id: ${id}`);
    }
    if (this.getRaw(resource, id)) {
      throw new LocalStoreError("DUPLICATE_ID", `${resource} ${id} already exists locally`);
    }

    const now = (context.now ?? this.clock()).toISOString();
    const row: RecordRow = { ...clean, id };
    if (meta.fields.createdAt) row.createdAt = now;
    if (meta.fields.updatedAt) row.updatedAt = now;
    this.assertRequired(resource, row);

    const run = this.db.transaction(() => {
      this.insertRow(resource, row, meta);
      this.upsertState(resource, id, {
        origin: "local",
        hidden: 0,
        serverVersion: null,
        lastSyncedAt: null,
      });
      this.enqueue({
        resource,
        recordId: id,
        operation: "CREATE",
        payload: { ...row, ...(context.serverPayload ?? {}) },
        baseVersion: null,
        userId: context.userId,
        createdAt: now,
      });
    });
    run();

    return this.get(resource, id, { includeHidden: true }) as RecordRow;
  }

  update(resource: string, id: string, patch: unknown, context: WriteContext): RecordRow {
    const meta = modelMeta(resource);
    const existing = this.getRaw(resource, id);
    if (!existing) throw new LocalStoreError("NOT_FOUND", `${resource} ${id} was not found`);
    const state = this.recordState(resource, id);
    if (state?.hidden === 1) {
      throw new LocalStoreError("DELETED", `${resource} ${id} was deleted offline`);
    }

    const open = this.findOpenOperation(resource, id);
    if (open?.status === "CONFLICT") {
      throw new LocalStoreError(
        "CONFLICT_PENDING",
        `${resource} ${id} has an unresolved sync conflict and cannot be edited`,
      );
    }

    const clean = this.sanitize(resource, patch, { partial: true });
    const extra = context.serverPayload ?? {};
    const now = (context.now ?? this.clock()).toISOString();

    const run = this.db.transaction(() => {
      this.updateRow(resource, id, clean, meta, now);
      if (open?.operation === "CREATE") {
        const payload = { ...(open.payload ?? {}), ...clean, ...extra, updatedAt: now };
        this.updateOperation(open.id, { payload });
      } else if (open?.operation === "UPDATE") {
        const payload = { ...(open.payload ?? {}), ...clean, ...extra };
        this.updateOperation(open.id, { payload });
      } else {
        this.enqueue({
          resource,
          recordId: id,
          operation: "UPDATE",
          payload: { ...clean, ...extra },
          baseVersion: state?.serverVersion ?? null,
          userId: context.userId,
          createdAt: now,
        });
      }
    });
    run();

    return this.get(resource, id, { includeHidden: true }) as RecordRow;
  }

  remove(resource: string, id: string, context: WriteContext): { deleted: true; operation: OperationType } {
    modelMeta(resource);
    const existing = this.getRaw(resource, id);
    if (!existing) throw new LocalStoreError("NOT_FOUND", `${resource} ${id} was not found`);
    const state = this.recordState(resource, id);
    const open = this.findOpenOperation(resource, id);
    if (open?.status === "CONFLICT") {
      throw new LocalStoreError(
        "CONFLICT_PENDING",
        `${resource} ${id} has an unresolved sync conflict and cannot be deleted`,
      );
    }
    const now = (context.now ?? this.clock()).toISOString();

    if (open?.operation === "CREATE") {
      // The record never reached the cloud: remove it locally without a
      // pointless DELETE round trip.
      const run = this.db.transaction(() => {
        this.db.prepare(`DELETE FROM ${quote(resource)} WHERE "id" = ?`).run(id);
        this.db
          .prepare(`DELETE FROM "_ks_record_state" WHERE resource = ? AND record_id = ?`)
          .run(resource, id);
        this.db
          .prepare(
            `UPDATE "_ks_outbox" SET status = 'CANCELLED', updated_at = ?
             WHERE resource = ? AND record_id = ? AND status IN ('PENDING', 'IN_FLIGHT', 'FAILED', 'REJECTED')`,
          )
          .run(now, resource, id);
      });
      run();
      return { deleted: true, operation: "CREATE" };
    }

    const baseVersion = open?.baseVersion ?? state?.serverVersion ?? null;
    const run = this.db.transaction(() => {
      this.db
        .prepare(`UPDATE "_ks_record_state" SET hidden = 1, updated_at = ? WHERE resource = ? AND record_id = ?`)
        .run(now, resource, id);
      if (open?.operation === "UPDATE") {
        this.db
          .prepare(`UPDATE "_ks_outbox" SET status = 'CANCELLED', updated_at = ? WHERE id = ?`)
          .run(now, open.id);
      }
      this.enqueue({
        resource,
        recordId: id,
        operation: "DELETE",
        payload: null,
        baseVersion,
        userId: context.userId,
        createdAt: now,
      });
    });
    run();
    return { deleted: true, operation: "DELETE" };
  }

  // ---------------------------------------------------------------------
  // Outbox
  // ---------------------------------------------------------------------

  private enqueue(input: {
    resource: string;
    recordId: string;
    operation: OperationType;
    payload: RecordRow | null;
    baseVersion: string | null;
    userId: string;
    createdAt: string;
    dependsOn?: string[];
  }): string {
    const id = randomUUID();
    this.db
      .prepare(
        `INSERT INTO "_ks_outbox"
          (id, resource, record_id, operation, payload, base_version, user_id, status, attempts,
           next_attempt_at, depends_on, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING', 0, NULL, ?, ?, ?)`,
      )
      .run(
        id,
        input.resource,
        input.recordId,
        input.operation,
        input.payload ? JSON.stringify(input.payload) : null,
        input.baseVersion,
        input.userId,
        input.dependsOn && input.dependsOn.length > 0 ? JSON.stringify(input.dependsOn) : null,
        input.createdAt,
        input.createdAt,
      );
    return id;
  }

  private updateOperation(
    id: string,
    changes: { payload?: RecordRow; baseVersion?: string | null; status?: OutboxStatus; lastError?: string | null },
  ): void {
    const sets: string[] = ["updated_at = ?"];
    const params: unknown[] = [this.nowIso()];
    if (changes.payload !== undefined) {
      sets.push("payload = ?");
      params.push(JSON.stringify(changes.payload));
    }
    if (changes.baseVersion !== undefined) {
      sets.push("base_version = ?");
      params.push(changes.baseVersion);
    }
    if (changes.status !== undefined) {
      sets.push("status = ?");
      params.push(changes.status);
    }
    if (changes.lastError !== undefined) {
      sets.push("last_error = ?");
      params.push(changes.lastError);
    }
    params.push(id);
    this.db.prepare(`UPDATE "_ks_outbox" SET ${sets.join(", ")} WHERE id = ?`).run(...params);
  }

  findOpenOperation(resource: string, recordId: string): OutboxOperation | null {
    const row = this.db
      .prepare(
        `SELECT * FROM "_ks_outbox"
         WHERE resource = ? AND record_id = ?
           AND status IN ('PENDING', 'IN_FLIGHT', 'FAILED', 'REJECTED', 'CONFLICT')
         ORDER BY seq ASC LIMIT 1`,
      )
      .get(resource, recordId) as Record<string, unknown> | undefined;
    return row ? this.mapOperation(row) : null;
  }

  private mapOperation(row: Record<string, unknown>): OutboxOperation {
    const payload = row.payload as string | null;
    return {
      seq: Number(row.seq),
      id: String(row.id),
      resource: String(row.resource),
      recordId: String(row.record_id),
      operation: row.operation as OperationType,
      payload: payload ? (JSON.parse(payload) as RecordRow) : null,
      baseVersion: (row.base_version as string | null) ?? null,
      userId: String(row.user_id),
      status: row.status as OutboxStatus,
      attempts: Number(row.attempts ?? 0),
      nextAttemptAt: (row.next_attempt_at as string | null) ?? null,
      lastError: (row.last_error as string | null) ?? null,
      dependsOn: row.depends_on ? (JSON.parse(String(row.depends_on)) as string[]) : [],
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  listOutbox(options: {
    statuses?: OutboxStatus[];
    dueAt?: Date;
    limit?: number;
    includeNotDue?: boolean;
  } = {}): OutboxOperation[] {
    const statuses = options.statuses ?? RETRYABLE_OPEN_STATUSES;
    if (statuses.length === 0) return [];
    const placeholders = statuses.map(() => "?").join(", ");
    const params: unknown[] = [...statuses];
    let sql = `SELECT * FROM "_ks_outbox" WHERE status IN (${placeholders})`;
    if (!options.includeNotDue) {
      sql += ` AND (next_attempt_at IS NULL OR next_attempt_at <= ?)`;
      params.push((options.dueAt ?? this.clock()).toISOString());
    }
    sql += " ORDER BY seq ASC";
    if (options.limit) {
      sql += " LIMIT ?";
      params.push(options.limit);
    }
    const rows = this.db.prepare(sql).all(...params) as Record<string, unknown>[];
    return rows.map((row) => this.mapOperation(row));
  }

  getOperation(id: string): OutboxOperation | null {
    const row = this.db.prepare(`SELECT * FROM "_ks_outbox" WHERE id = ?`).get(id) as
      | Record<string, unknown>
      | undefined;
    return row ? this.mapOperation(row) : null;
  }

  pendingCount(): number {
    const placeholders = OPEN_STATUSES.map(() => "?").join(", ");
    const row = this.db
      .prepare(`SELECT COUNT(*) AS total FROM "_ks_outbox" WHERE status IN (${placeholders})`)
      .get(...OPEN_STATUSES) as { total: number };
    return Number(row?.total ?? 0);
  }

  /**
   * Work the engine can still upload by itself. Conflicts and rejections wait
   * for a human decision and must not block snapshot downloads.
   */
  retryablePendingCount(): number {
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS total FROM "_ks_outbox" WHERE status IN ('PENDING', 'FAILED', 'IN_FLIGHT')`,
      )
      .get() as { total: number };
    return Number(row?.total ?? 0);
  }

  pendingCounts(): { total: number; create: number; update: number; delete: number; conflict: number; rejected: number } {
    const placeholders = OPEN_STATUSES.map(() => "?").join(", ");
    const rows = this.db
      .prepare(
        `SELECT operation, COUNT(*) AS total FROM "_ks_outbox" WHERE status IN (${placeholders}) GROUP BY operation`,
      )
      .all(...OPEN_STATUSES) as { operation: OperationType; total: number }[];
    const counts = { total: 0, create: 0, update: 0, delete: 0, conflict: 0, rejected: 0 };
    for (const row of rows) {
      const total = Number(row.total);
      counts.total += total;
      if (row.operation === "CREATE") counts.create = total;
      if (row.operation === "UPDATE") counts.update = total;
      if (row.operation === "DELETE") counts.delete = total;
    }
    const conflict = this.db
      .prepare(`SELECT COUNT(*) AS total FROM "_ks_outbox" WHERE status = 'CONFLICT'`)
      .get() as { total: number };
    const rejected = this.db
      .prepare(`SELECT COUNT(*) AS total FROM "_ks_outbox" WHERE status = 'REJECTED'`)
      .get() as { total: number };
    counts.conflict = Number(conflict?.total ?? 0);
    counts.rejected = Number(rejected?.total ?? 0);
    return counts;
  }

  /** Operations that were in flight when the app closed become pending again. */
  recoverInterruptedOperations(): number {
    const result = this.db
      .prepare(`UPDATE "_ks_outbox" SET status = 'PENDING', updated_at = ? WHERE status = 'IN_FLIGHT'`)
      .run(this.nowIso());
    return Number(result.changes);
  }

  /**
   * Operations the cloud refused only because the payload carried a column the
   * server owns (`createdAt`, `createdById`, ...) were rejected by a validator
   * that has since learned to ignore those columns, so they are queued once
   * more at startup. A refusal for any other reason is left alone.
   */
  requeueServerStampRejections(): number {
    const stamps = [
      "seq",
      "createdAt",
      "updatedAt",
      "createdById",
      "updatedById",
      "requestedById",
      "submittedById",
      "paidById",
      "decidedById",
      "reviewedById",
      "approvedById",
      "reportedById",
    ];
    const clauses = stamps.map(() => "last_error LIKE ?").join(" OR ");
    // A partial employee edit (an archive, for example) used to be refused for
    // a department it never carried; that check now reads the stored row.
    const partialEmployeeEdit =
      "(resource = 'Employee' AND operation = 'UPDATE' AND last_error = 'Select a valid department.')";
    const result = this.db
      .prepare(
        `UPDATE "_ks_outbox" SET status = 'PENDING', attempts = 0, next_attempt_at = NULL,
           last_error = NULL, updated_at = ?
         WHERE status = 'REJECTED' AND (${clauses} OR ${partialEmployeeEdit})`,
      )
      .run(this.nowIso(), ...stamps.map((key) => `%.${key} is not writable%`));
    return Number(result.changes);
  }

  markInFlight(ids: string[]): void {
    if (ids.length === 0) return;
    const now = this.nowIso();
    const statement = this.db.prepare(
      `UPDATE "_ks_outbox" SET status = 'IN_FLIGHT', attempts = attempts + 1, updated_at = ? WHERE id = ?`,
    );
    const run = this.db.transaction(() => {
      for (const id of ids) statement.run(now, id);
    });
    run();
  }

  markSynced(id: string): void {
    this.db
      .prepare(`UPDATE "_ks_outbox" SET status = 'SYNCED', last_error = NULL, updated_at = ? WHERE id = ?`)
      .run(this.nowIso(), id);
  }

  markRetry(id: string, attempt: number, message: string, delayMs: number): void {
    const due = new Date((this.clock().getTime() + delayMs)).toISOString();
    this.db
      .prepare(
        `UPDATE "_ks_outbox" SET status = 'PENDING', attempts = ?, last_error = ?, next_attempt_at = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(attempt, message, due, this.nowIso(), id);
  }

  markRejected(id: string, message: string): void {
    this.db
      .prepare(`UPDATE "_ks_outbox" SET status = 'REJECTED', last_error = ?, updated_at = ? WHERE id = ?`)
      .run(message, this.nowIso(), id);
  }

  markConflict(operation: OutboxOperation, serverRecord: RecordRow | null): void {
    const now = this.nowIso();
    const run = this.db.transaction(() => {
      this.db
        .prepare(`UPDATE "_ks_outbox" SET status = 'CONFLICT', last_error = ?, updated_at = ? WHERE id = ?`)
        .run("Cloud record changed since this offline edit", now, operation.id);
      this.db
        .prepare(
          `INSERT INTO "_ks_conflict"
            (id, operation_id, resource, record_id, server_record, local_payload, detected_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          randomUUID(),
          operation.id,
          operation.resource,
          operation.recordId,
          serverRecord ? JSON.stringify(serverRecord) : null,
          operation.payload ? JSON.stringify(operation.payload) : null,
          now,
        );
    });
    run();
  }

  listConflicts(): RecordRow[] {
    return this.db.prepare(`SELECT * FROM "_ks_conflict" WHERE resolved_at IS NULL ORDER BY detected_at`).all() as RecordRow[];
  }

  /**
   * Everything waiting for a human decision: version conflicts and operations
   * the server refused. Nothing else ever surfaces these, so they are listed
   * together for the review dialog.
   */
  listIssues(): SyncIssue[] {
    const issues: SyncIssue[] = [];
    const conflicts = this.db
      .prepare(
        `SELECT c.id, c.resource, c.record_id AS recordId, c.server_record AS serverRecord,
                c.local_payload AS localPayload, c.detected_at AS detectedAt,
                o.operation AS operation, o.last_error AS lastError
         FROM "_ks_conflict" c
         LEFT JOIN "_ks_outbox" o ON o.id = c.operation_id
         WHERE c.resolved_at IS NULL
         ORDER BY c.detected_at`,
      )
      .all() as Array<{
      id: string;
      resource: string;
      recordId: string;
      serverRecord: string | null;
      localPayload: string | null;
      detectedAt: string;
      operation: OperationType | null;
      lastError: string | null;
    }>;
    for (const row of conflicts) {
      let serverVersion: string | null = null;
      if (row.serverRecord) {
        try {
          const record = JSON.parse(row.serverRecord) as RecordRow;
          const field = modelMeta(row.resource).versionField;
          const value = field ? record[field] : null;
          serverVersion = typeof value === "string" ? value : null;
        } catch {
          serverVersion = null;
        }
      }
      let localPayload: RecordRow | null = null;
      if (row.localPayload) {
        try {
          const parsed = JSON.parse(row.localPayload) as unknown;
          localPayload = isPlainObject(parsed) ? parsed : null;
        } catch {
          localPayload = null;
        }
      }
      issues.push({
        id: row.id,
        kind: "conflict",
        resource: row.resource,
        recordId: row.recordId,
        operation: row.operation ?? "UPDATE",
        message: row.lastError ?? "The cloud record changed since this offline edit.",
        payload: localPayload,
        serverVersion,
        updatedAt: row.detectedAt,
      });
    }

    const rejected = this.db
      .prepare(
        `SELECT id, resource, record_id AS recordId, operation, payload,
                last_error AS lastError, updated_at AS updatedAt
         FROM "_ks_outbox" WHERE status = 'REJECTED' ORDER BY updated_at`,
      )
      .all() as Array<{
      id: string;
      resource: string;
      recordId: string;
      operation: OperationType;
      payload: string | null;
      lastError: string | null;
      updatedAt: string;
    }>;
    for (const row of rejected) {
      let payload: RecordRow | null = null;
      if (row.payload) {
        try {
          const parsed = JSON.parse(row.payload) as unknown;
          payload = isPlainObject(parsed) ? parsed : null;
        } catch {
          payload = null;
        }
      }
      issues.push({
        id: row.id,
        kind: "rejected",
        resource: row.resource,
        recordId: row.recordId,
        operation: row.operation,
        message: row.lastError ?? "The server did not accept this change.",
        payload,
        serverVersion: null,
        updatedAt: row.updatedAt,
      });
    }
    return issues;
  }

  /**
   * Applies the user's decision for a conflict or rejection. "retry" keeps the
   * local change and rebases it on the version the server reported; "discard"
   * drops the local change and adopts the server state.
   */
  resolveIssue(input: { id: string; kind: SyncIssue["kind"]; action: "retry" | "discard" }): boolean {
    const now = this.nowIso();
    if (input.kind === "conflict") {
      const conflict = this.db
        .prepare(`SELECT * FROM "_ks_conflict" WHERE id = ? AND resolved_at IS NULL`)
        .get(input.id) as Record<string, unknown> | undefined;
      if (!conflict) return false;

      const operationId = String(conflict.operation_id);
      const resource = String(conflict.resource);
      const recordId = String(conflict.record_id);
      const raw = conflict.server_record as string | null;
      let serverRecord: RecordRow | null = null;
      if (raw) {
        try {
          serverRecord = JSON.parse(raw) as RecordRow;
        } catch {
          serverRecord = null;
        }
      }
      const field = modelMeta(resource).versionField;
      const serverVersion =
        serverRecord && field && typeof serverRecord[field] === "string"
          ? String(serverRecord[field])
          : null;

      const run = this.db.transaction(() => {
        this.db
          .prepare(`UPDATE "_ks_conflict" SET resolved_at = ? WHERE id = ? AND resolved_at IS NULL`)
          .run(now, input.id);
        if (input.action === "retry") {
          this.db
            .prepare(
              `UPDATE "_ks_outbox" SET status = 'PENDING', attempts = 0, next_attempt_at = NULL,
                 base_version = ?, updated_at = ? WHERE id = ?`,
            )
            .run(serverVersion, now, operationId);
        } else {
          this.db
            .prepare(`UPDATE "_ks_outbox" SET status = 'CANCELLED', updated_at = ? WHERE id = ?`)
            .run(now, operationId);
          if (serverRecord) this.applyServerRecord(resource, serverRecord);
          else this.applyServerDeletion(resource, recordId);
        }
      });
      run();
      return true;
    }

    const result = this.db
      .prepare(
        `UPDATE "_ks_outbox" SET status = ?, attempts = 0, next_attempt_at = NULL,
           last_error = NULL, updated_at = ? WHERE id = ? AND status = 'REJECTED'`,
      )
      .run(input.action === "retry" ? "PENDING" : "CANCELLED", now, input.id);
    return Number(result.changes) > 0;
  }

  /**
   * Rewrites the queued payload of a rejected operation and queues it again,
   * so a change the server refused for its content can be corrected instead of
   * being discarded. Only rejected operations are editable; a conflict keeps
   * its own retry/discard choice.
   */
  reviseRejectedIssue(input: { id: string; payload: RecordRow }): boolean {
    if (!isPlainObject(input.payload)) return false;
    const result = this.db
      .prepare(
        `UPDATE "_ks_outbox" SET payload = ?, status = 'PENDING', attempts = 0,
           next_attempt_at = NULL, last_error = NULL, updated_at = ?
         WHERE id = ? AND status = 'REJECTED'`,
      )
      .run(JSON.stringify(input.payload), this.nowIso(), input.id);
    return Number(result.changes) > 0;
  }

  pruneSyncedOperations(olderThan: Date): number {
    const result = this.db
      .prepare(`DELETE FROM "_ks_outbox" WHERE status IN ('SYNCED', 'CANCELLED') AND updated_at < ?`)
      .run(olderThan.toISOString());
    return Number(result.changes);
  }

  // ---------------------------------------------------------------------
  // Cloud reconciliation
  // ---------------------------------------------------------------------

  /**
   * Applies one authoritative cloud record. Called for successful operation
   * acknowledgements and for snapshot rows.
   */
  applyServerRecord(resource: string, record: RecordRow): RecordRow {
    const meta = modelMeta(resource);
    if (!record || typeof record.id !== "string") {
      throw new LocalStoreError("VALIDATION", `${resource} record is missing an id`);
    }
    const now = this.nowIso();
    const recordId = record.id;
    const version = meta.versionField ? (record[meta.versionField] as string | null) ?? null : null;

    const run = this.db.transaction(() => {
      this.upsertRow(resource, record, meta);
      // Once the cloud acknowledges a record it is no longer a local-only
      // record; future full snapshots may reconcile (or remove) it normally.
      this.upsertState(resource, recordId, {
        origin: "cloud",
        hidden: 0,
        serverVersion: version,
        lastSyncedAt: now,
      });
    });
    run();
    return this.get(resource, recordId, { includeHidden: true }) as RecordRow;
  }

  /** Authoritative deletion acknowledgement (or deletion seen in a snapshot). */
  applyServerDeletion(resource: string, id: string): void {
    modelMeta(resource);
    const run = this.db.transaction(() => {
      this.db.prepare(`DELETE FROM ${quote(resource)} WHERE "id" = ?`).run(id);
      this.db.prepare(`DELETE FROM "_ks_record_state" WHERE resource = ? AND record_id = ?`).run(resource, id);
    });
    run();
  }

  /**
   * Replaces/refreshes the local snapshot. Each resource is applied inside its
   * own savepoint, so one resource the local schema cannot store (a withheld
   * column, an unexpected value) is skipped and reported instead of rolling
   * back every other module. The previous rows for a failed resource stay
   * untouched.
   */
  applySnapshot(payload: SnapshotPayload): {
    snapshotId: string;
    rowCount: number;
    failedResources: Array<{ resource: string; message: string }>;
  } {
    const snapshotId = randomUUID();
    const startedAt = this.nowIso();
    const failedResources: Array<{ resource: string; message: string }> = [];
    let rowCount = 0;

    // Parents are not guaranteed to be present for every authorized row, so
    // referential checks are disabled only while a snapshot is applied.
    // SQLite ignores this pragma inside a transaction, so it is set outside.
    this.db.pragma("foreign_keys = OFF");
    const run = this.db.transaction(() => {
      this.db
        .prepare(
          `INSERT INTO "_ks_snapshot" (id, status, started_at, server_time, mode, row_count)
           VALUES (?, 'RUNNING', ?, ?, ?, 0)`,
        )
        .run(snapshotId, startedAt, payload.serverTime, payload.mode);

      const applyResource = this.db.transaction((resource: string, rows: RecordRow[]) => {
        this.applySnapshotResource(resource, rows, payload.mode === "full");
      });

      for (const [resource, rows] of Object.entries(payload.resources)) {
        try {
          // Nested transactions become savepoints, so a failure only undoes
          // this resource.
          applyResource(resource, rows);
          rowCount += rows.length;
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          failedResources.push({ resource, message });
          this.log("error", `snapshot resource skipped: ${resource}`, { message });
        }
      }

      if (payload.mode === "full" && payload.allowedResources) {
        this.pruneUnauthorizedResources(payload.allowedResources);
      }

      this.db
        .prepare(
          `UPDATE "_ks_snapshot" SET status = 'COMPLETE', completed_at = ?, row_count = ? WHERE id = ?`,
        )
        .run(this.nowIso(), rowCount, snapshotId);
      this.setMeta("snapshot.lastCompletedAt", this.nowIso());
      this.setMeta("snapshot.serverTime", payload.serverTime);
      this.setMeta("snapshot.mode", payload.mode);
    });
    try {
      run();
    } finally {
      this.db.pragma("foreign_keys = ON");
    }

    return { snapshotId, rowCount, failedResources };
  }

  /**
   * Clears cached data for resources the user may no longer access. Pending
   * local operations are never discarded: they stay in the outbox and the
   * backend decides their fate when the session is valid again.
   */
  private pruneUnauthorizedResources(allowedResources: string[]): void {
    const allowed = new Set(allowedResources);
    for (const resource of Object.keys(MODEL_META)) {
      if (allowed.has(resource)) continue;
      // Association tables without an id column are never synchronized.
      if (!MODEL_META[resource].fields.id) continue;
      this.db
        .prepare(
          `DELETE FROM ${quote(resource)} WHERE "id" NOT IN (
             SELECT record_id FROM "_ks_outbox" WHERE resource = ?
               AND status IN ('PENDING', 'IN_FLIGHT', 'FAILED', 'REJECTED', 'CONFLICT')
           )`,
        )
        .run(resource);
      this.db
        .prepare(
          `DELETE FROM "_ks_record_state" WHERE resource = ? AND record_id NOT IN (
             SELECT record_id FROM "_ks_outbox" WHERE resource = ?
               AND status IN ('PENDING', 'IN_FLIGHT', 'FAILED', 'REJECTED', 'CONFLICT')
           )`,
        )
        .run(resource, resource);
      this.db.prepare(`DELETE FROM "_ks_resource_state" WHERE resource = ?`).run(resource);
    }
  }

  private applySnapshotResource(resource: string, rows: RecordRow[], full: boolean): void {
    const meta = modelMeta(resource);
    const dirty = new Set(
      (
        this.db
          .prepare(
            `SELECT record_id FROM "_ks_outbox" WHERE resource = ? AND status IN ('PENDING', 'IN_FLIGHT', 'FAILED', 'REJECTED', 'CONFLICT')`,
          )
          .all(resource) as { record_id: string }[]
      ).map((row) => row.record_id),
    );

    if (full) {
      this.db.prepare(`DELETE FROM "_ks_snapshot_incoming" WHERE resource = ?`).run(resource);
      const stage = this.db.prepare(
        `INSERT OR IGNORE INTO "_ks_snapshot_incoming" (resource, record_id) VALUES (?, ?)`,
      );
      for (const row of rows) {
        if (typeof row.id === "string") stage.run(resource, row.id);
      }

      this.db
        .prepare(
          `DELETE FROM ${quote(resource)} WHERE "id" IN (
             SELECT s.record_id FROM "_ks_record_state" s
             WHERE s.resource = ? AND s.origin = 'cloud' AND s.hidden = 0
               AND NOT EXISTS (
                 SELECT 1 FROM "_ks_snapshot_incoming" i
                 WHERE i.resource = s.resource AND i.record_id = s.record_id
               )
               AND NOT EXISTS (
                 SELECT 1 FROM "_ks_outbox" o
                 WHERE o.resource = s.resource AND o.record_id = s.record_id
                   AND o.status IN ('PENDING', 'IN_FLIGHT', 'FAILED', 'REJECTED', 'CONFLICT')
               )
           )`,
        )
        .run(resource);

      this.db
        .prepare(
          `DELETE FROM "_ks_record_state"
           WHERE resource = ? AND origin = 'cloud'
             AND record_id NOT IN (SELECT record_id FROM "_ks_snapshot_incoming" WHERE resource = ?)
             AND record_id NOT IN (
               SELECT record_id FROM "_ks_outbox" WHERE resource = ?
                 AND status IN ('PENDING', 'IN_FLIGHT', 'FAILED', 'REJECTED', 'CONFLICT')
             )`,
        )
        .run(resource, resource, resource);
    }

    let applied = 0;
    for (const row of rows) {
      if (typeof row.id !== "string" || dirty.has(row.id)) continue;
      this.upsertRow(resource, row, meta);
      this.upsertState(resource, row.id, {
        origin: "cloud",
        hidden: 0,
        serverVersion: meta.versionField ? ((row[meta.versionField] as string | null) ?? null) : null,
        lastSyncedAt: this.nowIso(),
      });
      applied += 1;
    }

    this.db
      .prepare(
        `INSERT INTO "_ks_resource_state" (resource, version, row_count, synced_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(resource) DO UPDATE SET version = excluded.version, row_count = excluded.row_count, synced_at = excluded.synced_at`,
      )
      .run(resource, null, applied, this.nowIso());
  }

  // ---------------------------------------------------------------------
  // SQL helpers
  // ---------------------------------------------------------------------

  private insertRow(resource: string, row: RecordRow, meta: ModelMeta): void {
    const columns = Object.keys(meta.fields).filter((name) => row[name] !== undefined);
    if (!columns.includes("id")) throw new LocalStoreError("VALIDATION", "id is required");
    const values = columns.map((name) => toStorageValue(meta.fields[name], row[name], name));
    this.db
      .prepare(
        `INSERT INTO ${quote(resource)} (${columns.map(quote).join(", ")})
         VALUES (${columns.map(() => "?").join(", ")})`,
      )
      .run(...values);
  }

  private updateRow(
    resource: string,
    id: string,
    patch: RecordRow,
    meta: ModelMeta,
    now: string,
  ): void {
    const columns = Object.keys(patch).filter((name) => meta.fields[name]);
    if (meta.fields.updatedAt && !columns.includes("updatedAt")) columns.push("updatedAt");
    const assignments = columns.map((name) => `${quote(name)} = ?`);
    const values = columns.map((name) =>
      toStorageValue(meta.fields[name], name === "updatedAt" ? now : patch[name], name),
    );
    values.push(id);
    this.db
      .prepare(`UPDATE ${quote(resource)} SET ${assignments.join(", ")} WHERE "id" = ?`)
      .run(...values);
  }

  private upsertRow(resource: string, record: RecordRow, meta: ModelMeta): void {
    const columns = Object.keys(meta.fields).filter((name) => record[name] !== undefined);
    if (!columns.includes("id")) {
      throw new LocalStoreError("VALIDATION", `${resource} record is missing fields`);
    }
    const values = columns.map((name) => toStorageValue(meta.fields[name], record[name], name));
    const updates = columns
      .filter((name) => name !== "id")
      .map((name) => `${quote(name)} = excluded.${quote(name)}`);
    this.db
      .prepare(
        `INSERT INTO ${quote(resource)} (${columns.map(quote).join(", ")})
         VALUES (${columns.map(() => "?").join(", ")})
         ${updates.length > 0 ? `ON CONFLICT("id") DO UPDATE SET ${updates.join(", ")}` : "ON CONFLICT(\"id\") DO NOTHING"}`,
      )
      .run(...values);
  }

  private upsertState(
    resource: string,
    recordId: string,
    state: {
      origin: string;
      hidden: number;
      serverVersion: string | null;
      lastSyncedAt: string | null;
    },
  ): void {
    this.db
      .prepare(
        `INSERT INTO "_ks_record_state"
           (resource, record_id, origin, hidden, server_version, last_synced_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(resource, record_id) DO UPDATE SET
           origin = excluded.origin,
           hidden = excluded.hidden,
           server_version = excluded.server_version,
           last_synced_at = excluded.last_synced_at,
           updated_at = excluded.updated_at`,
      )
      .run(
        resource,
        recordId,
        state.origin,
        state.hidden,
        state.serverVersion,
        state.lastSyncedAt,
        this.nowIso(),
      );
  }
}

export type { FieldMeta, ModelMeta };
