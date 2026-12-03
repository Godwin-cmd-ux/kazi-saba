import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ChemicalIssueWriteError,
  assertIssueStockAvailable,
  issueDecisionRows,
  issueMovementId,
  issueRowsFromInput,
  parseChemicalIssueDecisionInput,
  parseChemicalIssueInput,
  parseChemicalSaleInput,
  saleRowsFromInput,
  chemicalSaleClearanceId,
  chemicalSaleFinanceId,
  chemicalSaleLineId,
} from "../src/desktop/chemical-issue-write.js";

function availability(onHand: number, reserved: number) {
  return { onHand, reserved, available: Math.max(0, onHand - reserved) };
}

test("an issue needs a date, who it is for and at least one batch line", () => {
  const parsed = parseChemicalIssueInput({
    issueDate: "2026-12-01",
    requestedFor: "  Processing plant ",
    purpose: "Leaching",
    lines: [{ batchId: "batch-1", quantity: "2.5" }],
  });
  assert.equal(parsed.requestedFor, "Processing plant");
  assert.equal(parsed.lines[0].quantity, 2.5);

  assert.throws(() => parseChemicalIssueInput({ ...parsed, issueDate: "01/12/2026" }), ChemicalIssueWriteError);
  assert.throws(() => parseChemicalIssueInput({ ...parsed, requestedFor: "A" }), ChemicalIssueWriteError);
  assert.throws(() => parseChemicalIssueInput({ ...parsed, lines: [] }), ChemicalIssueWriteError);
  assert.throws(
    () => parseChemicalIssueInput({ ...parsed, lines: [{ batchId: "batch-1", quantity: 0 }] }),
    ChemicalIssueWriteError,
  );
  assert.throws(
    () =>
      parseChemicalIssueInput({
        ...parsed,
        lines: [
          { batchId: "batch-1", quantity: 1 },
          { batchId: "batch-1", quantity: 1 },
        ],
      }),
    ChemicalIssueWriteError,
  );
});

test("requesting more than available is refused before queueing", () => {
  const lines = [{ batchId: "batch-1", quantity: 6 }];
  assert.throws(
    () => assertIssueStockAvailable(lines, new Map([["batch-1", availability(10, 5)]])),
    ChemicalIssueWriteError,
  );
  assert.doesNotThrow(() =>
    assertIssueStockAvailable([{ batchId: "batch-1", quantity: 5 }], new Map([["batch-1", availability(10, 5)]])),
  );
});

test("approving an issue frees its own reservation and posts the movements", () => {
  const parsed = parseChemicalIssueInput({
    issueDate: "2026-12-01",
    requestedFor: "Processing plant",
    purpose: "Leaching",
    lines: [
      { batchId: "batch-1", quantity: 4 },
      { batchId: "batch-2", quantity: 2 },
    ],
  });
  const rows = issueRowsFromInput(parsed, { requestedById: "user-1" });
  assert.equal(rows.issue.status, "PENDING");
  assert.equal(rows.lines.length, 2);
  assert.equal(rows.lines[0].issueId, rows.issue.id);

  const approve = issueDecisionRows({
    issue: rows.issue,
    lines: rows.lines.map((line, index) => ({
      ...line,
      batchChemicalId: index === 0 ? "chem-1" : "chem-2",
    })),
    availability: new Map([
      ["batch-1", availability(10, 4)],
      ["batch-2", availability(2, 2)],
    ]),
    decision: "approve",
    note: null,
    userId: "user-2",
  });
  assert.equal(approve.patch.status, "APPROVED");
  assert.equal(approve.movements.length, 2);
  assert.equal(approve.movements[0].id, issueMovementId(String(rows.lines[0].id)));
  assert.equal(approve.movements[0].type, "ISSUE");
  assert.equal(approve.movements[0].balanceAfter, "6");
  assert.equal(approve.movements[1].balanceAfter, "0");

  const reject = issueDecisionRows({
    issue: rows.issue,
    lines: rows.lines,
    availability: new Map(),
    decision: "reject",
    note: "Wrong batch",
    userId: "user-2",
  });
  assert.equal(reject.patch.status, "REJECTED");
  assert.equal(reject.patch.decisionNote, "Wrong batch");
  assert.equal(reject.movements.length, 0);

  assert.throws(
    () =>
      issueDecisionRows({
        issue: rows.issue,
        lines: rows.lines,
        availability: new Map([["batch-1", availability(2, 10)]]),
        decision: "approve",
        note: null,
        userId: "user-2",
      }),
    ChemicalIssueWriteError,
  );

  const decision = parseChemicalIssueDecisionInput({ id: "issue-1234", decision: "reject", note: " Count " });
  assert.equal(decision.note, "Count");
  assert.throws(
    () => parseChemicalIssueDecisionInput({ id: "issue-1234", decision: "maybe" }),
    ChemicalIssueWriteError,
  );
});

test("a chemical sale needs a customer, batch, quantity and unit price", () => {
  const parsed = parseChemicalSaleInput({
    saleDate: "2026-12-01",
    customerName: " Acme Mining ",
    customerContact: "+255 700 000 000",
    batchId: "batch-1",
    quantity: "3",
    unitPriceTzs: "12000",
  });
  assert.equal(parsed.customerName, "Acme Mining");
  assert.equal(parsed.quantity, 3);
  assert.throws(() => parseChemicalSaleInput({ ...parsed, customerName: "A" }), ChemicalIssueWriteError);
  assert.throws(() => parseChemicalSaleInput({ ...parsed, quantity: 0 }), ChemicalIssueWriteError);
  assert.throws(() => parseChemicalSaleInput({ ...parsed, unitPriceTzs: 0 }), ChemicalIssueWriteError);
});

test("a sale carries its Finance sale, line and clearance under derived ids", () => {
  const parsed = parseChemicalSaleInput({
    saleDate: "2026-12-01",
    customerName: "Acme Mining",
    batchId: "batch-1",
    quantity: 3,
    unitPriceTzs: 12000,
  });
  const rows = saleRowsFromInput(parsed, {
    createdById: "user-1",
    chemicalCode: "CYN-01",
    chemicalName: "Sodium cyanide",
  });
  const saleId = String(rows.sale.id);
  assert.equal(rows.total, 36000);
  assert.equal(rows.sale.status, "SUBMITTED");
  assert.equal(rows.sale.saleDate, "2026-12-01T00:00:00.000Z");
  assert.equal(rows.financeSale.id, chemicalSaleFinanceId(saleId));
  assert.equal(rows.financeSale.total, "36000");
  assert.equal(rows.financeSale.sourceType, "chemical_sale");
  assert.equal(rows.financeSale.sourceId, saleId);
  assert.equal(rows.financeLine.id, chemicalSaleLineId(saleId));
  assert.equal(rows.financeLine.description, "CYN-01 · Sodium cyanide");
  assert.equal(rows.clearance.id, chemicalSaleClearanceId(saleId));
  assert.equal(rows.clearance.departmentCode, "CHEM");
  assert.equal(rows.clearance.amount, "36000");
  assert.equal(rows.clearance.requestedById, "user-1");
  assert.equal(typeof rows.clearance.requestedAt, "string");
  assert.equal(rows.financeSale.customerId, null, "the customer id arrives with the next cloud pull");
  assert.equal(rows.financeSale.customerName, "Acme Mining");
});
