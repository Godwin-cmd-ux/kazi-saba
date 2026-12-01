/**
 * KAZI SABA desktop — Phase 1 foundation.
 *
 * Public entry points for the Electron main process (Phase 2): local SQLite
 * snapshot, transactional outbox, one global synchronization engine, and
 * backend connectivity detection.
 */
export { loadConfig, defaultDataDirectory, ConfigError, DESKTOP_PROTOCOL_VERSION } from "./config.js";
export type { DesktopConfig, SyncConfig, DesktopEnvironment, LoadConfigOptions } from "./config.js";

export { openDatabase, openInMemoryDatabase, applySchema } from "./db/database.js";
export type { SqliteDatabase } from "./db/database.js";
export { LocalStore, LocalStoreError, isLocalStoreError, OPEN_STATUSES } from "./db/store.js";
export type {
  RecordRow,
  OutboxOperation,
  OutboxStatus,
  OperationType,
  WriteContext,
  ListOptions,
  SnapshotPayload,
  SnapshotMode,
} from "./db/store.js";

export { MODEL_META, GENERATED_FROM, modelMeta, modelNames, hasModel } from "./db/models.js";
export type { ModelMeta, FieldMeta } from "./db/models.js";

export {
  SyncClient,
  SyncHttpError,
  SyncAuthError,
  SyncUnsupportedError,
  SYNC_PROTOCOL_VERSION,
} from "./sync/client.js";
export type {
  AuthHeadersProvider,
  ConnectivityState,
  OperationInput,
  OperationResult,
  OperationsResponse,
  SnapshotManifest,
  SnapshotPage,
} from "./sync/client.js";

export { SyncEngine } from "./sync/engine.js";
export type { SyncPhase, SyncStatus, SyncReport, SyncEngineOptions } from "./sync/engine.js";

export { ConnectivityMonitor } from "./connectivity.js";
export type { ConnectivityOptions } from "./connectivity.js";

export { createDesktopRuntime } from "./runtime.js";
export type { DesktopRuntime, DesktopRuntimeOptions } from "./runtime.js";
