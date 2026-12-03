import type { RecordRow } from "../db/store.js";
import type { OperationType } from "../db/store.js";

export const SYNC_PROTOCOL_VERSION = 1;

export type AuthHeadersProvider = () => Promise<Record<string, string>> | Record<string, string>;

export type OperationInput = {
  id: string;
  type: OperationType;
  resource: string;
  recordId: string;
  payload: RecordRow | null;
  baseVersion: string | null;
  createdAt: string;
};

export type OperationResultStatus = "applied" | "duplicate" | "conflict" | "rejected" | "retry";

export type OperationResult = {
  id: string;
  status: OperationResultStatus;
  record?: RecordRow | null;
  error?: string;
  code?: string;
};

export type OperationsResponse = {
  serverTime: string;
  results: OperationResult[];
};

export type SnapshotResource = {
  name: string;
  count?: number;
};

export type SnapshotManifest = {
  protocolVersion: number;
  serverTime: string;
  supportsIncremental: boolean;
  resources: SnapshotResource[];
};

export type SyncMembership = {
  userRoles: Array<{ userId: string; roleId: string }>;
  rolePermissions: Array<{ roleId: string; permissionId: string }>;
};

export type SnapshotPage = {
  resource: string;
  rows: RecordRow[];
  nextCursor: string | null;
  serverTime: string;
  full: boolean;
};

export type ConnectivityState = "online" | "offline" | "unauthenticated" | "unsupported";

export type SessionIdentity = {
  user: {
    id: string;
    email: string;
    fullName: string;
    roles: string[];
    permissions: string[];
    departmentCode: string | null;
    employeeId: string | null;
  };
  /** Server-side session expiry (ISO 8601). */
  expiresAt: string;
};

export class SyncHttpError extends Error {
  readonly status: number;
  readonly code: string | null;

  constructor(status: number, message: string, code: string | null = null) {
    super(message);
    this.name = "SyncHttpError";
    this.status = status;
    this.code = code;
  }
}

export class SyncAuthError extends SyncHttpError {
  constructor(message = "The desktop session is no longer authenticated") {
    super(401, message, "unauthenticated");
    this.name = "SyncAuthError";
  }
}

export class SyncUnsupportedError extends SyncHttpError {
  constructor(message = "The backend does not expose the desktop synchronization API") {
    super(404, message, "unsupported");
    this.name = "SyncUnsupportedError";
  }
}

export type SyncClientOptions = {
  apiBaseUrl: string;
  apiPrefix?: string;
  protocolVersion?: number;
  requestTimeoutMs?: number;
  auth?: AuthHeadersProvider;
  fetchImpl?: typeof fetch;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Thin, protocol-aware HTTP client for the backend synchronization endpoints.
 * It carries no business logic and never stores credentials.
 */
export class SyncClient {
  private readonly baseUrl: string;
  private readonly prefix: string;
  private readonly protocolVersion: number;
  private readonly timeoutMs: number;
  private readonly auth?: AuthHeadersProvider;
  private readonly fetchImpl: typeof fetch;

  constructor(options: SyncClientOptions) {
    this.baseUrl = options.apiBaseUrl.replace(/\/$/, "");
    this.prefix = (options.apiPrefix ?? "/api/desktop-sync").replace(/\/$/, "");
    this.protocolVersion = options.protocolVersion ?? SYNC_PROTOCOL_VERSION;
    this.timeoutMs = options.requestTimeoutMs ?? 20_000;
    this.auth = options.auth;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  private async headers(): Promise<Record<string, string>> {
    const extra = this.auth ? await this.auth() : {};
    return {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-KS-Desktop-Protocol": String(this.protocolVersion),
      ...extra,
    };
  }

  private async request(path: string, init: RequestInit = {}): Promise<Response> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      return await this.fetchImpl(`${this.baseUrl}${this.prefix}${path}`, {
        ...init,
        headers: { ...(await this.headers()), ...(init.headers as Record<string, string> | undefined) },
        signal: controller.signal,
        cache: "no-store",
      });
    } finally {
      clearTimeout(timeout);
    }
  }

  private async readJson(response: Response): Promise<unknown> {
    const text = await response.text();
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch {
      throw new SyncHttpError(response.status, "Backend returned an invalid JSON response");
    }
  }

  /**
   * Connectivity probe. Any configuration from 401/403 through 5xx is reported
   * precisely so the desktop can distinguish "no internet" from "session
   * expired" or "synchronization not deployed yet".
   */
  async health(): Promise<ConnectivityState> {
    try {
      const response = await this.request("/health", { method: "GET" });
      if (response.status === 401 || response.status === 403) return "unauthenticated";
      if (response.status === 404) return "unsupported";
      if (!response.ok) return "offline";
      const body = await this.readJson(response);
      if (isRecord(body) && body.status === "ok") return "online";
      return "offline";
    } catch {
      return "offline";
    }
  }

  /**
   * Fetches the authenticated identity for offline recovery. Throws
   * SyncAuthError when the server rejects the session, so the caller can lock
   * the desktop instead of trusting a stale cache.
   */
  async sessionIdentity(): Promise<SessionIdentity> {
    const response = await this.request("/session", { method: "GET" });
    if (response.status === 404) throw new SyncUnsupportedError();
    if (response.status === 401 || response.status === 403) throw new SyncAuthError();
    if (!response.ok) {
      throw new SyncHttpError(response.status, `Session lookup failed (${response.status})`);
    }
    const body = await this.readJson(response);
    if (!isRecord(body) || !isRecord(body.user) || !isRecord(body.session)) {
      throw new SyncHttpError(response.status, "Session response is malformed");
    }
    const user = body.user;
    const expiresAt = body.session.expiresAt;
    if (
      typeof user.id !== "string" ||
      typeof user.email !== "string" ||
      typeof user.fullName !== "string" ||
      !Array.isArray(user.roles) ||
      !Array.isArray(user.permissions) ||
      typeof expiresAt !== "string"
    ) {
      throw new SyncHttpError(response.status, "Session response is malformed");
    }
    return {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        roles: user.roles.filter((role): role is string => typeof role === "string"),
        permissions: user.permissions.filter((permission): permission is string => typeof permission === "string"),
        departmentCode: typeof user.departmentCode === "string" ? user.departmentCode : null,
        employeeId: typeof user.employeeId === "string" ? user.employeeId : null,
      },
      expiresAt,
    };
  }

  async manifest(): Promise<SnapshotManifest> {
    const response = await this.request("", { method: "GET" });
    if (response.status === 404) throw new SyncUnsupportedError();
    if (response.status === 401 || response.status === 403) throw new SyncAuthError();
    if (!response.ok) throw new SyncHttpError(response.status, `Snapshot manifest failed (${response.status})`);
    const body = await this.readJson(response);
    if (!isRecord(body) || !Array.isArray(body.resources)) {
      throw new SyncHttpError(response.status, "Snapshot manifest is malformed");
    }
    const resources: SnapshotResource[] = body.resources
      .filter((entry): entry is Record<string, unknown> => isRecord(entry))
      .map((entry) => ({
        name: String(entry.name),
        count: typeof entry.count === "number" ? entry.count : undefined,
      }))
      .filter((entry) => entry.name.length > 0);

    return {
      protocolVersion: Number(body.protocolVersion ?? this.protocolVersion),
      serverTime: String(body.serverTime ?? new Date().toISOString()),
      supportsIncremental: body.supportsIncremental !== false,
      resources,
    };
  }

  async snapshotPage(
    resource: string,
    options: { cursor?: string | null; since?: string | null; limit?: number } = {},
  ): Promise<SnapshotPage> {
    const params = new URLSearchParams({ resource });
    if (options.cursor) params.set("cursor", options.cursor);
    if (options.since) params.set("since", options.since);
    if (options.limit) params.set("limit", String(options.limit));

    const response = await this.request(`?${params.toString()}`, { method: "GET" });
    if (response.status === 404) throw new SyncUnsupportedError();
    if (response.status === 401 || response.status === 403) throw new SyncAuthError();
    if (!response.ok) {
      throw new SyncHttpError(response.status, `Snapshot fetch for ${resource} failed (${response.status})`);
    }
    const body = await this.readJson(response);
    if (!isRecord(body) || !Array.isArray(body.rows)) {
      throw new SyncHttpError(response.status, `Snapshot page for ${resource} is malformed`);
    }
    return {
      resource,
      rows: body.rows.filter(isRecord) as RecordRow[],
      nextCursor: typeof body.nextCursor === "string" ? body.nextCursor : null,
      serverTime: String(body.serverTime ?? new Date().toISOString()),
      full: body.full !== false,
    };
  }

  /**
   * Role membership and role permissions for the administration screens.
   * These tables have composite keys and no `id`, so they are not part of the
   * generic snapshot; an older backend without the feed simply returns none.
   */
  async membership(): Promise<SyncMembership> {
    const response = await this.request("/membership", { method: "GET" });
    if (response.status === 404) return { userRoles: [], rolePermissions: [] };
    if (response.status === 401 || response.status === 403) throw new SyncAuthError();
    if (!response.ok) {
      throw new SyncHttpError(response.status, `Membership fetch failed (${response.status})`);
    }
    const body = await this.readJson(response);
    if (!isRecord(body)) return { userRoles: [], rolePermissions: [] };
    const userRoles = Array.isArray(body.userRoles) ? body.userRoles : [];
    const rolePermissions = Array.isArray(body.rolePermissions) ? body.rolePermissions : [];
    return {
      userRoles: userRoles.filter(isRecord).map((row) => ({
        userId: String(row.userId ?? ""),
        roleId: String(row.roleId ?? ""),
      })).filter((row) => row.userId && row.roleId),
      rolePermissions: rolePermissions.filter(isRecord).map((row) => ({
        roleId: String(row.roleId ?? ""),
        permissionId: String(row.permissionId ?? ""),
      })).filter((row) => row.roleId && row.permissionId),
    };
  }

  async submitOperations(operations: OperationInput[], deviceId: string): Promise<OperationsResponse> {
    const response = await this.request("/operations", {
      method: "POST",
      body: JSON.stringify({
        protocolVersion: this.protocolVersion,
        deviceId,
        operations,
      }),
    });
    if (response.status === 404) throw new SyncUnsupportedError();
    if (response.status === 401 || response.status === 403) throw new SyncAuthError();
    if (!response.ok) {
      const body = await this.readJson(response);
      const message =
        isRecord(body) && typeof body.error === "string"
          ? body.error
          : `Synchronization upload failed (${response.status})`;
      throw new SyncHttpError(response.status, message);
    }
    const body = await this.readJson(response);
    if (!isRecord(body) || !Array.isArray(body.results)) {
      throw new SyncHttpError(response.status, "Synchronization response is malformed");
    }
    const results: OperationResult[] = body.results
      .filter((entry): entry is Record<string, unknown> => isRecord(entry))
      .map((entry) => ({
        id: String(entry.id),
        status: String(entry.status) as OperationResultStatus,
        record: isRecord(entry.record) ? (entry.record as RecordRow) : entry.record === null ? null : undefined,
        error: typeof entry.error === "string" ? entry.error : undefined,
        code: typeof entry.code === "string" ? entry.code : undefined,
      }));
    return {
      serverTime: String(body.serverTime ?? new Date().toISOString()),
      results,
    };
  }
}
