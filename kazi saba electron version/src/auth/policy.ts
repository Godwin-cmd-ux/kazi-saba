import { createHash } from "node:crypto";
import path from "node:path";
import type { ConnectivityStatus, SessionState } from "../desktop/types.js";
import type { SessionIdentity } from "../sync/client.js";

export const SESSION_CACHE_VERSION = 1;

/**
 * Identity cached for offline session recovery. It is encrypted at rest and
 * never contains a password, JWT or any other credential. It is a display and
 * gating hint only: the backend re-authorizes every synchronization request.
 */
export type CachedDesktopSession = {
  version: number;
  userId: string;
  email: string;
  fullName: string;
  roles: string[];
  permissions: string[];
  departmentCode: string | null;
  employeeId: string | null;
  /** Server-side session expiry (ISO 8601). Offline use is bounded by this. */
  expiresAt: string;
  cachedAt: string;
};

export function buildCachedSession(identity: SessionIdentity, now: Date = new Date()): CachedDesktopSession {
  return {
    version: SESSION_CACHE_VERSION,
    userId: identity.user.id,
    email: identity.user.email,
    fullName: identity.user.fullName,
    roles: [...identity.user.roles],
    permissions: [...identity.user.permissions],
    departmentCode: identity.user.departmentCode ?? null,
    employeeId: identity.user.employeeId ?? null,
    expiresAt: identity.expiresAt,
    cachedAt: now.toISOString(),
  };
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === "string");
}

function isIsoDate(value: unknown): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

/** Runtime validation for anything read back from the encrypted cache. */
export function parseCachedSession(value: unknown): CachedDesktopSession | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const entry = value as Record<string, unknown>;
  if (entry.version !== SESSION_CACHE_VERSION) return null;
  if (typeof entry.userId !== "string" || entry.userId.length === 0) return null;
  if (typeof entry.email !== "string" || typeof entry.fullName !== "string") return null;
  if (!isStringArray(entry.roles) || !isStringArray(entry.permissions)) return null;
  if (entry.departmentCode !== null && typeof entry.departmentCode !== "string") return null;
  if (entry.employeeId !== null && typeof entry.employeeId !== "string") return null;
  if (!isIsoDate(entry.expiresAt) || !isIsoDate(entry.cachedAt)) return null;
  return {
    version: SESSION_CACHE_VERSION,
    userId: entry.userId,
    email: entry.email,
    fullName: entry.fullName,
    roles: [...entry.roles],
    permissions: [...entry.permissions],
    departmentCode: entry.departmentCode ?? null,
    employeeId: entry.employeeId ?? null,
    expiresAt: entry.expiresAt,
    cachedAt: entry.cachedAt,
  };
}

export function isSessionExpired(session: CachedDesktopSession, now: Date = new Date()): boolean {
  const expiresAt = Date.parse(session.expiresAt);
  return !Number.isFinite(expiresAt) || expiresAt <= now.getTime();
}

/**
 * Local session state. `online` means the server validated the session during
 * this run; `offline-authenticated` means the encrypted cache is still inside
 * the server-issued expiry and no server rejection has been observed.
 */
export function evaluateSessionState(
  session: CachedDesktopSession | null,
  options: { now?: Date; connectivity: ConnectivityStatus },
): SessionState {
  const now = options.now ?? new Date();
  if (!session) return "signed-out";
  if (isSessionExpired(session, now)) return "expired";
  if (options.connectivity === "online") return "authenticated";
  if (options.connectivity === "unauthenticated") return "signed-out";
  return "offline-authenticated";
}

export function isSessionUsable(
  session: CachedDesktopSession | null,
  options: { now?: Date; connectivity: ConnectivityStatus },
): boolean {
  const state = evaluateSessionState(session, options);
  return state === "authenticated" || state === "offline-authenticated";
}

/**
 * Local data is partitioned per user so pending operations and cached records
 * can never be read, synced or "handed over" to a different employee. The
 * directory name is a hash, never a user-controlled path fragment.
 */
export function profileDatabasePath(dataDirectory: string, userId: string): string {
  const digest = createHash("sha256").update(userId).digest("hex").slice(0, 32);
  return path.join(dataDirectory, "profiles", digest, "kazisaba-desktop.sqlite");
}

export function sessionBelongsTo(session: CachedDesktopSession | null, userId: string): boolean {
  return session !== null && session.userId === userId;
}
