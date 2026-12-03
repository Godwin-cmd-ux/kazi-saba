import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { openDatabase, openInMemoryDatabase } from "../src/db/database.js";
import { LocalStore } from "../src/db/store.js";

function snapshot(resources: Record<string, Record<string, unknown>[]>) {
  return {
    serverTime: new Date("2026-12-03T08:00:00.000Z").toISOString(),
    mode: "full" as const,
    resources,
    allowedResources: Object.keys(resources),
  };
}

const department = {
  id: "dept-mgmt",
  code: "MGMT",
  name: "Management and HR",
  nameSw: "Utawala na Rasilimali Watu",
};

const employee = {
  id: "emp-1",
  fullName: "Asha Mwakyusa",
  phone: "0755000001",
  departmentId: "dept-mgmt",
  hiredAt: "2026-01-05T00:00:00.000Z",
  status: "ACTIVE",
};

test("one resource the local store cannot hold does not discard the whole snapshot", () => {
  const db = openInMemoryDatabase();
  const store = new LocalStore(db);

  const applied = store.applySnapshot(
    snapshot({
      Department: [department],
      Employee: [employee],
      // Missing the required `email` column, so SQLite rejects this row.
      User: [{ id: "user-1", fullName: "No Email" }],
    }),
  );

  assert.deepEqual(
    applied.failedResources.map((entry) => entry.resource),
    ["User"],
  );
  assert.equal(store.count("Employee"), 1);
  assert.equal(store.count("Department"), 1);
  assert.equal(store.get("Employee", "emp-1")?.fullName, "Asha Mwakyusa");

  const logged = db
    .prepare(`SELECT message, detail FROM "_ks_sync_log" WHERE message LIKE 'snapshot resource skipped%'`)
    .all() as Array<{ message: string; detail: string }>;
  assert.equal(logged.length, 1, "the skipped resource must be diagnosable");
  assert.match(logged[0].detail, /User/);
  db.close();
});

test("withheld columns (password hash, document storage key) accept an absent value", () => {
  const db = openInMemoryDatabase();
  const store = new LocalStore(db);

  const applied = store.applySnapshot(
    snapshot({
      User: [
        {
          id: "user-2",
          email: "hr@kazisaba.co.tz",
          fullName: "HR Officer",
          status: "ACTIVE",
        },
      ],
      HrDocument: [
        {
          id: "doc-1",
          fileName: "contract.pdf",
          mimeType: "application/pdf",
          size: 1024,
          employeeId: "emp-1",
        },
      ],
    }),
  );

  assert.deepEqual(applied.failedResources, []);
  assert.equal(store.count("User"), 1);
  assert.equal(store.count("HrDocument"), 1);
  assert.equal(store.get("User", "user-2")?.passwordHash, null);
  db.close();
});

test("an earlier database whose withheld columns were NOT NULL is repaired on open", () => {
  const file = path.join(os.tmpdir(), `ks-withheld-${process.pid}-${Date.now()}.sqlite`);
  try {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const schemaSql = fs.readFileSync(path.join(here, "..", "src", "db", "generated", "schema.sql"), "utf8");
    const userDdl = /CREATE TABLE IF NOT EXISTS "User" \([\s\S]*?\n\);/.exec(schemaSql)?.[0];
    assert.ok(userDdl, "the generated User table must exist");

    const first = openDatabase(file);
    first.exec(`DROP TABLE "User"`);
    // The old shape: every column as generated, but passwordHash required.
    first.exec(userDdl.replace('"passwordHash" TEXT,', '"passwordHash" TEXT NOT NULL,'));
    first.exec(`INSERT INTO "User" ("id","email","passwordHash","fullName","status") VALUES ('local-1','old@kazisaba.co.tz','hash','Old Account','ACTIVE')`);
    first.close();

    const reopened = openDatabase(file);
    const column = (reopened.prepare(`PRAGMA table_info("User")`).all() as Array<{ name: string; notnull: number }>).find(
      (entry) => entry.name === "passwordHash",
    );
    assert.equal(column?.notnull, 0, "passwordHash must become nullable");
    assert.equal(
      (reopened.prepare(`SELECT COUNT(*) AS n FROM "User"`).get() as { n: number }).n,
      1,
      "existing rows must survive the rebuild",
    );

    const store = new LocalStore(reopened);
    const applied = store.applySnapshot(
      snapshot({
        User: [{ id: "user-3", email: "hr@kazisaba.co.tz", fullName: "Cloud Account", status: "ACTIVE" }],
      }),
    );
    assert.deepEqual(applied.failedResources, []);
    // The cloud row is readable through the store; the pre-existing raw row is
    // still in the table but has no record state, exactly as before.
    assert.equal(store.count("User"), 1);
    assert.equal(
      (reopened.prepare(`SELECT COUNT(*) AS n FROM "User"`).get() as { n: number }).n,
      2,
    );
    reopened.close();
  } finally {
    for (const suffix of ["", "-wal", "-shm"]) {
      try {
        fs.unlinkSync(file + suffix);
      } catch {
        // already gone
      }
    }
  }
});
