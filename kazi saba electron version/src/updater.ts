import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

/**
 * In-app update support for the desktop client.
 *
 * The whole mechanism is a version comparison against a manifest published by
 * the website plus a verified installer download. Nothing here depends on
 * Electron, so every rule (ordering, deferral, integrity) is unit-tested; the
 * main process only supplies the paths and the process launch.
 */

export const UPDATE_CHANNEL = "stable";
export const UPDATE_PLATFORM = "win32-x64";
export const UPDATE_MANIFEST_PATH = "/api/desktop/release";
/** How long "Later" hides a non-mandatory version. */
export const UPDATE_DEFER_MS = 7 * 24 * 60 * 60 * 1000;

export type ReleaseManifest = {
  version: string;
  notes: string | null;
  url: string;
  sha256: string | null;
  bytes: number | null;
  mandatory: boolean;
  publishedAt: string | null;
};

export type UpdatePreferences = {
  deferredVersion: string | null;
  deferredUntil: string | null;
  lastCheckedAt: string | null;
};

export const emptyUpdatePreferences: UpdatePreferences = {
  deferredVersion: null,
  deferredUntil: null,
  lastCheckedAt: null,
};

/** `1.2.3` → `[1, 2, 3]`; a pre-release suffix is ignored (`1.2.3-beta.1`). */
export function parseVersion(raw: unknown): number[] | null {
  if (typeof raw !== "string") return null;
  const base = raw.trim().replace(/^v/i, "").split(/[-+]/)[0];
  if (!base) return null;
  const parts = base.split(".");
  if (parts.length > 4) return null;
  const numbers: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,6}$/.test(part)) return null;
    numbers.push(Number(part));
  }
  while (numbers.length < 3) numbers.push(0);
  return numbers;
}

/** Negative when `a` is older than `b`, positive when newer, 0 when equal. */
export function compareVersions(a: string, b: string): number {
  const left = parseVersion(a) ?? [0, 0, 0];
  const right = parseVersion(b) ?? [0, 0, 0];
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const one = left[index] ?? 0;
    const other = right[index] ?? 0;
    if (one !== other) return one < other ? -1 : 1;
  }
  return 0;
}

export function isNewerVersion(candidate: string, current: string): boolean {
  return compareVersions(candidate, current) > 0;
}

/** Accepts only a manifest that can actually be acted on. */
export function parseReleaseManifest(payload: unknown): ReleaseManifest | null {
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return null;
  const row = payload as Record<string, unknown>;
  const version = typeof row.version === "string" ? row.version.trim() : "";
  const url = typeof row.url === "string" ? row.url.trim() : "";
  if (!parseVersion(version)) return null;
  if (!/^https?:\/\/[^\s]+$/i.test(url)) return null;

  const sha256 =
    typeof row.sha256 === "string" && /^[0-9a-fA-F]{64}$/.test(row.sha256.trim())
      ? row.sha256.trim().toLowerCase()
      : null;
  const bytes =
    typeof row.bytes === "number" && Number.isInteger(row.bytes) && row.bytes > 0 ? row.bytes : null;
  const notes =
    typeof row.notes === "string" && row.notes.trim()
      ? row.notes.trim().slice(0, 2000)
      : null;
  const publishedAt =
    typeof row.publishedAt === "string" && !Number.isNaN(new Date(row.publishedAt).getTime())
      ? row.publishedAt
      : null;

  return {
    version,
    url,
    sha256,
    bytes,
    notes,
    publishedAt,
    mandatory: row.mandatory === true,
  };
}

export type UpdateCheckResult = {
  manifest: ReleaseManifest | null;
  status: number;
  error: string | null;
};

/**
 * Reads the release feed. Any failure is a quiet "no update": being offline
 * must never block the application from starting.
 */
export async function fetchLatestRelease(options: {
  apiBaseUrl: string;
  platform?: string;
  channel?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<UpdateCheckResult> {
  const doFetch = options.fetchImpl ?? fetch;
  const base = options.apiBaseUrl.replace(/\/+$/, "");
  const query = new URLSearchParams({
    platform: options.platform ?? UPDATE_PLATFORM,
    channel: options.channel ?? UPDATE_CHANNEL,
  });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 15_000);
  timer.unref?.();

  try {
    const response = await doFetch(`${base}${UPDATE_MANIFEST_PATH}?${query.toString()}`, {
      method: "GET",
      headers: { accept: "application/json", "cache-control": "no-cache" },
      signal: controller.signal,
      cache: "no-store",
    });
    if (response.status === 404 || response.status === 204) {
      return { manifest: null, status: response.status, error: null };
    }
    if (!response.ok) {
      return { manifest: null, status: response.status, error: `Update check failed (${response.status}).` };
    }
    const payload = await response.json().catch(() => null);
    const manifest = parseReleaseManifest(payload);
    return manifest
      ? { manifest, status: response.status, error: null }
      : { manifest: null, status: response.status, error: "The update feed returned an unusable manifest." };
  } catch (error) {
    const reason =
      error instanceof Error && error.name === "AbortError"
        ? "The update check timed out."
        : "The update server could not be reached.";
    return { manifest: null, status: 0, error: reason };
  } finally {
    clearTimeout(timer);
  }
}

export function parseUpdatePreferences(payload: unknown): UpdatePreferences {
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
    return { ...emptyUpdatePreferences };
  }
  const row = payload as Record<string, unknown>;
  const string = (value: unknown): string | null =>
    typeof value === "string" && value.trim() ? value.trim() : null;
  return {
    deferredVersion: string(row.deferredVersion),
    deferredUntil: string(row.deferredUntil),
    lastCheckedAt: string(row.lastCheckedAt),
  };
}

/**
 * A deferral only hides the exact version the user postponed; a newer release,
 * or a mandatory one, is offered again straight away.
 */
export function shouldPromptForUpdate(
  manifest: ReleaseManifest,
  preferences: UpdatePreferences,
  now: Date = new Date(),
): boolean {
  if (manifest.mandatory) return true;
  if (preferences.deferredVersion !== manifest.version) return true;
  if (!preferences.deferredUntil) return false;
  const until = new Date(preferences.deferredUntil);
  if (Number.isNaN(until.getTime())) return true;
  return until.getTime() <= now.getTime();
}

export async function readUpdatePreferences(filePath: string): Promise<UpdatePreferences> {
  try {
    const text = await readFile(filePath, "utf8");
    return parseUpdatePreferences(JSON.parse(text));
  } catch {
    return { ...emptyUpdatePreferences };
  }
}

export async function writeUpdatePreferences(
  filePath: string,
  preferences: UpdatePreferences,
): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(preferences, null, 2)}\n`, "utf8");
}

/** The file name the installer is saved under, derived from the manifest URL. */
export function installerFileName(manifest: ReleaseManifest): string {
  const candidate = (() => {
    try {
      return path.basename(new URL(manifest.url).pathname);
    } catch {
      return "";
    }
  })();
  if (/^[A-Za-z0-9._ -]{1,120}\.exe$/i.test(candidate)) return candidate;
  return `KAZISABA-IMS-Desktop-Setup-${manifest.version.replace(/[^0-9.]/g, "")}.exe`;
}

export type DownloadProgress = {
  downloaded: number;
  total: number | null;
  percent: number;
};

export type DownloadResult = { path: string; bytes: number; sha256: string };

/**
 * Streams an installer to disk, hashing as it goes, and only leaves the final
 * file in place when the size and SHA-256 match the manifest. A partial or
 * tampered download is deleted, never executed.
 */
export async function downloadInstaller(options: {
  url: string;
  destination: string;
  expectedSha256?: string | null;
  expectedBytes?: number | null;
  fetchImpl?: typeof fetch;
  onProgress?: (progress: DownloadProgress) => void;
  timeoutMs?: number;
}): Promise<DownloadResult> {
  const doFetch = options.fetchImpl ?? fetch;
  const destination = options.destination;
  const partial = `${destination}.part`;
  await mkdir(path.dirname(destination), { recursive: true });
  await rm(partial, { force: true });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 15 * 60_000);
  timer.unref?.();

  try {
    const response = await doFetch(options.url, {
      method: "GET",
      signal: controller.signal,
      cache: "no-store",
      headers: { accept: "application/octet-stream" },
    });
    if (!response.ok || !response.body) {
      throw new Error(`The installer download failed (${response.status}).`);
    }

    const headerLength = Number(response.headers.get("content-length"));
    const total =
      Number.isFinite(headerLength) && headerLength > 0
        ? headerLength
        : options.expectedBytes ?? null;

    const hash = createHash("sha256");
    let downloaded = 0;
    let lastReport = 0;

    const body = Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]);
    body.on("data", (chunk: Buffer) => {
      hash.update(chunk);
      downloaded += chunk.length;
      const now = Date.now();
      if (options.onProgress && (now - lastReport > 200 || (total && downloaded >= total))) {
        lastReport = now;
        options.onProgress({
          downloaded,
          total,
          percent: total ? Math.min(100, Math.floor((downloaded / total) * 100)) : 0,
        });
      }
    });

    await pipeline(body, createWriteStream(partial));

    const digest = hash.digest("hex");
    if (options.expectedBytes && downloaded !== options.expectedBytes) {
      throw new Error(
        `The installer is ${downloaded} bytes; ${options.expectedBytes} were expected. The download may have been cut short.`,
      );
    }
    if (options.expectedSha256 && digest !== options.expectedSha256.toLowerCase()) {
      throw new Error("The installer failed its integrity check and was discarded.");
    }

    await rename(partial, destination);
    options.onProgress?.({ downloaded, total: downloaded, percent: 100 });
    return { path: destination, bytes: downloaded, sha256: digest };
  } catch (error) {
    await rm(partial, { force: true }).catch(() => {});
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function quoteCmd(value: string): string {
  return `"${value.replace(/"/g, "")}"`;
}

/**
 * A short detached batch file: wait for this process to exit, run the NSIS
 * installer silently over the running installation, then start the freshly
 * installed executable. The local database lives in %APPDATA%, so it is left
 * untouched by the install.
 */
export function relaunchScript(installerPath: string, appExePath: string): string {
  return [
    "@echo off",
    "setlocal",
    "ping 127.0.0.1 -n 4 > nul",
    `start "" /wait ${quoteCmd(installerPath)} /S`,
    "ping 127.0.0.1 -n 3 > nul",
    `start "" ${quoteCmd(appExePath)}`,
    'del "%~f0"',
    "",
  ].join("\r\n");
}

export async function writeRelaunchScript(
  directory: string,
  installerPath: string,
  appExePath: string,
): Promise<string> {
  await mkdir(directory, { recursive: true });
  const scriptPath = path.join(directory, "apply-update.cmd");
  await writeFile(scriptPath, relaunchScript(installerPath, appExePath), "utf8");
  return scriptPath;
}
