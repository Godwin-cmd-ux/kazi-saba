import assert from "node:assert/strict";
import test from "node:test";
import { openInMemoryDatabase } from "../src/db/database.js";
import { LocalStore } from "../src/db/store.js";
import {
  clearanceSourceUpdate,
  ClearanceWriteError,
  parseClearanceDecisionInput,
  supplierInvoiceMatchFailure,
} from "../src/desktop/clearance-write.js";

const now = "2026-12-01T09:00:00.000Z";

test("a decision needs a claim, a clear choice and a note to reject", () => {
  const cleared = parseClearanceDecisionInput({ id: "fc-expense-1234", decision: "cleared", note: "  " });
  assert.equal(cleared.decision, "CLEARED");
  assert.equal(cleared.note, null);

  try {
    parseClearanceDecisionInput({ id: "fc-expense-1234", decision: "REJECTED" });
    assert.fail("expected validation to fail");
  } catch (error) {
    assert.ok(error instanceof ClearanceWriteError);
    assert.ok(error.fieldErrors.note);
  }

  try {
    parseClearanceDecisionInput({ id: "x", decision: "MAYBE" });
    assert.fail("expected validation to fail");
  } catch (error) {
    assert.ok(error instanceof ClearanceWriteError);
  }
  assert.throws(() => parseClearanceDecisionInput(null), ClearanceWriteError);
});

test("clearing an expense approves it and rejecting it records the reason", () => {
  const approved = clearanceSourceUpdate("expense", "CLEARED", { actorId: "user-9", note: null, now });
  assert.ok(approved);
  assert.equal(approved.resource, "Expense");
  assert.deepEqual(approved.expectedStatuses, ["SUBMITTED"]);
  assert.equal(approved.patch.status, "APPROVED");
  assert.equal(approved.patch.approvedById, "user-9");

  const rejected = clearanceSourceUpdate("expense", "REJECTED", {
    actorId: "user-9",
    note: "Missing receipt",
    now,
  });
  assert.ok(rejected);
  assert.equal(rejected.patch.status, "REJECTED");
  assert.equal(rejected.patch.decisionNote, "Missing receipt");
});

test("payroll rejection returns the run to draft instead of rejecting it", () => {
  const rejected = clearanceSourceUpdate("payroll_run", "REJECTED", {
    actorId: "user-9",
    note: "Correct the overtime",
    now,
  });
  assert.ok(rejected);
  assert.equal(rejected.patch.status, "DRAFT");
});

test("gold claims follow the decision and the sale records its movement", () => {
  for (const sourceType of ["gold_purchase", "gold_sale"]) {
    const cleared = clearanceSourceUpdate(sourceType, "CLEARED", {
      actorId: "user-9",
      note: null,
      now,
    });
    assert.equal(
      cleared?.resource,
      sourceType === "gold_purchase" ? "GoldPurchase" : "GoldSale",
    );
    assert.equal(cleared?.patch.status, "APPROVED");

    const rejected = clearanceSourceUpdate(sourceType, "REJECTED", {
      actorId: "user-9",
      note: "Price not agreed",
      now,
    });
    assert.equal(rejected?.patch.status, "REJECTED");
    assert.equal(rejected?.patch.rejectionNote, "Price not agreed");
  }
});

test("purchase orders and supplier invoices follow the decision offline", () => {
  for (const [sourceType, resource] of [
    ["purchase_order", "PurchaseOrder"],
    ["supplier_invoice", "SupplierInvoice"],
  ] as const) {
    const cleared = clearanceSourceUpdate(sourceType, "CLEARED", {
      actorId: "user-9",
      note: null,
      now,
    });
    assert.equal(cleared?.resource, resource);
    assert.deepEqual(cleared?.expectedStatuses, ["SUBMITTED"]);
    assert.equal(cleared?.patch.status, "APPROVED");
    assert.equal(cleared?.patch.approvedAt, now);

    const rejected = clearanceSourceUpdate(sourceType, "REJECTED", {
      actorId: "user-9",
      note: "Price not agreed",
      now,
    });
    assert.equal(rejected?.patch.status, "REJECTED");
    assert.equal(rejected?.patch.rejectionNote, "Price not agreed");
  }
});

test("claims whose decision posts ledgers or moves stock stay online", () => {
  for (const sourceType of ["chemical_sale", "sale_payment", "finance_sale"]) {
    assert.equal(
      clearanceSourceUpdate(sourceType, "CLEARED", { actorId: "user-9", note: null, now }),
      null,
      `${sourceType} should not be decided offline`,
    );
  }
  // An external contract records the decision without a source transition.
  const contract = clearanceSourceUpdate("external_contract", "CLEARED", {
    actorId: "user-9",
    note: null,
    now,
  });
  assert.deepEqual(contract?.patch, {});
});

test("a supplier invoice only clears against goods that were received", () => {
  const purchaseOrder = { id: "po-000001", status: "APPROVED", total: "1000" };
  const poLines = [
    { id: "pol-00001", unitPrice: "10" },
    { id: "pol-00002", unitPrice: "20" },
  ];
  const invoice = { id: "inv-00001", poId: "po-000001", amount: "400", status: "SUBMITTED" };
  const base = {
    invoice,
    purchaseOrder,
    poLines,
    receipts: [{ id: "grn-00001", poId: "po-000001", status: "POSTED" }],
    receiptLines: [
      { receiptId: "grn-00001", poLineId: "pol-00001", quantity: "30" },
      { receiptId: "grn-00001", poLineId: "pol-00002", quantity: "10" },
    ],
    invoices: [invoice],
  };

  // 30 × 10 + 10 × 20 = 500 received; a 400 invoice is covered.
  assert.equal(supplierInvoiceMatchFailure(base), null);

  assert.match(
    supplierInvoiceMatchFailure({ ...base, invoices: [invoice, { ...invoice, id: "inv-00002", amount: "150" }] }) ?? "",
    /exceed/,
  );
  assert.match(
    supplierInvoiceMatchFailure({ ...base, invoice: { ...invoice, amount: "600" } }) ?? "",
    /more than the value/,
  );
  assert.match(
    supplierInvoiceMatchFailure({ ...base, receipts: [{ id: "grn-00001", status: "PENDING" }] }) ?? "",
    /No goods receipt/,
  );
  assert.match(
    supplierInvoiceMatchFailure({ ...base, purchaseOrder: { ...purchaseOrder, status: "SUBMITTED" } }) ?? "",
    /not been approved/,
  );
  const firstLineOnly = { ...invoice, amount: "200" };
  assert.equal(
    supplierInvoiceMatchFailure({
      ...base,
      poLines: [{ id: "pol-00001", unitPrice: "10" }],
      receiptLines: base.receiptLines.slice(0, 1),
      invoice: firstLineOnly,
      invoices: [firstLineOnly],
    }),
    null,
  );
  assert.match(
    supplierInvoiceMatchFailure({ ...base, poLines: [], receiptLines: [] }) ?? "",
    /No goods receipt/,
  );
});

test("a decision on a local claim updates the clearance and the claim", () => {
  const db = openInMemoryDatabase();
  try {
    const store = new LocalStore(db);
    const expense = store.create(
      "Expense",
      {
        expenseDate: "2026-11-30",
        category: "OFFICE",
        payee: "Stationery Mart",
        description: "Printer paper",
        amount: "45000",
        status: "SUBMITTED",
        createdById: "user-1",
      },
      { userId: "user-1" },
    );
    const clearance = store.create(
      "FinanceClearance",
      {
        id: `fc-${String(expense.id)}`,
        sourceType: "expense",
        sourceId: String(expense.id),
        departmentCode: "FIN",
        description: "Expense for Stationery Mart",
        amount: "45000",
        status: "PENDING",
        requestedById: "user-1",
      },
      { userId: "user-1" },
    );
    assert.equal(clearance.status, "PENDING");

    store.update(
      "FinanceClearance",
      String(clearance.id),
      { status: "CLEARED", decidedById: "user-2", decidedAt: now, decisionNote: null },
      { userId: "user-2" },
    );
    const update = clearanceSourceUpdate("expense", "CLEARED", {
      actorId: "user-2",
      note: null,
      now,
    });
    assert.ok(update);
    store.applyServerRecord("Expense", { ...store.get("Expense", String(expense.id))!, ...update.patch });

    assert.equal(store.get("FinanceClearance", String(clearance.id))?.status, "CLEARED");
    assert.equal(store.get("Expense", String(expense.id))?.status, "APPROVED");
    assert.equal(store.get("Expense", String(expense.id))?.approvedById, "user-2");
  } finally {
    db.close();
  }
});
