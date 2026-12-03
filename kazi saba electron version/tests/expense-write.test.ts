import assert from "node:assert/strict";
import test from "node:test";
import { openInMemoryDatabase } from "../src/db/database.js";
import { LocalStore } from "../src/db/store.js";
import {
  ExpenseWriteError,
  expenseClearanceRow,
  expensePaymentRow,
  expenseRowFromInput,
  parseExpenseInput,
  parseExpensePayInput,
  roundExpenseAmount,
} from "../src/desktop/expense-write.js";

const expense = {
  expenseDate: "2026-12-01",
  category: "UTILITIES",
  payee: "TANESCO",
  description: "Monthly electricity for the office",
  amount: 250000.456,
  supportingRef: " INV-991 ",
  departmentId: "",
};

test("an expense claim keeps the website's validation", () => {
  const parsed = parseExpenseInput({ ...expense, category: "", supportingRef: "" });
  assert.equal(parsed.category, "OFFICE", "the default category is OFFICE");
  assert.equal(parsed.supportingRef, null);
  assert.equal(parsed.amount, 250000.46, "amounts are rounded to two decimals");

  try {
    parseExpenseInput({
      ...expense,
      expenseDate: "2026-13-40",
      category: "SALARIES",
      payee: "A",
      description: "no",
      amount: 0,
    });
    assert.fail("expected validation to fail");
  } catch (error) {
    assert.ok(error instanceof ExpenseWriteError);
    assert.ok(error.fieldErrors.expenseDate);
    assert.ok(error.fieldErrors.category);
    assert.ok(error.fieldErrors.payee);
    assert.ok(error.fieldErrors.description);
    assert.ok(error.fieldErrors.amount);
  }
});

test("amounts round the same way as the finance server", () => {
  assert.equal(roundExpenseAmount(0.005), 0.01);
  assert.equal(roundExpenseAmount(10.994), 10.99);
  assert.throws(() => parseExpenseInput({ ...expense, amount: 0.004 }), ExpenseWriteError);
});

test("a new expense starts SUBMITTED with a pending Finance clearance", () => {
  const parsed = parseExpenseInput(expense);
  const row = expenseRowFromInput(parsed, { createdById: "user-1" });
  assert.equal(row.status, "SUBMITTED");
  assert.equal(row.amount, "250000.46");
  assert.equal(row.departmentId, null);
  assert.equal(row.createdById, "user-1");

  const clearance = expenseClearanceRow("expense-1234", parsed, { requestedById: "user-1" });
  assert.equal(clearance.sourceType, "expense");
  assert.equal(clearance.sourceId, "expense-1234");
  assert.equal(clearance.departmentCode, "FIN");
  assert.equal(clearance.status, "PENDING");
  assert.equal(clearance.description, "Expense for TANESCO");
  assert.equal(clearance.amount, "250000.46");
});

test("an offline expense and its clearance are queued together", () => {
  const db = openInMemoryDatabase();
  try {
    const store = new LocalStore(db);
    const parsed = parseExpenseInput(expense);
    const created = store.create("Expense", expenseRowFromInput(parsed, { createdById: "user-1" }), {
      userId: "user-1",
    });
    store.create(
      "FinanceClearance",
      expenseClearanceRow(String(created.id), parsed, { requestedById: "user-1" }),
      { userId: "user-1" },
    );
    assert.equal(store.pendingCount(), 2);
    const stored = store.get("Expense", String(created.id));
    assert.ok(stored);
    assert.equal(stored.status, "SUBMITTED");
    const clearance = store.list("FinanceClearance", {
      where: { sourceType: "expense", sourceId: String(created.id) },
      limit: 1,
    })[0];
    assert.ok(clearance);
    assert.equal(clearance.status, "PENDING");
  } finally {
    db.close();
  }
});

test("paying an expense needs a method and a date", () => {
  const parsed = parseExpensePayInput({
    id: "expense-1234",
    paymentMethod: "MOBILE_MONEY",
    paymentReference: "  MPESA-77 ",
    paidOn: "2026-12-02",
  });
  assert.equal(parsed.paymentMethod, "MOBILE_MONEY");
  assert.equal(parsed.paymentReference, "MPESA-77");
  assert.equal(
    parseExpensePayInput({ id: "expense-1234", paidOn: "2026-12-02" }).paymentMethod,
    "BANK_TRANSFER",
    "the default method is a bank transfer",
  );

  try {
    parseExpensePayInput({ id: "expense-1234", paymentMethod: "BITCOIN", paidOn: "nope" });
    assert.fail("expected validation to fail");
  } catch (error) {
    assert.ok(error instanceof ExpenseWriteError);
    assert.ok(error.fieldErrors.paymentMethod);
    assert.ok(error.fieldErrors.paidOn);
  }
  assert.throws(() => parseExpensePayInput({ id: "x" }), ExpenseWriteError);
});

test("the queued payment uses the column the server reads", () => {
  const parsed = parseExpensePayInput({
    id: "expense-1234",
    paymentMethod: "CASH",
    paidOn: "2026-12-02",
  });
  const row = expensePaymentRow(parsed, { paidById: "user-1" });
  assert.equal(row.status, "PAID");
  assert.equal(row.paidById, "user-1");
  assert.equal(row.paidAt, "2026-12-02T00:00:00.000Z");
  assert.equal(row.paymentMethod, "CASH");
  assert.equal(row.paymentReference, null);
});
