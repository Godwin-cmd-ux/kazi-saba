import fs from "node:fs";
import path from "node:path";
import { ConfigError, loadConfig, type DesktopConfig } from "../config.js";

export type StoredDesktopConfig = {
  websiteUrl?: string;
  apiBaseUrl?: string;
  dataDirectory?: string;
};

export type DesktopConfigLoadResult = {
  config: DesktopConfig;
  warnings: string[];
  configPath: string;
};

function pickString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export function readStoredDesktopConfig(configPath: string): {
  value: StoredDesktopConfig;
  warning?: string;
} {
  try {
    if (!fs.existsSync(configPath)) return { value: {} };
    const parsed: unknown = JSON.parse(fs.readFileSync(configPath, "utf8"));
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return { value: {}, warning: `${configPath} must contain a JSON object; defaults are used.` };
    }
    const record = parsed as Record<string, unknown>;
    return {
      value: {
        websiteUrl: pickString(record.websiteUrl),
        apiBaseUrl: pickString(record.apiBaseUrl),
        dataDirectory: pickString(record.dataDirectory),
      },
    };
  } catch (error) {
    return {
      value: {},
      warning: `${configPath} could not be read (${error instanceof Error ? error.message : "invalid JSON"}); defaults are used.`,
    };
  }
}

/**
 * Resolves the runtime configuration for the packaged application.
 *
 * Precedence: environment variables (development/IT override) → the writable
 * `config.json` in the user data directory → documented defaults.
 * An invalid stored configuration falls back to defaults instead of bricking
 * the desktop client.
 */
export function resolveDesktopConfig(
  userDataDirectory: string,
  env: NodeJS.ProcessEnv = process.env,
): DesktopConfigLoadResult {
  const configPath = path.join(userDataDirectory, "config.json");
  const stored = readStoredDesktopConfig(configPath);
  const warnings = stored.warning ? [stored.warning] : [];

  const overrides: Partial<DesktopConfig> = {};
  if (!env.KAZISABA_WEBSITE_URL?.trim() && stored.value.websiteUrl) {
    overrides.websiteUrl = stored.value.websiteUrl;
  }
  if (!env.KAZISABA_API_URL?.trim() && stored.value.apiBaseUrl) {
    overrides.apiBaseUrl = stored.value.apiBaseUrl;
  }
  if (!env.KAZISABA_DATA_DIR?.trim() && stored.value.dataDirectory) {
    overrides.dataDirectory = stored.value.dataDirectory;
  }

  try {
    return { config: loadConfig({ env, overrides }), warnings, configPath };
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    warnings.push(`${error.message} Falling back to the default configuration.`);
    return { config: loadConfig({ env }), warnings, configPath };
  }
}
