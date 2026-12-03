import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ChemicalReceiptWriteError,
  assertNotDuplicateReceiptBatches,
  parseChemicalReceiptInput,
  parseChemicalReceiptPostInput,
  receiptBatchId,
  receiptMovementId,
  receiptPostRows,
  receiptRowsFromInput,
} from "../src/desktop/chemical-receipt-write.js";
import {
  ChemicalAdjustmentWriteError,
  adjustmentDecisionRows,
  adjustmentMovementId,
  adjustmentRowFromInput,
  batchAvailability,
  parseChemicalAdjustmentDecisionInput,
  parseChemicalAdjustmentInput,
} from "../src/desktop/chemical-adjustment-write.js";

function receiptInput() {
  return {
    receivedDate: "2026-12-01",
    supplierName: "  Tanzania Chemicals Ltd ",
    deliveryNoteRef: "DN-77",
    lines: [
      {
        chemicalId: "chem-1",
        batchNumber: " B-01 ",
        locationId: "loc-1",
        quantity: "12.5",
        expiryDate: "2027-06-30",
        unitCostTzs: "4500",
      },
    ],
  };
}

test("a goods receipt needs a supplier, a date and at least one complete line", () => {
  const parsed = parseChemicalReceiptInput(receiptInput());
  assert.equal(parsed.supplierName, "Tanzania Chemicals Ltd");
  assert.equal(parsed.lines.length, 1);
  assert.equal(parsed.lines[0].quantity, 12.5);
  assert.equal(parsed.lines[0].batchNumber, "B-01");

  assert.throws(() => parseChemicalReceiptInput({ ...receiptInput(), supplierName: "A" }), ChemicalReceiptWriteError);
  assert.throws(() => parseChemicalReceiptInput({ ...receiptInput(), receivedDate: "01/12/2026" }), ChemicalReceiptWriteError);
  assert.throws(() => parseChemicalReceiptInput({ ...receiptInput(), lines: [] }), ChemicalReceiptWriteError);
  assert.throws(
    () => parseChemicalReceiptInput({ ...receiptInput(), lines: [{ ...receiptInput().lines[0], quantity: 0 }] }),
    ChemicalReceiptWriteError,
  );
  const duplicated = {
    ...receiptInput(),
    lines: [receiptInput().lines[0], { ...receiptInput().lines[0], batchNumber: "b-01" }],
  };
  assert.throws(() => parseChemicalReceiptInput(duplicated), ChemicalReceiptWriteError);
});

test("an existing batch number for the chemical is refused before queueing", () => {
  const lines = parseChemicalReceiptInput(receiptInput()).lines;
  assert.throws(
    () => assertNotDuplicateReceiptBatches([{ chemicalId: "chem-1", batchNumber: "b-01" }], lines),
    ChemicalReceiptWriteError,
  );
  assert.doesNotThrow(() =>
    assertNotDuplicateReceiptBatches([{ chemicalId: "chem-2", batchNumber: "B-01" }], lines),
  );
});

test("posting derives the batch and movement from the recorded line", () => {
  const parsed = parseChemicalReceiptInput(receiptInput());
  const rows = receiptRowsFromInput(parsed, { createdById: "user-1" });
  assert.equal(rows.receipt.status, "PENDING");
  assert.equal(rows.receipt.receivedDate, "2026-12-01T00:00:00.000Z");
  assert.equal(rows.lines.length, 1);
  assert.equal(rows.lines[0].receiptId, rows.receipt.id);

  const posted = receiptPostRows({
    receipt: rows.receipt,
    lines: rows.lines,
    postedById: "user-2",
  });
  const lineId = String(rows.lines[0].id);
  assert.equal(posted.receiptPatch.status, "POSTED");
  assert.equal(posted.batches.length, 1);
  assert.equal(posted.batches[0].id, receiptBatchId(lineId));
  assert.equal(posted.batches[0].supplierName, "Tanzania Chemicals Ltd");
  assert.equal(posted.movements[0].id, receiptMovementId(lineId));
  assert.equal(posted.movements[0].type, "RECEIPT");
  assert.equal(posted.movements[0].balanceAfter, "12.5");
  assert.equal(posted.linePatches[0].batchId, receiptBatchId(lineId));

  assert.throws(() => receiptPostRows({ receipt: rows.receipt, lines: [], postedById: "user-2" }), ChemicalReceiptWriteError);
  const post = parseChemicalReceiptPostInput({ receiptId: rows.receipt.id });
  assert.equal(post.receiptId, rows.receipt.id);
  assert.throws(() => parseChemicalReceiptPostInput({ receiptId: "short" }), ChemicalReceiptWriteError);
});

test("a stock adjustment requires a batch, a type, a quantity and a reason", () => {
  const parsed = parseChemicalAdjustmentInput({
    adjustmentDate: "2026-12-01",
    batchId: "batch-1",
    type: "negative",
    quantity: "3",
    reason: "Damaged during transfer",
  });
  assert.equal(parsed.type, "NEGATIVE");
  assert.equal(parsed.quantity, 3);
  assert.throws(
    () => parseChemicalAdjustmentInput({ ...parsed, reason: "oops" }),
    ChemicalAdjustmentWriteError,
  );
  assert.throws(
    () => parseChemicalAdjustmentInput({ ...parsed, type: "UP" }),
    ChemicalAdjustmentWriteError,
  );
  assert.throws(
    () => parseChemicalAdjustmentInput({ ...parsed, quantity: 0 }),
    ChemicalAdjustmentWriteError,
  );

  const row = adjustmentRowFromInput(parsed, { requestedById: "user-1" });
  assert.equal(row.status, "PENDING");
  assert.equal(row.quantity, "3");
  assert.equal(row.requestedById, "user-1");
});

test("availability mirrors the ledger and a negative adjustment cannot eat reserved stock", () => {
  const availability = batchAvailability(
    {
      movements: [
        { batchId: "batch-1", type: "RECEIPT", quantity: "10" },
        { batchId: "batch-1", type: "ISSUE", quantity: "2" },
        { batchId: "batch-2", type: "RECEIPT", quantity: "99" },
      ],
      issueLines: [{ issueId: "issue-1", batchId: "batch-1", quantity: "3" }],
      issues: [{ id: "issue-1", status: "PENDING" }],
      sales: [{ batchId: "batch-1", status: "SUBMITTED", quantity: "1" }],
    },
    "batch-1",
  );
  assert.equal(availability.onHand, 8);
  assert.equal(availability.reserved, 4);
  assert.equal(availability.available, 4);

  const adjustment = {
    id: "adjustment-1",
    batchId: "batch-1",
    batchChemicalId: "chem-1",
    type: "NEGATIVE",
    quantity: "5",
    reason: "Spillage",
  };
  assert.throws(
    () =>
      adjustmentDecisionRows({
        adjustment,
        availability,
        decision: "approve",
        note: null,
        userId: "user-2",
      }),
    ChemicalAdjustmentWriteError,
  );

  const approved = adjustmentDecisionRows({
    adjustment: { ...adjustment, quantity: "4" },
    availability,
    decision: "approve",
    note: null,
    userId: "user-2",
  });
  assert.equal(approved.patch.status, "APPROVED");
  assert.equal(approved.movement?.id, adjustmentMovementId("adjustment-1"));
  assert.equal(approved.movement?.type, "ADJUSTMENT_NEGATIVE");
  assert.equal(approved.movement?.balanceAfter, "4");

  const rejected = adjustmentDecisionRows({
    adjustment,
    availability,
    decision: "reject",
    note: "Count again",
    userId: "user-2",
  });
  assert.equal(rejected.patch.status, "REJECTED");
  assert.equal(rejected.movement, null);

  const decision = parseChemicalAdjustmentDecisionInput({
    id: "adjustment-1",
    decision: "reject",
    note: " Count again ",
  });
  assert.equal(decision.note, "Count again");
  assert.throws(
    () => parseChemicalAdjustmentDecisionInput({ id: "adjustment-1", decision: "maybe" }),
    ChemicalAdjustmentWriteError,
  );
});
