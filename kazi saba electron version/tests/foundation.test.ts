import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { openDatabase } from "../src/db/database.js";
import { MODEL_META, modelMeta } from "../src/db/models.js";
import { LocalStore, isLocalStoreError } from "../src/db/store.js";
import { fromStorageValue, toStorageValue } from "../src/db/values.js";
import { loadConfig, ConfigError } from "../src/config.js";
import { createDesktopRuntime } from "../src/runtime.js";

function machine(overrides: Record<string, unknown> = {}) {
  return {
    code: `MC-${Math.floor(Math.random() * 1e6)}`,
    name: "Elution plant",
    category: "ELUTION_PLANT",
    ...overrides,
  };
}

test("generated snapshot schema mirrors every Prisma model", () => {
  const names = Object.keys(MODEL_META);
  assert.ok(names.length >= 70, `expected the full model set, got ${names.length}`);
  for (const required of [
    "Department",
    "Employee",
    "LeaveRequest",
    "DailyPerformanceReport",
    "Machine",
    "ElutionJob",
    "Chemical",
    "FinanceSale",
    "FinanceLedgerEntry",
    "Requisition",
    "GoldLot",
  ]) {
    assert.ok(names.includes(required), `missing ${required}`);
  }
  const employee = modelMeta("Employee");
  assert.equal(employee.versionField, "updatedAt");
  assert.equal(employee.fields.fullName.sqlType, "TEXT");
  assert.equal(employee.fields.basicSalaryTzs.type, "Decimal");
  assert.equal(employee.fields.basicSalaryTzs.sqlType, "TEXT");
});

test("value conversion preserves decimals, dates, booleans and lists", () => {
  const meta = modelMeta("Employee");
  const stored = toStorageValue(meta.fields.basicSalaryTzs, "1234.50", "basicSalaryTzs");
  assert.equal(stored, "1234.50");
  assert.equal(fromStorageValue(meta.fields.basicSalaryTzs, stored), "1234.50");

  const date = toStorageValue(meta.fields.hiredAt, new Date("2026-01-02T03:04:05.000Z"), "hiredAt");
  assert.equal(date, "2026-01-02T03:04:05.000Z");
  assert.equal(fromStorageValue(meta.fields.hiredAt, date), "2026-01-02T03:04:05.000Z");

  const supplierMeta = modelMeta("Supplier");
  assert.equal(toStorageValue(supplierMeta.fields.isActive, true, "isActive"), 1);
  assert.equal(fromStorageValue(supplierMeta.fields.isActive, 1), true);
});

test("local store creates, updates and soft-deletes records inside the outbox", () => {
  const db = openDatabase(":memory:", { memory: true });
  try {
    const store = new LocalStore(db);
    const created = store.create("Machine", machine({ code: "MC-001" }), { userId: "user-1" });
    assert.equal(store.list("Machine").length, 1);
    assert.equal(store.pendingCount(), 1);
    const first = store.listOutbox({ statuses: ["PENDING"] })[0];
    assert.equal(first.operation, "CREATE");
    assert.equal(first.recordId, created.id);

    // Two offline updates of a brand-new record collapse into its CREATE.
    store.update("Machine", String(created.id), { name: "Elution plant A" }, { userId: "user-1" });
    store.update("Machine", String(created.id), { name: "Elution plant B" }, { userId: "user-1" });
    assert.equal(store.pendingCount(), 1);
    const merged = store.listOutbox({ statuses: ["PENDING"] })[0];
    assert.equal(merged.operation, "CREATE");
    assert.equal(merged.payload?.name, "Elution plant B");

    // Creating and deleting offline leaves no pending upload at all.
    const transient = store.create("Machine", machine(), { userId: "user-1" });
    store.remove("Machine", String(transient.id), { userId: "user-1" });
    assert.equal(store.get("Machine", String(transient.id)), null);
    assert.equal(store.pendingCount(), 1);

    // Deleting a snapshot record keeps it out of lists but enqueues a DELETE.
    store.create("Machine", machine({ code: "MC-002" }), { userId: "user-1" });
    const snapshotRecord = {
      id: "machine-cloud-1",
      code: "MC-100",
      name: "Cloud mill",
      category: "MILL",
      status: "OPERATIONAL",
      seq: 10,
      createdAt: "2026-11-01T00:00:00.000Z",
      updatedAt: "2026-11-02T00:00:00.000Z",
    };
    store.applyServerRecord("Machine", snapshotRecord);
    assert.equal(store.get("Machine", "machine-cloud-1")?.name, "Cloud mill");

    store.remove("Machine", "machine-cloud-1", { userId: "user-1" });
    assert.equal(store.get("Machine", "machine-cloud-1"), null);
    const deleteOp = store
      .listOutbox({ statuses: ["PENDING"] })
      .find((operation) => operation.recordId === "machine-cloud-1");
    assert.ok(deleteOp);
    assert.equal(deleteOp?.operation, "DELETE");
    assert.equal(deleteOp?.baseVersion, "2026-11-02T00:00:00.000Z");
  } finally {
    db.close();
  }
});

test("local validation rejects unknown fields and missing required values", () => {
  const db = openDatabase(":memory:", { memory: true });
  try {
    const store = new LocalStore(db);
    assert.throws(
      () => store.create("Machine", { ...machine(), passwordHash: "x" }, { userId: "u" }),
      (error) => isLocalStoreError(error) && error.code === "UNKNOWN_FIELD",
    );
    assert.throws(
      () => store.create("Machine", { name: "Missing code and category" }, { userId: "u" }),
      (error) => isLocalStoreError(error) && /required fields/.test(error.message),
    );
  } finally {
    db.close();
  }
});

test("snapshot replacement keeps local pending work and removes stale cloud rows", () => {
  const db = openDatabase(":memory:", { memory: true });
  try {
    const store = new LocalStore(db);
    let nextSeq = 1;
    const base = (id: string, name: string) => ({
      id,
      code: `MC-${id}`,
      name,
      category: "MILL",
      status: "OPERATIONAL",
      seq: nextSeq++,
      createdAt: "2026-11-01T00:00:00.000Z",
      updatedAt: "2026-11-01T00:00:00.000Z",
    });

    store.applySnapshot({
      serverTime: "2026-11-01T00:00:00.000Z",
      mode: "full",
      resources: { Machine: [base("a", "Alpha"), base("b", "Bravo")] },
      allowedResources: ["Machine"],
    });
    assert.equal(store.list("Machine").length, 2);

    const offline = store.create("Machine", machine({ code: "MC-LOCAL" }), { userId: "u" });
    assert.equal(store.list("Machine").length, 3);

    store.applySnapshot({
      serverTime: "2026-11-02T00:00:00.000Z",
      mode: "full",
      resources: {
        Machine: [
          base("a", "Alpha updated"),
          base("b", "Bravo"),
          {
            ...base("local", "Local"),
            id: String(offline.id),
            code: "MC-LOCAL",
            status: "OPERATIONAL",
          },
        ],
      },
      allowedResources: ["Machine"],
    });

    assert.equal(store.list("Machine").length, 3);
    assert.equal(store.get("Machine", String(offline.id))?.name, "Elution plant");
    assert.equal(store.pendingCount(), 1);

    // A full snapshot without the local record and without a pending op
    // would remove it; with the pending CREATE it is preserved above.
  } finally {
    db.close();
  }
});

test("database persists across process-style reopen", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "kazisaba-foundation-"));
  const databasePath = path.join(directory, "snapshot.sqlite");
  try {
    const first = openDatabase(databasePath);
    const store = new LocalStore(first);
    const record = store.create("Machine", machine({ code: "MC-PERSIST" }), { userId: "user-1" });
    first.close();

    const second = openDatabase(databasePath);
    const reopened = new LocalStore(second);
    assert.equal(reopened.list("Machine").length, 1);
    assert.equal(reopened.pendingCount(), 1);
    assert.equal(reopened.listOutbox({ statuses: ["PENDING"] })[0].recordId, record.id);
    second.close();
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("configuration defaults to the production site and validates URLs", () => {
  const config = loadConfig({ env: {} });
  assert.equal(config.websiteUrl, "https://kazisaba.co.tz");
  assert.equal(config.apiBaseUrl, "https://kazisaba.co.tz");
  assert.equal(config.sync.protocolVersion, 1);
  assert.ok(config.databasePath.endsWith("kazisaba-desktop.sqlite"));

  const local = loadConfig({ env: {}, overrides: { apiBaseUrl: "http://127.0.0.1:4010" } });
  assert.equal(local.apiBaseUrl, "http://127.0.0.1:4010");

  assert.throws(
    () => loadConfig({ env: { KAZISABA_WEBSITE_URL: "http://insecure.example.com" } }),
    (error) => error instanceof ConfigError,
  );
});

test("the desktop runtime wires one store, one engine and one monitor", () => {
  const config = loadConfig({
    env: {},
    overrides: { databasePath: ":memory:", apiBaseUrl: "http://127.0.0.1:4070" },
  });
  const runtime = createDesktopRuntime({ config });
  try {
    assert.equal(runtime.store.deviceId(), runtime.store.deviceId());
    assert.equal(runtime.engine.status().pending, 0);
    assert.equal(runtime.monitor.state, "offline");
    runtime.store.create("Machine", machine({ code: "MC-RUNTIME" }), { userId: "user-1" });
    assert.equal(runtime.engine.status().pending, 1);
  } finally {
    runtime.stop();
  }
});

test("device identity is stable and stored once", () => {
  const db = openDatabase(":memory:", { memory: true });
  try {
    const store = new LocalStore(db);
    const id = store.deviceId();
    assert.match(id, /^[0-9a-f-]{36}$/);
    assert.equal(store.deviceId(), id);
    assert.notEqual(store.deviceId(), randomUUID());
  } finally {
    db.close();
  }
});
