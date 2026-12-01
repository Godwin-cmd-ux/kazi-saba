import os from "node:os";
import path from "node:path";

/**
 * Protocol version shared with the backend. Bump together with
 * `src/lib/desktop-sync/protocol.ts` in the website project.
 */
export const DESKTOP_PROTOCOL_VERSION = 1;

export const DEFAULT_WEBSITE_URL = "https://kazisaba.co.tz";

export type DesktopEnvironment = "development" | "production";

export type SyncConfig = {
  enabled: boolean;
  /** Maximum operations submitted in one HTTP request. */
  batchSize: number;
  /** Per-request timeout. */
  requestTimeoutMs: number;
  /** Connectivity probe interval. */
  pollIntervalMs: number;
  /** Full (authoritative) snapshot interval; incremental refreshes run in between. */
  fullSnapshotIntervalMs: number;
  /** How old a downloaded snapshot may be before the next sync refreshes it. */
  snapshotMaxAgeMs: number;
  /** Upper bound for retry backoff. */
  maxBackoffMs: number;
  /** Backend route prefix; kept configurable so a reverse proxy can remap it. */
  apiPrefix: string;
  protocolVersion: number;
};

export type DesktopConfig = {
  appName: string;
  appVersion: string;
  environment: DesktopEnvironment;
  websiteUrl: string;
  apiBaseUrl: string;
  dataDirectory: string;
  databasePath: string;
  sync: SyncConfig;
};

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

function readUrl(raw: string | undefined, fallback: string, label: string): string {
  const value = raw?.trim() || fallback;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ConfigError(`${label} is not a valid absolute URL: ${value}`);
  }
  const loopback = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) {
    throw new ConfigError(`${label} must use https:// (http:// is allowed only for loopback).`);
  }
  return url.toString().replace(/\/$/, "");
}

function readBool(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined || raw.trim() === "") return fallback;
  return !["0", "false", "no", "off"].includes(raw.trim().toLowerCase());
}

function readInt(raw: string | undefined, fallback: number, minimum: number): number {
  if (raw === undefined || raw.trim() === "") return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < minimum) return fallback;
  return parsed;
}

export function defaultDataDirectory(env: NodeJS.ProcessEnv = process.env): string {
  if (env.APPDATA) return path.join(env.APPDATA, "KaziSaba IMS Desktop");
  if (env.XDG_CONFIG_HOME) return path.join(env.XDG_CONFIG_HOME, "kazisaba-desktop");
  return path.join(os.homedir(), ".config", "kazisaba-desktop");
}

export type LoadConfigOptions = {
  env?: NodeJS.ProcessEnv;
  overrides?: Partial<Omit<DesktopConfig, "sync">> & { sync?: Partial<SyncConfig> };
};

/**
 * Resolves desktop configuration. Production URLs are never hardcoded across
 * the codebase: only the documented default lives here, and it can be
 * overridden through the environment or an explicit override object.
 */
export function loadConfig(options: LoadConfigOptions = {}): DesktopConfig {
  const env = options.env ?? process.env;
  const overrides = options.overrides ?? {};
  const environment: DesktopEnvironment =
    overrides.environment ?? (env.KAZISABA_ENV === "development" ? "development" : "production");

  const websiteUrl = readUrl(overrides.websiteUrl ?? env.KAZISABA_WEBSITE_URL, DEFAULT_WEBSITE_URL, "KAZISABA_WEBSITE_URL");
  const apiBaseUrl = readUrl(overrides.apiBaseUrl ?? env.KAZISABA_API_URL, websiteUrl, "KAZISABA_API_URL");

  const dataDirectory = overrides.dataDirectory ?? env.KAZISABA_DATA_DIR?.trim() ?? defaultDataDirectory(env);
  const databasePath = overrides.databasePath ?? path.join(dataDirectory, "kazisaba-desktop.sqlite");

  const sync: SyncConfig = {
    enabled: readBool(env.KAZISABA_SYNC_ENABLED, true),
    batchSize: readInt(env.KAZISABA_SYNC_BATCH_SIZE, 50, 1),
    requestTimeoutMs: readInt(env.KAZISABA_REQUEST_TIMEOUT_MS, 20_000, 1_000),
    pollIntervalMs: readInt(env.KAZISABA_SYNC_POLL_MS, 15_000, 1_000),
    fullSnapshotIntervalMs: 24 * 60 * 60 * 1000,
    snapshotMaxAgeMs: readInt(env.KAZISABA_SNAPSHOT_MAX_AGE_MS, 15 * 60 * 1000, 60_000),
    maxBackoffMs: 5 * 60 * 1000,
    apiPrefix: "/api/desktop-sync",
    protocolVersion: DESKTOP_PROTOCOL_VERSION,
    ...overrides.sync,
  };
  if (sync.batchSize > 200) sync.batchSize = 200;

  return {
    appName: overrides.appName ?? "KAZISABA IMS Desktop",
    appVersion: overrides.appVersion ?? "0.1.0",
    environment: overrides.environment ?? environment,
    websiteUrl,
    apiBaseUrl,
    dataDirectory,
    databasePath,
    sync,
  };
}
