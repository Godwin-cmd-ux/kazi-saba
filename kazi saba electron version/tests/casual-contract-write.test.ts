import assert from "node:assert/strict";
import test from "node:test";
import {
  HrWriteError,
  parseCasualAssignmentInput,
  parseCasualWorkerId,
  parseCasualWorkerInput,
  parseContractInput,
} from "../src/desktop/casual-contract-write.js";

test("casual worker input is trimmed and validated", () => {
  const parsed = parseCasualWorkerInput({
    fullName: "  Juma Ally ",
    phone: "+255 712 000 111",
    fromField: " ",
    departmentId: "dept-1",
    dailyRate: "25000",
    startDate: "2026-02-01",
  });
  assert.equal(parsed.fullName, "Juma Ally");
  assert.equal(parsed.fromField, null);
  assert.equal(parsed.dailyRate, 25000);
  assert.equal(parsed.startDate, "2026-02-01");
});

test("invalid casual worker input highlights the fields", () => {
  try {
    parseCasualWorkerInput({
      fullName: "J",
      phone: "abc",
      departmentId: "",
      dailyRate: 0,
      startDate: "01/02/2026",
    });
    assert.fail("expected validation to fail");
  } catch (error) {
    assert.ok(error instanceof HrWriteError);
    for (const field of ["fullName", "phone", "departmentId", "dailyRate", "startDate"]) {
      assert.ok(error.fieldErrors[field], `${field} must be reported`);
    }
  }
});

test("assignment input enforces worker, date, description and day bounds", () => {
  const parsed = parseCasualAssignmentInput({
    workerId: "worker-1234",
    workDate: "2026-02-02",
    description: "  Loaded cassava bags ",
    days: "2.5",
  });
  assert.equal(parsed.description, "Loaded cassava bags");
  assert.equal(parsed.days, 2.5);
  assert.throws(
    () => parseCasualAssignmentInput({ workerId: "x", workDate: "bad", description: "", days: 40 }),
    /highlighted fields/i,
  );
});

test("contract input enforces dates and optional renewal reference", () => {
  const parsed = parseContractInput({
    employeeId: "employee-1234",
    startDate: "2026-03-01",
    endDate: "2027-03-01",
    previousContractId: "contract-1234",
  });
  assert.equal(parsed.endDate, "2027-03-01");
  assert.equal(parsed.previousContractId, "contract-1234");
  try {
    parseContractInput({ employeeId: "employee-1234", startDate: "2026-03-01", endDate: "2026-02-01" });
    assert.fail("expected validation to fail");
  } catch (error) {
    assert.ok(error instanceof HrWriteError);
    assert.ok(error.fieldErrors.endDate);
  }
});

test("worker id parsing rejects malformed ids", () => {
  assert.equal(parseCasualWorkerId({ id: "worker-1234" }), "worker-1234");
  assert.throws(() => parseCasualWorkerId({ id: "bad id" }), /invalid casual worker id/i);
});
