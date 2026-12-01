import assert from "node:assert/strict";
import test from "node:test";
import { openInMemoryDatabase } from "../src/db/database.js";
import { LocalStore } from "../src/db/store.js";
import {
  assertNotDuplicateMachine,
  MachineWriteError,
  machineRowFromInput,
  parseMachineInput,
  parseMachineStatusInput,
} from "../src/desktop/machine-write.js";

const base = {
  code: "ks-mch-0042",
  name: "Ball Mill 2",
  category: "MILL",
  status: "OPERATIONAL",
  location: "Plant A",
  commissionedAt: "2025-06-01",
  notes: "  ",
};

test("machine input is normalised the way the register stores it", () => {
  const parsed = parseMachineInput(base);
  assert.equal(parsed.code, "KS-MCH-0042", "codes are stored in capitals");
  assert.equal(parsed.name, "Ball Mill 2");
  assert.equal(parsed.notes, null, "blank notes become null");
  assert.equal(parsed.commissionedAt, "2025-06-01");
});

test("invalid machine input reports the fields the form highlights", () => {
  try {
    parseMachineInput({
      code: "ab",
      name: "X",
      category: "SPACESHIP",
      status: "BROKEN",
      commissionedAt: "01/06/2025",
    });
    assert.fail("expected validation to fail");
  } catch (error) {
    assert.ok(error instanceof MachineWriteError);
    assert.ok(error.fieldErrors.code);
    assert.ok(error.fieldErrors.name);
    assert.ok(error.fieldErrors.category);
    assert.ok(error.fieldErrors.status);
    assert.ok(error.fieldErrors.commissionedAt);
  }
});

test("duplicate codes and names are refused offline", () => {
  const parsed = parseMachineInput(base);
  const rows = [
    { id: "machine-1", code: "KS-MCH-0042", name: "Jaw Crusher" },
    { id: "machine-2", code: "KS-MCH-0043", name: "Ball Mill 2" },
  ];

  try {
    assertNotDuplicateMachine([rows[0]], parsed);
    assert.fail("expected the code to be refused");
  } catch (error) {
    assert.ok(error instanceof MachineWriteError);
    assert.ok(error.fieldErrors.code);
  }

  try {
    assertNotDuplicateMachine([rows[1]], parsed);
    assert.fail("expected the name to be refused");
  } catch (error) {
    assert.ok(error instanceof MachineWriteError);
    assert.ok(error.fieldErrors.name);
  }

  assert.doesNotThrow(() =>
    assertNotDuplicateMachine([{ id: "machine-9", code: "KS-MCH-0099", name: "Rod Mill" }], parsed),
  );
});

test("registering a machine offline queues one create and keeps later status edits", () => {
  const db = openInMemoryDatabase();
  try {
    const store = new LocalStore(db);
    const parsed = parseMachineInput(base);
    const machine = store.create(
      "Machine",
      machineRowFromInput(parsed, { createdById: "user-1" }),
      { userId: "user-1" },
    );

    assert.equal(machine.code, "KS-MCH-0042");
    assert.equal(machine.status, "OPERATIONAL");
    assert.equal(store.list("Machine").length, 1);
    assert.equal(store.pendingCount(), 1);

    const status = parseMachineStatusInput({ id: String(machine.id), status: "UNDER_MAINTENANCE" });
    store.update("Machine", status.id, { status: status.status }, { userId: "user-1" });

    const outbox = store.listOutbox({ statuses: ["PENDING"] });
    assert.equal(outbox.length, 1, "the registration and its status change upload once");
    assert.equal(outbox[0].operation, "CREATE");
    assert.equal((outbox[0].payload as Record<string, unknown>).status, "UNDER_MAINTENANCE");
    assert.equal(store.get("Machine", String(machine.id))?.status, "UNDER_MAINTENANCE");
  } finally {
    db.close();
  }
});

test("an invalid or unknown status is refused before it reaches the store", () => {
  assert.throws(() => parseMachineStatusInput({ id: "machine-1", status: "BROKEN" }), MachineWriteError);
  assert.throws(() => parseMachineStatusInput({ id: "x", status: "RETIRED" }), MachineWriteError);
});
