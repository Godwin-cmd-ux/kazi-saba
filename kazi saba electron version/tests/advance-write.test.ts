import assert from "node:assert/strict";
import test from "node:test";
import { openInMemoryDatabase } from "../src/db/database.js";
import { LocalStore } from "../src/db/store.js";
import {
  AdvanceWriteError,
  advanceClearanceRow,
  advanceOutstanding,
  advancePaymentRow,
  advanceRowFromInput,
  parseSalaryAdvanceInput,
  parseSalaryAdvancePayInput,
} from "../src/desktop/advance-write.js";

const request = {
  employeeId: "employee-1234",
  amount: "500000.455",
  recoveryMonths: "3",
  requestDate: "2026-12-01",
  purpose: "  School fees ",
};

test("a salary advance keeps the website's validation", () => {
  const parsed = parseSalaryAdvanceInput(request);
  assert.equal(parsed.amount, 500000.46);
  assert.equal(parsed.recoveryMonths, 3);
  assert.equal(parsed.purpose, "School fees");

  try {
    parseSalaryAdvanceInput({ ...request, employeeId: "", amount: 0, recoveryMonths: 0, requestDate: "2026-13-40" });
    assert.fail("expected validation to fail");
  } catch (error) {
    assert.ok(error instanceof AdvanceWriteError);
    assert.ok(error.fieldErrors.employeeId);
    assert.ok(error.fieldErrors.amount);
    assert.ok(error.fieldErrors.recoveryMonths);
    assert.ok(error.fieldErrors.requestDate);
  }

  try {
    parseSalaryAdvanceInput({ ...request, recoveryMonths: "2.5" });
    assert.fail("expected the recovery months to be a whole number");
  } catch (error) {
    assert.ok(error instanceof AdvanceWriteError);
    assert.ok(error.fieldErrors.recoveryMonths);
  }
});

test("a requested advance starts PENDING with its Finance claim", () => {
  const parsed = parseSalaryAdvanceInput(request);
  const row = advanceRowFromInput(parsed, { createdById: "user-1" });
  assert.equal(row.status, "PENDING");
  assert.equal(row.amount, "500000.46");
  assert.equal(row.createdById, "user-1");

  const clearance = advanceClearanceRow("advance-1234", parsed, {
    employeeName: "Amina Juma",
    requestedById: "user-1",
  });
  assert.equal(clearance.id, "fc-advance-1234");
  assert.equal(clearance.sourceType, "salary_advance");
  assert.equal(clearance.description, "Salary advance for Amina Juma");
  assert.equal(clearance.status, "PENDING");
});

test("paying an advance records the payer, date and reference", () => {
  const paid = parseSalaryAdvancePayInput({
    advanceId: "advance-1234",
    paidOn: "2026-12-05",
    paymentReference: "  M-PESA 88 ",
  });
  assert.equal(paid.paidOn, "2026-12-05");
  assert.equal(paid.paymentReference, "M-PESA 88");

  const patch = advancePaymentRow(paid, { paidById: "user-1" });
  assert.deepEqual(patch, {
    status: "PAID",
    paidById: "user-1",
    paidAt: "2026-12-05",
    paymentReference: "M-PESA 88",
  });

  assert.throws(() => parseSalaryAdvancePayInput({ advanceId: "x" }), AdvanceWriteError);
});

test("outstanding is only shown once the advance is paid", () => {
  assert.equal(advanceOutstanding("PENDING", 500000, 0), 0);
  assert.equal(advanceOutstanding("APPROVED", 500000, 0), 0);
  assert.equal(advanceOutstanding("PAID", 500000, 166666.67), 333333.33);
  assert.equal(advanceOutstanding("CLOSED", 500000, 500000), 0);
  assert.equal(advanceOutstanding("PAID", 500000, 600000), 0);
});

test("an offline advance queues the request and its claim", () => {
  const db = openInMemoryDatabase();
  try {
    const store = new LocalStore(db);
    const parsed = parseSalaryAdvanceInput(request);
    const created = store.create("SalaryAdvance", advanceRowFromInput(parsed, { createdById: "user-1" }), {
      userId: "user-1",
    });
    store.create(
      "FinanceClearance",
      advanceClearanceRow(String(created.id), parsed, {
        employeeName: "Amina Juma",
        requestedById: "user-1",
      }),
      { userId: "user-1" },
    );

    assert.equal(store.pendingCount(), 2);
    assert.equal(store.get("SalaryAdvance", String(created.id))?.status, "PENDING");
    assert.equal(store.get("FinanceClearance", `fc-${String(created.id)}`)?.status, "PENDING");
  } finally {
    db.close();
  }
});
