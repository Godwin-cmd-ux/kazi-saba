import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import type { ConnectivityStatus, DesktopSyncSnapshot } from "../src/desktop/types.js";
import {
  closedModalState,
  closeSyncModal,
  connectivityLabel,
  indicatorTone,
  progressPercent,
  reduceSyncModal,
  syncDescription,
  syncHeadline,
} from "../src/desktop/ui-state.js";
import { navigationDecision, externalUrlAllowed, isSameOrigin } from "../src/desktop/navigation.js";
import {
  IpcValidationError,
  parseCountArgs,
  parseGetArgs,
  parseListArgs,
} from "../src/desktop/ipc-validation.js";
import { buildStatusPayload } from "../src/desktop/status.js";
import { resolveDesktopConfig } from "../src/desktop/config.js";
import type { SyncStatus } from "../src/sync/engine.js";

const WEBSITE = "https://kazisaba.co.tz";

function snapshot(overrides: Partial<DesktopSyncSnapshot> = {}): DesktopSyncSnapshot {
  return {
    phase: "idle",
    online: true,
    pending: 0,
    pendingCreate: 0,
    pendingUpdate: 0,
    pendingDelete: 0,
    conflicts: 0,
    rejected: 0,
    lastSyncedAt: null,
    lastSnapshotAt: null,
    lastError: null,
    ...overrides,
  };
}

function input(connectivity: ConnectivityStatus, overrides: Partial<DesktopSyncSnapshot> = {}) {
  return { connectivity, ...snapshot(overrides) };
}

test("the sync modal opens only when connectivity returns with pending work", () => {
  const offline = reduceSyncModal(closedModalState, input("offline", { pending: 3 }), "online");
  assert.equal(offline.state.visible, false, "going offline must not open the modal");

  const nothingPending = reduceSyncModal(closedModalState, input("online"), "offline");
  assert.equal(nothingPending.state.visible, false);

  const reconnected = reduceSyncModal(closedModalState, input("online", { pending: 3 }), "offline");
  assert.equal(reconnected.state.visible, true);
  assert.equal(reconnected.state.baseline, 3);
  assert.equal(reconnected.state.completed, 0);
  assert.equal(progressPercent(reconnected.state), 0);

  // First status of the session is not a "reconnection".
  const first = reduceSyncModal(closedModalState, input("online", { pending: 2 }), null);
  assert.equal(first.state.visible, false);
});

test("the modal counts all CREATE, UPDATE and DELETE operations", () => {
  const { state } = reduceSyncModal(
    closedModalState,
    input("online", { pending: 4, pendingCreate: 2, pendingUpdate: 1, pendingDelete: 1 }),
    "offline",
  );
  assert.equal(state.baseline, 4);
  assert.equal(state.visible, true);
});

test("the modal tracks progress and ends in a success state", () => {
  let result = reduceSyncModal(
    closedModalState,
    input("online", { pending: 4 }),
    "offline",
  );
  assert.equal(result.state.visible, true);

  result = reduceSyncModal(result.state, input("online", { pending: 2, phase: "uploading" }), result.previousConnectivity);
  assert.equal(result.state.completed, 2);
  assert.equal(progressPercent(result.state), 50);

  result = reduceSyncModal(
    result.state,
    input("online", { pending: 0, phase: "downloading" }),
    result.previousConnectivity,
  );
  assert.equal(result.state.completed, 4);
  assert.equal(result.state.success, false, "still downloading the fresh snapshot");

  result = reduceSyncModal(
    result.state,
    input("online", { pending: 0, phase: "complete" }),
    result.previousConnectivity,
  );
  assert.equal(result.state.success, true);
  assert.equal(progressPercent(result.state), 100);
  assert.equal(syncHeadline(result.state), "Synchronization complete");
  assert.equal(syncDescription(result.state), "All offline changes have been saved to the central database.");
});

test("a lost connection or rejected operations keep the modal informative", () => {
  const opened = reduceSyncModal(closedModalState, input("online", { pending: 2 }), "offline");
  const lost = reduceSyncModal(
    { ...opened.state, completed: 1 },
    input("offline", { pending: 1 }),
    "online",
  );
  assert.equal(lost.state.visible, true);
  assert.match(String(lost.state.error), /Connection lost/);
  assert.equal(lost.state.completed, 1);

  const expired = reduceSyncModal(
    opened.state,
    input("unauthenticated", { pending: 2 }),
    "online",
  );
  assert.match(String(expired.state.error), /session has expired/);

  const rejected = reduceSyncModal(
    { ...opened.state, completed: 2 },
    input("online", { pending: 1, phase: "complete", rejected: 1 }),
    "online",
  );
  assert.equal(rejected.state.failed, 1);
  assert.match(String(rejected.state.error), /not accepted/);
});

test("closing the modal is explicit and does not lose state elsewhere", () => {
  const opened = reduceSyncModal(closedModalState, input("online", { pending: 1 }), "offline");
  const closed = closeSyncModal(opened.state);
  assert.equal(closed.visible, false);
  assert.equal(closed.baseline, 1);
});

test("the connectivity indicator is green online and red otherwise", () => {
  assert.equal(indicatorTone("online"), "online");
  assert.equal(indicatorTone("offline"), "offline");
  assert.equal(indicatorTone("unauthenticated"), "offline");
  assert.equal(indicatorTone("unsupported"), "offline");
  assert.equal(connectivityLabel("online"), "Online");
  assert.equal(connectivityLabel("offline"), "Offline");
  assert.equal(connectivityLabel("unauthenticated"), "Sign in required");
});

test("navigation stays inside the application and external links go to the browser", () => {
  assert.equal(navigationDecision(`${WEBSITE}/finance/sales`, WEBSITE), "allow");
  assert.equal(navigationDecision(`${WEBSITE}/login?next=%2F`, WEBSITE), "allow");
  assert.equal(navigationDecision("https://example.com/help", WEBSITE), "external");
  assert.equal(navigationDecision("http://example.com", WEBSITE), "external");
  assert.equal(navigationDecision("javascript:alert(1)", WEBSITE), "block");
  assert.equal(navigationDecision("file:///C:/Windows/system32/calc.exe", WEBSITE), "block");
  assert.equal(navigationDecision("data:text/html,<h1>x</h1>", WEBSITE), "block");
  assert.equal(isSameOrigin("https://kazisaba.co.tz.evil.com/", WEBSITE), false);
  assert.equal(externalUrlAllowed("mailto:info@kazisaba.co.tz"), false);
  assert.equal(externalUrlAllowed("https://example.com"), true);
});

test("the read-only local database bridge validates every argument", () => {
  const hasResource = (resource: string) => ["Employee", "Machine"].includes(resource);
  assert.deepEqual(parseListArgs({ resource: "Employee" }, hasResource), {
    resource: "Employee",
    limit: 100,
    offset: 0,
    where: undefined,
    search: undefined,
  });
  assert.equal(
    parseListArgs({ resource: "Employee", limit: 500, where: { status: "ACTIVE" }, search: "Amina" }, hasResource).limit,
    500,
  );
  assert.throws(
    () => parseListArgs({ resource: "User" }, hasResource),
    (error) => error instanceof IpcValidationError,
  );
  assert.throws(() => parseListArgs({ resource: "Employee", limit: 20_000 }, hasResource), IpcValidationError);
  assert.equal(parseListArgs({ resource: "Employee", limit: 5000 }, hasResource).limit, 5000);
  assert.throws(
    () => parseListArgs({ resource: "Employee", where: { "fullName; DROP TABLE x": "a" } }, hasResource),
    IpcValidationError,
  );
  assert.throws(
    () => parseListArgs({ resource: "Employee", where: { fullName: { nested: true } } }, hasResource),
    IpcValidationError,
  );
  assert.throws(() => parseGetArgs({ resource: "Employee", id: "bad id" }, hasResource), IpcValidationError);
  assert.deepEqual(parseGetArgs({ resource: "Employee", id: "cmw123abc" }, hasResource), {
    resource: "Employee",
    id: "cmw123abc",
  });
  assert.deepEqual(parseCountArgs({ resource: "Machine", where: { status: "OPERATIONAL" } }, hasResource), {
    resource: "Machine",
    where: { status: "OPERATIONAL" },
    search: undefined,
  });
});

test("the status payload exposes UI state only, never credentials or identity", () => {
  const sync: SyncStatus = {
    phase: "complete",
    online: true,
    pending: 2,
    pendingCreate: 1,
    pendingUpdate: 1,
    pendingDelete: 0,
    conflicts: 0,
    rejected: 0,
    lastSyncedAt: "2026-11-30T10:00:00.000Z",
    lastSnapshotAt: "2026-11-30T09:00:00.000Z",
    lastError: null,
  };
  const payload = buildStatusPayload(
    {
      appVersion: "0.1.0",
      platform: "win32",
      websiteUrl: WEBSITE,
      dataDirectory: "C:\\Users\\HP\\AppData\\Roaming\\KaziSaba IMS Desktop",
      databasePath: "C:\\Users\\HP\\AppData\\Roaming\\KaziSaba IMS Desktop\\kazisaba-desktop.sqlite",
      resources: 74,
      snapshotAt: "2026-11-30T09:00:00.000Z",
      connectivity: "online",
      auth: {
        state: "authenticated",
        fullName: "Amina Hassan",
        roles: ["HR_OFFICER"],
        permissions: ["leave.read"],
        departmentCode: "HR",
        expiresAt: "2026-11-30T18:00:00.000Z",
        error: null,
      },
      sync,
    },
    new Date("2026-11-30T10:05:00.000Z"),
  );
  const serialized = JSON.stringify(payload);
  assert.ok(!/authorization|bearer|password|token|ks_session/i.test(serialized));
  assert.ok(!/\bemail\b/.test(serialized));
  assert.equal(payload.sync.pendingDelete, 0);
  assert.equal(payload.database.resources, 74);
  assert.equal(payload.serverTime, "2026-11-30T10:05:00.000Z");
});

test("desktop configuration honours config.json but environment wins", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "kazisaba-config-"));
  try {
    fs.writeFileSync(
      path.join(directory, "config.json"),
      JSON.stringify({
        websiteUrl: "https://staging.kazisaba.co.tz",
        apiBaseUrl: "https://staging.kazisaba.co.tz",
      }),
      "utf8",
    );
    const fromFile = resolveDesktopConfig(directory, {} as NodeJS.ProcessEnv);
    assert.equal(fromFile.config.websiteUrl, "https://staging.kazisaba.co.tz");
    assert.deepEqual(fromFile.warnings, []);

    const fromEnv = resolveDesktopConfig(directory, {
      KAZISABA_WEBSITE_URL: "https://kazisaba.co.tz",
    } as NodeJS.ProcessEnv);
    assert.equal(fromEnv.config.websiteUrl, "https://kazisaba.co.tz");

    fs.writeFileSync(path.join(directory, "config.json"), "{not json", "utf8");
    const broken = resolveDesktopConfig(directory, {} as NodeJS.ProcessEnv);
    assert.equal(broken.config.websiteUrl, "https://kazisaba.co.tz");
    assert.equal(broken.warnings.length, 1);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
