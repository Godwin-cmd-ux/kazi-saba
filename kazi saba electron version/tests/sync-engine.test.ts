import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { openDatabase } from "../src/db/database.js";
import { LocalStore } from "../src/db/store.js";
import { SyncClient } from "../src/sync/client.js";
import { SyncEngine } from "../src/sync/engine.js";
import { FakeCloud } from "./helpers/fake-cloud.js";

const T1 = "2026-11-01T08:00:00.000Z";
const T2 = "2026-11-02T08:00:00.000Z";

function cloudMachine(index: number, updatedAt = T1) {
  const id = `cloud-machine-${index}`;
  return {
    id,
    seq: index,
    code: `MC-${String(index).padStart(3, "0")}`,
    name: `Machine ${index}`,
    category: "MILL",
    status: "OPERATIONAL",
    createdAt: T1,
    updatedAt,
  };
}

type Harness = {
  cloud: FakeCloud;
  db: ReturnType<typeof openDatabase>;
  store: LocalStore;
  engine: SyncEngine;
  advance: (milliseconds: number) => void;
  close: () => Promise<void>;
};

async function harness(
  options: {
    databasePath?: string;
    startMs?: number;
    resources?: string[];
    snapshotMaxAgeMs?: number;
  } = {},
): Promise<Harness> {
  const clock = { ms: options.startMs ?? Date.now() };
  const now = () => new Date(clock.ms);
  const cloud = new FakeCloud(options.resources ?? ["Machine"]);
  await cloud.start();
  const db = openDatabase(options.databasePath ?? ":memory:", { memory: !options.databasePath });
  const store = new LocalStore(db, now);
  const client = new SyncClient({ apiBaseUrl: cloud.url, requestTimeoutMs: 5_000 });
  const engine = new SyncEngine({
    store,
    client,
    deviceId: store.deviceId(),
    batchSize: 50,
    random: () => 0.5,
    now,
    maxRounds: 10,
    snapshotMaxAgeMs: options.snapshotMaxAgeMs,
  });
  return {
    cloud,
    db,
    store,
    engine,
    advance: (milliseconds: number) => {
      clock.ms += milliseconds;
    },
    close: async () => {
      db.close();
      await cloud.stop();
    },
  };
}

test("four records plus two offline records: only the two are uploaded, snapshot ends with six", async () => {
  const h = await harness();
  try {
    h.cloud.seed("Machine", [1, 2, 3, 4].map((index) => cloudMachine(index)));

    const initial = await h.engine.syncNow({ forceSnapshot: true });
    assert.equal(initial.phase, "complete", initial.error);
    assert.equal(h.store.list("Machine").length, 4);
    assert.equal(initial.snapshotRows, 4);

    // Internet disappears: the store works entirely offline.
    const createdA = h.store.create(
      "Machine",
      { code: "MC-OFF-1", name: "Offline plant 1", category: "ELUTION_PLANT" },
      { userId: "user-1" },
    );
    const createdB = h.store.create(
      "Machine",
      { code: "MC-OFF-2", name: "Offline plant 2", category: "ELUTION_PLANT" },
      { userId: "user-1" },
    );
    assert.equal(h.store.list("Machine").length, 6);
    assert.equal(h.store.pendingCount(), 2);
    assert.equal(h.cloud.rows("Machine").length, 4);

    h.cloud.batches.length = 0;
    const reconnected = await h.engine.syncNow();
    assert.equal(reconnected.phase, "complete", reconnected.error);
    assert.equal(reconnected.uploaded, 2);
    assert.equal(h.cloud.batches.length, 1);
    assert.equal(h.cloud.batches[0].length, 2, "only the two new records may be uploaded");
    assert.deepEqual(
      h.cloud.batches[0].map((operation) => operation.recordId).sort(),
      [createdA.id, createdB.id].sort(),
    );
    assert.equal(h.cloud.rows("Machine").length, 6);
    assert.equal(h.store.pendingCount(), 0);
    assert.equal(h.store.list("Machine").length, 6);

    // A full consistency refresh confirms the new six-record snapshot.
    const fullRows = await h.engine.refreshSnapshot({ full: true });
    assert.equal(fullRows, 6);
    assert.equal(h.store.list("Machine").length, 6);
  } finally {
    await h.close();
  }
});

test("offline update and delete are recorded once and applied on reconnect", async () => {
  const h = await harness();
  try {
    h.cloud.seed("Machine", [cloudMachine(1)]);
    await h.engine.syncNow({ forceSnapshot: true });

    const local = h.store.list("Machine")[0];
    h.store.update("Machine", String(local.id), { name: "Renamed offline" }, { userId: "user-1" });
    assert.equal(h.store.pendingCount(), 1);
    assert.equal(h.store.get("Machine", String(local.id))?.name, "Renamed offline");

    const updateOp = h.store.listOutbox({ statuses: ["PENDING"] })[0];
    assert.equal(updateOp.operation, "UPDATE");
    assert.equal(updateOp.baseVersion, T1);

    await h.engine.syncNow();
    assert.equal(h.store.pendingCount(), 0);
    assert.equal(h.store.get("Machine", String(local.id))?.name, "Renamed offline");
    assert.equal(h.cloud.rows("Machine")[0].name, "Renamed offline");

    h.store.remove("Machine", String(local.id), { userId: "user-1" });
    assert.equal(h.store.get("Machine", String(local.id)), null);
    assert.equal(h.store.list("Machine").length, 0);
    assert.equal(h.cloud.rows("Machine").length, 1, "nothing is deleted in the cloud until clearance");

    const report = await h.engine.syncNow();
    assert.equal(report.phase, "complete", report.error);
    assert.equal(h.cloud.rows("Machine").length, 0);
    assert.equal(h.store.list("Machine").length, 0);
    assert.equal(h.store.pendingCount(), 0);
  } finally {
    await h.close();
  }
});

test("pending operations survive application restart and resume", async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "kazisaba-sync-"));
  const databasePath = path.join(directory, "snapshot.sqlite");
  let first: Harness | null = null;
  try {
    first = await harness({ databasePath });
    first.cloud.seed("Machine", [cloudMachine(1)]);
    await first.engine.syncNow({ forceSnapshot: true });
    const offline = first.store.create(
      "Machine",
      { code: "MC-RESTART", name: "Created before closing", category: "CRUSHER" },
      { userId: "user-1" },
    );
    assert.equal(first.store.pendingCount(), 1);
    const cloudUrl = first.cloud.url;
    first.db.close();
    await first.cloud.stop();
    first = null;

    // Same cloud data, new process-style store/engine.
    const cloud = new FakeCloud(["Machine"]);
    await cloud.start();
    // The URL is different; point the new client at the new server.
    cloud.seed("Machine", [cloudMachine(1)]);
    void cloudUrl;

    const db = openDatabase(databasePath);
    const store = new LocalStore(db);
    const engine = new SyncEngine({
      store,
      client: new SyncClient({ apiBaseUrl: cloud.url }),
      deviceId: store.deviceId(),
      random: () => 0.5,
    });

    assert.equal(store.list("Machine").length, 2, "snapshot plus pending record");
    assert.equal(store.pendingCount(), 1);
    assert.equal(store.listOutbox({ statuses: ["PENDING"] })[0].recordId, offline.id);

    const report = await engine.syncNow();
    assert.equal(report.phase, "complete", report.error);
    assert.equal(store.pendingCount(), 0);
    assert.equal(cloud.rows("Machine").length, 2);
    db.close();
    await cloud.stop();
  } finally {
    if (first) await first.close();
    try {
      fs.rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {
      // Windows may still hold a handle on the temp directory; it is safe to leave it.
    }
  }
});

test("partial failure keeps the failed operation and never duplicates acknowledged rows", async () => {
  const h = await harness({ startMs: Date.parse("2026-11-10T00:00:00.000Z") });
  try {
    const operations = ["A", "B", "C"].map((suffix) =>
      h.store.create(
        "Machine",
        { code: `MC-${suffix}`, name: `Machine ${suffix}`, category: "MILL" },
        { userId: "user-1" },
      ),
    );
    const outbox = h.store.listOutbox({ statuses: ["PENDING"] });
    assert.equal(outbox.length, 3);
    h.cloud.retryOperationIds.add(outbox[1].id);

    const first = await h.engine.syncNow();
    assert.equal(first.uploaded, 2);
    assert.equal(first.failed, 1);
    assert.equal(h.store.pendingCount(), 1);
    assert.equal(h.cloud.rows("Machine").length, 2);

    h.cloud.retryOperationIds.clear();
    h.advance(10 * 60 * 1000);
    const second = await h.engine.syncNow();
    assert.equal(second.phase, "complete", second.error);
    assert.equal(h.store.pendingCount(), 0);
    assert.equal(h.cloud.rows("Machine").length, 3);
    assert.equal(h.cloud.rows("Machine").filter((row) => row.name === "Machine B").length, 1);
    assert.equal(operations.length, 3);
  } finally {
    await h.close();
  }
});

test("conflicting cloud edits are detected, preserved and reported", async () => {
  const h = await harness();
  try {
    h.cloud.seed("Machine", [cloudMachine(1)]);
    await h.engine.syncNow({ forceSnapshot: true });

    const local = h.store.list("Machine")[0];
    h.store.update("Machine", String(local.id), { name: "Desktop edit" }, { userId: "user-1" });

    // Another computer changes the same cloud record while this one is offline.
    const table = h.cloud.data.get("Machine")!;
    const current = table.get(String(local.id))!;
    table.set(String(local.id), { ...current, name: "Website edit", updatedAt: T2 });

    const report = await h.engine.syncNow();
    assert.equal(report.conflicts, 1);
    assert.equal(h.store.pendingCount(), 1);
    assert.equal(h.store.listOutbox({ statuses: ["PENDING", "CONFLICT"] })[0].status, "CONFLICT");
    assert.equal(h.store.get("Machine", String(local.id))?.name, "Desktop edit", "local edit is preserved");
    const conflicts = h.store.listConflicts();
    assert.equal(conflicts.length, 1);
    assert.equal(JSON.parse(String(conflicts[0].server_record)).name, "Website edit");
  } finally {
    await h.close();
  }
});

test("a lost acknowledgement is idempotent: retry does not duplicate the cloud record", async () => {
  const h = await harness();
  try {
    const record = h.store.create(
      "Machine",
      { code: "MC-IDEMPOTENT", name: "Retry me", category: "CRUSHER" },
      { userId: "user-1" },
    );
    h.cloud.dropNextResponseAfterApply = true;
    const first = await h.engine.syncNow();
    assert.ok(first.error, "the dropped response must surface as an error");
    assert.equal(h.cloud.rows("Machine").length, 1, "the backend actually applied the create");
    assert.equal(h.store.pendingCount(), 1, "the operation stays pending until acknowledged");

    h.advance(60_000);
    const second = await h.engine.syncNow();
    assert.equal(second.phase, "complete", second.error);
    assert.equal(h.store.pendingCount(), 0);
    assert.equal(h.cloud.rows("Machine").length, 1);
    assert.equal(h.cloud.rows("Machine")[0].id, record.id);
  } finally {
    await h.close();
  }
});

test("rejected operations are preserved for review instead of retrying forever", async () => {
  const h = await harness();
  try {
    const record = h.store.create(
      "Machine",
      { code: "MC-REJECT", name: "Rejected", category: "MILL" },
      { userId: "user-1" },
    );
    const operation = h.store.listOutbox({ statuses: ["PENDING"] })[0];
    h.cloud.rejectOperationIds.add(operation.id);

    const report = await h.engine.syncNow();
    assert.equal(report.rejected, 1);
    assert.equal(h.store.pendingCount(), 1);
    assert.equal(h.store.listOutbox({ statuses: ["REJECTED"] })[0].recordId, record.id);
    assert.equal(h.store.listOutbox({ statuses: ["PENDING"] }).length, 0);
  } finally {
    await h.close();
  }
});

test("authentication failures are surfaced without discarding pending work", async () => {
  const cloud = new FakeCloud(["Machine"]);
  await cloud.start();
  const db = openDatabase(":memory:", { memory: true });
  try {
    const store = new LocalStore(db);
    store.create("Machine", { code: "MC-AUTH", name: "Auth", category: "MILL" }, { userId: "user-1" });
    const client = new SyncClient({
      apiBaseUrl: cloud.url,
      auth: () => ({ Authorization: "Bearer expired" }),
      fetchImpl: (async (input: RequestInfo | URL, init?: RequestInit) => {
        const headers = init?.headers as Record<string, string> | undefined;
        if (headers?.Authorization) {
          return new Response(JSON.stringify({ error: "unauthenticated" }), {
            status: 401,
            headers: { "Content-Type": "application/json" },
          });
        }
        return fetch(input, init);
      }) as typeof fetch,
    });
    const engine = new SyncEngine({ store, client, deviceId: store.deviceId(), random: () => 0.5 });
    const report = await engine.syncNow();
    assert.equal(report.phase, "unauthenticated");
    assert.equal(store.pendingCount(), 1);
  } finally {
    db.close();
    await cloud.stop();
  }
});

test("a conflict never blocks the snapshot download", async () => {
  const h = await harness();
  try {
    h.cloud.seed("Machine", [cloudMachine(1)]);
    await h.engine.syncNow({ forceSnapshot: true });

    const local = h.store.list("Machine")[0];
    h.store.update("Machine", String(local.id), { name: "Desktop edit" }, { userId: "user-1" });
    const table = h.cloud.data.get("Machine")!;
    table.set(String(local.id), {
      ...table.get(String(local.id))!,
      name: "Website edit",
      updatedAt: T2,
    });
    h.cloud.seed("Machine", [
      { ...cloudMachine(2), updatedAt: new Date(Date.now() + 300_000).toISOString() },
    ]);
    // A second, uncontested change uploads successfully in the same round.
    h.store.create("Machine", { code: "MC-NEW", name: "New plant", category: "MILL" }, { userId: "user-1" });

    const report = await h.engine.syncNow();
    assert.equal(report.conflicts, 1);
    assert.equal(report.uploaded, 1);
    assert.equal(h.store.retryablePendingCount(), 0, "a conflict needs a human, not a retry");
    assert.ok(report.snapshotRows !== null && report.snapshotRows >= 1, "the snapshot is still refreshed");
    assert.ok(h.store.get("Machine", "cloud-machine-2"), "new cloud rows arrive with a conflict open");
  } finally {
    await h.close();
  }
});

test("a snapshot is refreshed once it is stale, even without local writes", async () => {
  const h = await harness({ snapshotMaxAgeMs: 60_000 });
  try {
    h.cloud.seed("Machine", [cloudMachine(1)]);
    const first = await h.engine.syncNow({ forceSnapshot: true });
    assert.equal(first.snapshotRows, 1);

    const fresh = await h.engine.syncNow();
    assert.equal(fresh.snapshotRows, null, "a fresh snapshot is not downloaded again");

    h.advance(61_000);
    h.cloud.seed("Machine", [
      { ...cloudMachine(2), updatedAt: new Date(Date.now() + 300_000).toISOString() },
    ]);
    const stale = await h.engine.syncNow();
    assert.ok(
      stale.snapshotRows !== null && stale.snapshotRows >= 1,
      "a read-only session still refreshes its stale data",
    );
    assert.ok(h.store.get("Machine", "cloud-machine-2"));
  } finally {
    await h.close();
  }
});

test("a conflicted change can be retried on top of the cloud version", async () => {
  const h = await harness();
  try {
    h.cloud.seed("Machine", [cloudMachine(1)]);
    await h.engine.syncNow({ forceSnapshot: true });
    const local = h.store.list("Machine")[0];
    h.store.update("Machine", String(local.id), { name: "Desktop edit" }, { userId: "user-1" });
    const table = h.cloud.data.get("Machine")!;
    table.set(String(local.id), { ...table.get(String(local.id))!, name: "Website edit", updatedAt: T2 });
    await h.engine.syncNow();

    const conflict = h.store.listConflicts()[0];
    assert.ok(conflict, "the conflict is recorded for review");
    assert.equal(h.store.listIssues().length, 1);

    assert.equal(
      h.store.resolveIssue({ id: String(conflict.id), kind: "conflict", action: "retry" }),
      true,
    );
    assert.equal(h.store.listIssues().length, 0);
    const report = await h.engine.syncNow();
    assert.equal(report.uploaded, 1, "the decision requeues the change");
    assert.equal(h.cloud.rows("Machine")[0].name, "Desktop edit");
    assert.equal(h.store.pendingCount(), 0);
  } finally {
    await h.close();
  }
});

test("discarding a conflicted change adopts the cloud record", async () => {
  const h = await harness();
  try {
    h.cloud.seed("Machine", [cloudMachine(1)]);
    await h.engine.syncNow({ forceSnapshot: true });
    const local = h.store.list("Machine")[0];
    h.store.update("Machine", String(local.id), { name: "Desktop edit" }, { userId: "user-1" });
    const table = h.cloud.data.get("Machine")!;
    table.set(String(local.id), { ...table.get(String(local.id))!, name: "Website edit", updatedAt: T2 });
    await h.engine.syncNow();

    const conflict = h.store.listConflicts()[0];
    h.store.resolveIssue({ id: String(conflict.id), kind: "conflict", action: "discard" });
    assert.equal(h.store.get("Machine", String(local.id))?.name, "Website edit");
    assert.equal(h.store.pendingCount(), 0);
    assert.equal(h.store.listIssues().length, 0);
  } finally {
    await h.close();
  }
});

test("rejected operations are listed and can be retried or dropped", async () => {
  const h = await harness();
  try {
    h.store.create("Machine", { code: "MC-1", name: "Rejected", category: "MILL" }, { userId: "user-1" });
    const operation = h.store.listOutbox({ statuses: ["PENDING"] })[0];
    h.cloud.rejectOperationIds.add(operation.id);
    await h.engine.syncNow();

    const issues = h.store.listIssues();
    assert.equal(issues.length, 1);
    assert.equal(issues[0].kind, "rejected");

    h.cloud.rejectOperationIds.clear();
    h.store.resolveIssue({ id: issues[0].id, kind: "rejected", action: "retry" });
    const report = await h.engine.syncNow();
    assert.equal(report.uploaded, 1);
    assert.equal(h.store.pendingCount(), 0);
    assert.equal(h.store.listIssues().length, 0);
  } finally {
    await h.close();
  }
});

test("a rejected change can be corrected and sent again from the review list", async () => {
  const h = await harness();
  try {
    h.store.create(
      "Machine",
      { code: "MC-2", name: "Wrong name", category: "MILL" },
      { userId: "user-1" },
    );
    const operation = h.store.listOutbox({ statuses: ["PENDING"] })[0];
    h.cloud.rejectOperationIds.add(operation.id);
    await h.engine.syncNow();

    const issue = h.store.listIssues()[0];
    assert.ok(issue, "the rejected change is listed for review");
    assert.equal(issue.operation, "CREATE");
    assert.equal(issue.payload?.name, "Wrong name", "the review list shows what was queued");
    assert.equal(issue.message, "Simulated business rule rejection");

    h.cloud.rejectOperationIds.clear();
    assert.equal(
      h.store.reviseRejectedIssue({
        id: issue.id,
        payload: { ...issue.payload, name: "Corrected name" },
      }),
      true,
    );
    assert.equal(
      h.store.reviseRejectedIssue({ id: "missing-operation", payload: { name: "x" } }),
      false,
      "only an existing rejected operation can be revised",
    );

    const report = await h.engine.syncNow();
    assert.equal(report.uploaded, 1);
    assert.equal(h.cloud.rows("Machine")[0].name, "Corrected name");
    assert.equal(h.store.pendingCount(), 0);
    assert.equal(h.store.listIssues().length, 0);
  } finally {
    await h.close();
  }
});

test("list honours includeHidden for locally removed rows", async () => {
  const h = await harness();
  try {
    h.cloud.seed("Machine", [cloudMachine(1)]);
    await h.engine.syncNow({ forceSnapshot: true });
    const local = h.store.list("Machine")[0];
    h.store.remove("Machine", String(local.id), { userId: "user-1" });

    assert.equal(h.store.list("Machine").length, 0);
    assert.equal(h.store.list("Machine", { includeHidden: true }).length, 1);
    assert.equal(h.store.count("Machine", { includeHidden: true }), 1);
  } finally {
    await h.close();
  }
});
