import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import {
  compareVersions,
  downloadInstaller,
  fetchLatestRelease,
  installerFileName,
  isNewerVersion,
  parseReleaseManifest,
  parseUpdatePreferences,
  parseVersion,
  readUpdatePreferences,
  relaunchScript,
  shouldPromptForUpdate,
  writeUpdatePreferences,
  type ReleaseManifest,
} from "../src/updater.js";

const manifestInput = {
  version: "1.1.0",
  notes: "In-app updates",
  url: "https://kazisaba.co.tz/api/desktop/release/file?version=1.1.0",
  sha256: "a".repeat(64),
  bytes: 2048,
  mandatory: false,
  publishedAt: "2026-12-03T18:00:00.000Z",
};

test("versions compare numerically, not as strings", () => {
  assert.equal(compareVersions("1.10.0", "1.9.0"), 1);
  assert.equal(compareVersions("1.0.10", "1.0.9"), 1);
  assert.equal(compareVersions("2.0.0", "1.99.99"), 1);
  assert.equal(compareVersions("1.1.0", "1.1.0"), 0);
  assert.equal(compareVersions("1.1", "1.1.0"), 0);
  assert.equal(compareVersions("v1.2.0", "1.1.9"), 1);
  assert.equal(compareVersions("1.1.0-beta.1", "1.1.0"), 0);
  assert.equal(compareVersions("0.9.0", "1.0.0"), -1);
  assert.deepEqual(parseVersion("1.2"), [1, 2, 0]);
  assert.equal(parseVersion("latest"), null);
  assert.equal(parseVersion(12), null);
  assert.equal(isNewerVersion("1.0.0", "1.0.0"), false);
  assert.equal(isNewerVersion("1.0.1", "1.0.0"), true);
});

test("a manifest is only accepted when it can be acted on", () => {
  const parsed = parseReleaseManifest(manifestInput);
  assert.ok(parsed);
  assert.equal(parsed.version, "1.1.0");
  assert.equal(parsed.sha256, "a".repeat(64));
  assert.equal(parsed.mandatory, false);

  assert.equal(parseReleaseManifest(null), null);
  assert.equal(parseReleaseManifest({ ...manifestInput, version: "newest" }), null);
  assert.equal(parseReleaseManifest({ ...manifestInput, url: "javascript:alert(1)" }), null);
  assert.equal(parseReleaseManifest({ ...manifestInput, url: "" }), null);

  const noHash = parseReleaseManifest({ ...manifestInput, sha256: "short", bytes: -1 });
  assert.ok(noHash);
  assert.equal(noHash.sha256, null);
  assert.equal(noHash.bytes, null);
});

test("deferral hides only the postponed version, and only until it expires", () => {
  const manifest = parseReleaseManifest(manifestInput) as ReleaseManifest;
  const now = new Date("2026-12-03T20:00:00.000Z");
  const later = new Date("2026-12-10T20:00:00.000Z");

  assert.equal(shouldPromptForUpdate(manifest, { ...emptyPrefs }, now), true);
  assert.equal(
    shouldPromptForUpdate(
      manifest,
      { deferredVersion: "1.1.0", deferredUntil: later.toISOString(), lastCheckedAt: null },
      now,
    ),
    false,
  );
  // A newer release is offered even though 1.1.0 was postponed.
  assert.equal(
    shouldPromptForUpdate(
      { ...manifest, version: "1.2.0" },
      { deferredVersion: "1.1.0", deferredUntil: later.toISOString(), lastCheckedAt: null },
      now,
    ),
    true,
  );
  // The deferral expires.
  assert.equal(
    shouldPromptForUpdate(
      manifest,
      { deferredVersion: "1.1.0", deferredUntil: "2026-12-03T19:00:00.000Z", lastCheckedAt: null },
      now,
    ),
    true,
  );
  // A mandatory update ignores the deferral, and an expired/invalid date does not hide it.
  assert.equal(
    shouldPromptForUpdate(
      { ...manifest, mandatory: true },
      { deferredVersion: "1.1.0", deferredUntil: later.toISOString(), lastCheckedAt: null },
      now,
    ),
    true,
  );
  assert.equal(
    shouldPromptForUpdate(
      manifest,
      { deferredVersion: "1.1.0", deferredUntil: "not-a-date", lastCheckedAt: null },
      now,
    ),
    true,
  );
});

const emptyPrefs = { deferredVersion: null, deferredUntil: null, lastCheckedAt: null };

test("preferences round-trip and tolerate a corrupted file", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "ks-update-prefs-"));
  const file = path.join(directory, "update-prefs.json");
  try {
    assert.deepEqual(await readUpdatePreferences(file), emptyPrefs);
    const preferences = {
      deferredVersion: "1.1.0",
      deferredUntil: "2026-12-10T00:00:00.000Z",
      lastCheckedAt: "2026-12-03T00:00:00.000Z",
    };
    await writeUpdatePreferences(file, preferences);
    assert.deepEqual(await readUpdatePreferences(file), preferences);
    assert.deepEqual(parseUpdatePreferences({ deferredVersion: 5 }), emptyPrefs);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("the update check treats a missing feed as no update", async () => {
  const seen: string[] = [];
  const notFound = (async (input: string | URL | Request) => {
    seen.push(String(input));
    return new Response("{}", { status: 404 });
  }) as unknown as typeof fetch;
  const missing = await fetchLatestRelease({ apiBaseUrl: "https://kazisaba.co.tz/", fetchImpl: notFound });
  assert.equal(missing.manifest, null);
  assert.equal(missing.error, null);
  assert.match(seen[0], /^https:\/\/kazisaba\.co\.tz\/api\/desktop\/release\?platform=win32-x64&channel=stable$/);

  const offline = (async () => {
    throw new Error("getaddrinfo ENOTFOUND");
  }) as unknown as typeof fetch;
  const failed = await fetchLatestRelease({ apiBaseUrl: "https://kazisaba.co.tz", fetchImpl: offline });
  assert.equal(failed.manifest, null);
  assert.match(failed.error ?? "", /could not be reached/i);

  const ok = (async () => Response.json(manifestInput)) as unknown as typeof fetch;
  const found = await fetchLatestRelease({ apiBaseUrl: "https://kazisaba.co.tz", fetchImpl: ok });
  assert.equal(found.manifest?.version, "1.1.0");
});

test("a downloaded installer is only kept when its hash matches", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "ks-update-download-"));
  const bytes = Buffer.from("KAZISABA installer payload");
  const digest = createHash("sha256").update(bytes).digest("hex");
  const destination = path.join(directory, "setup.exe");
  try {
    const response = new Response(bytes, {
      status: 200,
      headers: { "content-length": String(bytes.length) },
    });
    const fetched = (async () => response) as unknown as typeof fetch;
    const progress: number[] = [];
    const result = await downloadInstaller({
      url: "https://kazisaba.co.tz/setup.exe",
      destination,
      expectedSha256: digest,
      expectedBytes: bytes.length,
      fetchImpl: fetched,
      onProgress: (update) => progress.push(update.percent),
    });
    assert.equal(result.bytes, bytes.length);
    assert.equal(result.sha256, digest);
    assert.equal((await readFile(destination)).toString(), bytes.toString());
    assert.equal(progress.at(-1), 100);

    const wrongHash = (async () => new Response(bytes, { status: 200 })) as unknown as typeof fetch;
    await assert.rejects(
      downloadInstaller({
        url: "https://kazisaba.co.tz/setup.exe",
        destination,
        expectedSha256: "b".repeat(64),
        fetchImpl: wrongHash,
      }),
      /integrity check/i,
    );
    await assert.rejects(readFile(`${destination}.part`), /ENOENT/);

    const truncated = (async () => new Response(bytes, { status: 200 })) as unknown as typeof fetch;
    await assert.rejects(
      downloadInstaller({
        url: "https://kazisaba.co.tz/setup.exe",
        destination,
        expectedBytes: bytes.length + 10,
        fetchImpl: truncated,
      }),
      /bytes/i,
    );

    const failing = (async () => new Response("nope", { status: 500 })) as unknown as typeof fetch;
    await assert.rejects(
      downloadInstaller({ url: "https://kazisaba.co.tz/setup.exe", destination, fetchImpl: failing }),
      /download failed/i,
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("the installer file name is stable and the relaunch script is quoted", () => {
  const manifest = parseReleaseManifest(manifestInput) as ReleaseManifest;
  assert.equal(installerFileName(manifest), "KAZISABA-IMS-Desktop-Setup-1.1.0.exe");
  assert.equal(
    installerFileName({ ...manifest, url: "https://example.com/download" }),
    "KAZISABA-IMS-Desktop-Setup-1.1.0.exe",
  );
  assert.equal(
    installerFileName({
      ...manifest,
      url: "https://example.com/KAZISABA-IMS-Desktop-Setup-1.1.0.exe",
    }),
    "KAZISABA-IMS-Desktop-Setup-1.1.0.exe",
  );

  const script = relaunchScript("C:\\Temp\\setup.exe", "C:\\Program Files\\KAZISABA\\KAZISABA IMS.exe");
  assert.match(script, /start "" \/wait "C:\\Temp\\setup\.exe" \/S/);
  assert.match(script, /start "" "C:\\Program Files\\KAZISABA\\KAZISABA IMS\.exe"/);
  assert.match(script, /del "%~f0"/);
});
