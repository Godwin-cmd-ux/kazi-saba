import assert from "node:assert/strict";
import test from "node:test";
import { openInMemoryDatabase } from "../src/db/database.js";
import { LocalStore } from "../src/db/store.js";
import {
  MaintenanceWriteError,
  parseWorkOrderActionInput,
  parseWorkOrderInput,
  workOrderCompletionPatch,
  workOrderRowFromInput,
} from "../src/desktop/maintenance-write.js";
import {
  ElutionWriteError,
  elutionJobDate,
  elutionRowFromInput,
  elutionTotalHours,
  parseElutionInput,
  parseElutionVerifyInput,
} from "../src/desktop/elution-write.js";

const workOrder = {
  machineId: "machine-1234",
  title: "Replace mill liner",
  description: "Liner is worn through on the discharge end.",
  priority: "HIGH",
};

const elution = {
  startedAt: "2026-12-01T20:00",
  endedAt: "2026-12-01T23:30",
  machineId: "machine-1234",
  responsibleEmployeeId: "employee-5678",
  customerName: "North Mara",
  customerContact: "+255 712 000 000",
  estimatedProduct: 12.5,
  notes: "",
};

test("a maintenance request keeps the website's validation", () => {
  const parsed = parseWorkOrderInput({ ...workOrder, title: "  Replace mill liner ", priority: "" });
  assert.equal(parsed.title, "Replace mill liner");
  assert.equal(parsed.priority, "MEDIUM", "the default priority is MEDIUM");

  try {
    parseWorkOrderInput({ ...workOrder, machineId: "", title: "x", description: "no", priority: "URGENT" });
    assert.fail("expected validation to fail");
  } catch (error) {
    assert.ok(error instanceof MaintenanceWriteError);
    assert.ok(error.fieldErrors.machineId);
    assert.ok(error.fieldErrors.title);
    assert.ok(error.fieldErrors.description);
    assert.ok(error.fieldErrors.priority);
  }
});

test("completing a work order needs a resolution and a payee when a cost is entered", () => {
  try {
    parseWorkOrderActionInput({ id: "workorder-1234", action: "complete", resolution: "", costTzs: 500 });
    assert.fail("expected validation to fail");
  } catch (error) {
    assert.ok(error instanceof MaintenanceWriteError);
    assert.ok(error.fieldErrors.resolution);
    assert.ok(error.fieldErrors.payee);
  }

  const parsed = parseWorkOrderActionInput({
    id: "workorder-1234",
    action: "complete",
    resolution: "Fitted a new liner",
    costTzs: "1200000",
    payee: "Kilimanjaro Engineering",
  });
  assert.equal(parsed.costTzs, 1_200_000);
  assert.equal(parsed.payee, "Kilimanjaro Engineering");
  assert.throws(() => parseWorkOrderActionInput({ id: "w", action: "approve" }), MaintenanceWriteError);
});

test("completing a work order carries the payee with the outbox operation", () => {
  const parsed = parseWorkOrderActionInput({
    id: "workorder-1234",
    action: "complete",
    resolution: "Replaced the discharge-end liner.",
    costTzs: "1200000",
    payee: "Kilimanjaro Engineering",
  });
  const completion = workOrderCompletionPatch(parsed);
  assert.equal(completion.row.status, "COMPLETED");
  assert.equal(completion.row.resolution, "Replaced the discharge-end liner.");
  assert.equal(completion.row.costTzs, "1200000");
  assert.equal(completion.serverPayload?.payee, "Kilimanjaro Engineering");

  const free = parseWorkOrderActionInput({
    id: "workorder-1234",
    action: "complete",
    resolution: "Tightened the drive belt.",
  });
  assert.equal(workOrderCompletionPatch(free).serverPayload, undefined);
});

test("an offline request uploads as one CREATE carrying the later transitions", () => {
  const db = openInMemoryDatabase();
  try {
    const store = new LocalStore(db);
    const machine = store.create(
      "Machine",
      { code: "KS-MCH-0001", name: "Elution plant 1", category: "ELUTION_PLANT", status: "OPERATIONAL" },
      { userId: "user-1" },
    );

    const parsed = parseWorkOrderInput({ ...workOrder, machineId: String(machine.id) });
    const order = store.create(
      "MaintenanceWorkOrder",
      workOrderRowFromInput(parsed, { requestedById: "user-1" }),
      { userId: "user-1" },
    );
    assert.equal(order.status, "REQUESTED");
    assert.equal(store.pendingCount(), 2);

    store.update(
      "MaintenanceWorkOrder",
      String(order.id),
      { status: "APPROVED", approvedById: "user-2", approvedAt: "2026-12-01T09:00:00.000Z" },
      { userId: "user-2" },
    );
    store.update("Machine", String(machine.id), { status: "UNDER_MAINTENANCE" }, { userId: "user-2" });

    const orderOps = store
      .listOutbox({ statuses: ["PENDING"] })
      .filter((operation) => operation.resource === "MaintenanceWorkOrder");
    assert.equal(orderOps.length, 1, "the request and its approval upload once");
    assert.equal(orderOps[0].operation, "CREATE");
    assert.equal((orderOps[0].payload as Record<string, unknown>).status, "APPROVED");
    assert.equal(store.get("Machine", String(machine.id))?.status, "UNDER_MAINTENANCE");
  } finally {
    db.close();
  }
});

test("elution date and hours are derived the same way as the website", () => {
  const start = new Date("2026-12-01T20:00");
  const end = new Date("2026-12-01T23:30");
  assert.equal(elutionTotalHours(start, end), "3.5");
  assert.equal(elutionJobDate(start), new Date("2026-12-01T00:00:00.000Z").toISOString());
});

test("an elution record is validated and stored as an estimate", () => {
  const parsed = parseElutionInput(elution);
  assert.equal(parsed.customerName, "North Mara");
  assert.equal(parsed.notes, null);

  const row = elutionRowFromInput(parsed, { createdById: "user-1" });
  assert.equal(row.status, "ESTIMATED");
  assert.equal(row.totalHours, "3.5");
  assert.equal(row.estimatedProduct, "12.5");
  assert.equal(row.jobDate, new Date("2026-12-01T00:00:00.000Z").toISOString());

  try {
    parseElutionInput({ ...elution, endedAt: "2026-12-01T19:00", estimatedProduct: 0 });
    assert.fail("expected validation to fail");
  } catch (error) {
    assert.ok(error instanceof ElutionWriteError);
    assert.ok(error.fieldErrors.endedAt);
    assert.ok(error.fieldErrors.estimatedProduct);
  }

  assert.equal(parseElutionVerifyInput({ id: "elution-1234", actualVerifiedOutput: "11.25" }).actualVerifiedOutput, 11.25);
  assert.throws(
    () => parseElutionVerifyInput({ id: "elution-1234", actualVerifiedOutput: 0 }),
    ElutionWriteError,
  );
});

test("verifying an offline elution job records the verified output", () => {
  const db = openInMemoryDatabase();
  try {
    const store = new LocalStore(db);
    const parsed = parseElutionInput(elution);
    const job = store.create(
      "ElutionJob",
      elutionRowFromInput(parsed, { createdById: "user-1" }),
      { userId: "user-1" },
    );
    assert.equal(store.get("ElutionJob", String(job.id))?.status, "ESTIMATED");

    store.update(
      "ElutionJob",
      String(job.id),
      {
        actualVerifiedOutput: "11.25",
        status: "VERIFIED",
        verifiedAt: "2026-12-01T18:00:00.000Z",
        verifiedById: "user-1",
      },
      { userId: "user-1" },
    );

    const operations = store.listOutbox({ statuses: ["PENDING"] });
    assert.equal(operations.length, 1, "the job and its verification upload once");
    assert.equal(operations[0].operation, "CREATE");
    assert.equal((operations[0].payload as Record<string, unknown>).status, "VERIFIED");
    assert.equal(store.get("ElutionJob", String(job.id))?.actualVerifiedOutput, "11.25");
  } finally {
    db.close();
  }
});
