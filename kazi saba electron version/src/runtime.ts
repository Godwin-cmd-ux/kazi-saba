import { loadConfig, type DesktopConfig } from "./config.js";
import { ConnectivityMonitor } from "./connectivity.js";
import { openDatabase, type SqliteDatabase } from "./db/database.js";
import { LocalStore } from "./db/store.js";
import { SyncClient, type AuthHeadersProvider } from "./sync/client.js";
import { SyncEngine } from "./sync/engine.js";

export type DesktopRuntimeOptions = {
  config?: DesktopConfig;
  /** Supplies the Authorization header from Electron's cookie jar. */
  auth?: AuthHeadersProvider;
  /** Reuse the main process's client/monitor when it owns their lifecycle. */
  client?: SyncClient;
  monitor?: ConnectivityMonitor;
  /** False when Electron main starts/stops the shared monitor itself. */
  manageMonitor?: boolean;
  now?: () => Date;
};

export type DesktopRuntime = {
  config: DesktopConfig;
  db: SqliteDatabase;
  store: LocalStore;
  client: SyncClient;
  engine: SyncEngine;
  monitor: ConnectivityMonitor;
  start: () => void;
  stop: () => void;
};

/**
 * Wires the desktop foundation together: persistent SQLite snapshot, the
 * single outbox store, the global synchronization engine, and connectivity
 * monitoring. Phase 2's Electron main process owns exactly one runtime.
 */
export function createDesktopRuntime(options: DesktopRuntimeOptions = {}): DesktopRuntime {
  const config = options.config ?? loadConfig();
  const db = openDatabase(config.databasePath);
  const store = new LocalStore(db, options.now);

  const client =
    options.client ??
    new SyncClient({
      apiBaseUrl: config.apiBaseUrl,
      apiPrefix: config.sync.apiPrefix,
      protocolVersion: config.sync.protocolVersion,
      requestTimeoutMs: config.sync.requestTimeoutMs,
      auth: options.auth,
    });

  const engine = new SyncEngine({
    store,
    client,
    deviceId: store.deviceId(),
    batchSize: config.sync.batchSize,
    maxBackoffMs: config.sync.maxBackoffMs,
    fullSnapshotIntervalMs: config.sync.fullSnapshotIntervalMs,
    snapshotMaxAgeMs: config.sync.snapshotMaxAgeMs,
    now: options.now,
    // Sync failures were previously invisible: the default logger is a no-op,
    // so a failed snapshot left an empty mirror with no trace. Persist them.
    logger: (message, detail) => store.log("warn", message, detail),
  });

  const monitor =
    options.monitor ??
    new ConnectivityMonitor({
      client,
      intervalMs: config.sync.pollIntervalMs,
      probeTimeoutMs: config.sync.requestTimeoutMs,
    });
  const manageMonitor = options.manageMonitor !== false;

  const detach = engine.attachConnectivity(monitor);
  let started = false;

  return {
    config,
    db,
    store,
    client,
    engine,
    monitor,
    start(): void {
      if (started) return;
      started = true;
      engine.recover();
      if (config.sync.enabled && manageMonitor) monitor.start();
    },
    stop(): void {
      if (manageMonitor) monitor.stop();
      detach();
      if (started) db.close();
      started = false;
    },
  };
}
