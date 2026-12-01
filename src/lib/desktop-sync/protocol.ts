/**
 * Desktop synchronization protocol shared by the website API and the
 * Electron client in "kazi saba electron version". Bump the version on both
 * sides together when the wire format changes.
 */
export const DESKTOP_SYNC_PROTOCOL_VERSION = 1;

export const DESKTOP_SYNC_PREFIX = "/api/desktop-sync";

export const DESKTOP_SYNC_MAX_OPERATIONS = 200;

export const DESKTOP_SYNC_DEFAULT_PAGE_SIZE = 500;

export type DesktopOperationType = "CREATE" | "UPDATE" | "DELETE";

export type DesktopOperationStatus = "applied" | "duplicate" | "conflict" | "rejected" | "retry";

export type DesktopOperation = {
  id: string;
  type: DesktopOperationType;
  resource: string;
  recordId: string;
  payload?: Record<string, unknown> | null;
  baseVersion?: string | null;
  createdAt?: string;
};

export type DesktopOperationResult = {
  id: string;
  status: DesktopOperationStatus;
  record?: Record<string, unknown> | null;
  error?: string;
  code?: string;
};

export type DesktopSnapshotManifest = {
  protocolVersion: number;
  serverTime: string;
  supportsIncremental: boolean;
  resources: { name: string }[];
};
