import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ProcurementWriteError,
  assertNotDuplicateSupplier,
  awardRowsFromInput,
  goodsReceiptPostPatch,
  goodsReceiptRowsFromInput,
  parseAwardInput,
  parseGoodsReceiptInput,
  parseQuotationInput,
  parseRequisitionDecisionInput,
  parseRequisitionInput,
  parseRfqInput,
  parseSupplierInput,
  parseSupplierInvoiceInput,
  parseSupplierInvoicePayInput,
  quotationRowsFromInput,
  requisitionDecisionPatch,
  remainingByPoLine,
  requisitionRowsFromInput,
  rfqRowFromInput,
  supplierInvoicePaymentPatch,
  supplierInvoiceRowsFromInput,
  supplierRowFromInput,
} from "../src/desktop/procurement-write.js";
import { clearanceId } from "../src/desktop/write-shared.js";

test("a supplier needs a name of at least three characters and a valid email", () => {
  const parsed = parseSupplierInput({
    name: "  Acme Industrial Supplies ",
    contactName: " Neema ",
    email: "sales@acme.co.tz",
    isActive: true,
  });
  assert.equal(parsed.name, "Acme Industrial Supplies");
  assert.equal(parsed.contactName, "Neema");
  assert.equal(parsed.isActive, true);

  assert.throws(() => parseSupplierInput({ name: "AB" }), ProcurementWriteError);
  assert.throws(() => parseSupplierInput({ name: "Acme", email: "not-an-email" }), ProcurementWriteError);
  assert.equal(parseSupplierInput({ name: "Acme" }).isActive, true, "new suppliers default to active");

  const row = supplierRowFromInput(parsed, { createdById: "user-1" });
  assert.equal(row.name, "Acme Industrial Supplies");
  assert.equal(row.createdById, "user-1");
  assert.equal(row.tin, null);
  assert.equal(typeof row.id, "string");
});

test("a duplicate supplier name is refused case-insensitively", () => {
  const rows = [{ id: "supplier-1", name: "Acme Industrial Supplies" }];
  assert.throws(
    () => assertNotDuplicateSupplier(rows, { name: "acme industrial supplies" }),
    ProcurementWriteError,
  );
  assert.doesNotThrow(() => assertNotDuplicateSupplier(rows, { name: "Acme Mining" }));
  assert.doesNotThrow(() =>
    assertNotDuplicateSupplier(rows, { id: "supplier-1", name: "Acme Industrial Supplies" }),
  );
});

test("a requisition needs a date, a purpose and priced lines", () => {
  const parsed = parseRequisitionInput({
    requestDate: "2026-12-01",
    neededBy: "2026-12-10",
    departmentId: "dept-1",
    purpose: "Replace worn pump seals",
    priority: "URGENT",
    lines: [
      { description: "Pump seal kit", quantity: "2", unit: "pcs", unitPrice: "45000" },
      { description: "Bearing", quantity: 1, unitPrice: 12000.5 },
    ],
  });
  assert.equal(parsed.purpose, "Replace worn pump seals");
  assert.equal(parsed.priority, "URGENT");
  assert.equal(parsed.lines[0].quantity, 2);
  assert.equal(parsed.lines[1].unit, null);

  assert.throws(
    () => parseRequisitionInput({ ...parsed, requestDate: "01/12/2026" }),
    ProcurementWriteError,
  );
  assert.throws(() => parseRequisitionInput({ ...parsed, purpose: "Pump" }), ProcurementWriteError);
  assert.throws(() => parseRequisitionInput({ ...parsed, lines: [] }), ProcurementWriteError);
  assert.throws(
    () => parseRequisitionInput({ ...parsed, lines: [{ description: "Seal", quantity: 0, unitPrice: 10 }] }),
    ProcurementWriteError,
  );
  assert.throws(
    () => parseRequisitionInput({ ...parsed, lines: [{ description: "", quantity: 1, unitPrice: 10 }] }),
    ProcurementWriteError,
  );
  assert.equal(
    parseRequisitionInput({ ...parsed, priority: "WHENEVER" }).priority,
    "NORMAL",
    "an unknown priority falls back to normal",
  );
});

test("requisition rows carry the recomputed totals and ordered lines", () => {
  const parsed = parseRequisitionInput({
    requestDate: "2026-12-01",
    purpose: "Replace worn pump seals",
    lines: [
      { description: "Pump seal kit", quantity: 2, unit: "pcs", unitPrice: 45000 },
      { description: "Bearing", quantity: 3, unitPrice: 12000.5 },
    ],
  });
  const rows = requisitionRowsFromInput(parsed, { createdById: "user-1" });
  assert.equal(rows.requisition.status, "SUBMITTED");
  assert.equal(rows.requisition.createdById, "user-1");
  assert.equal(rows.requisition.requestDate, "2026-12-01T00:00:00.000Z");
  assert.equal(rows.requisition.estimatedTotal, "126001.5");
  assert.equal(rows.lines.length, 2);
  assert.equal(rows.lines[0].requisitionId, rows.requisition.id);
  assert.equal(rows.lines[0].lineTotal, "90000");
  assert.equal(rows.lines[1].lineTotal, "36001.5");
  assert.equal(rows.lines[1].sortOrder, 1);
  assert.equal(rows.lines[1].unit, null);
});

test("a requisition decision stamps the decider and rejects an unknown choice", () => {
  const decision = parseRequisitionDecisionInput({ id: "requisition-1234", decision: "reject", note: " Use stock " });
  assert.equal(decision.note, "Use stock");
  assert.throws(
    () => parseRequisitionDecisionInput({ id: "requisition-1234", decision: "maybe" }),
    ProcurementWriteError,
  );
  assert.throws(() => parseRequisitionDecisionInput({ id: "short", decision: "approve" }), ProcurementWriteError);

  const approved = requisitionDecisionPatch({
    decision: "approve",
    note: null,
    userId: "user-2",
    decidedAt: "2026-12-02T09:00:00.000Z",
  });
  assert.equal(approved.status, "APPROVED");
  assert.equal(approved.decidedById, "user-2");
  assert.equal(approved.decidedAt, "2026-12-02T09:00:00.000Z");
  assert.equal(approved.decisionNote, null);

  const rejected = requisitionDecisionPatch({
    decision: "reject",
    note: "Not budgeted",
    userId: "user-2",
  });
  assert.equal(rejected.status, "REJECTED");
  assert.equal(rejected.decisionNote, "Not budgeted");
});

test("an RFQ is issued open for an approved requisition with an optional deadline", () => {
  const parsed = parseRfqInput({
    requisitionId: "requisition-1234",
    deadline: "2026-12-15",
    notes: "  Submit sealed  ",
  });
  assert.equal(parsed.deadline, "2026-12-15");
  assert.equal(parsed.notes, "Submit sealed");

  const row = rfqRowFromInput(parsed, {
    createdById: "user-1",
    issuedAt: "2026-12-02",
  });
  assert.equal(row.requisitionId, "requisition-1234");
  assert.equal(row.issuedAt, "2026-12-02T00:00:00.000Z");
  assert.equal(row.deadline, "2026-12-15T00:00:00.000Z");
  assert.equal(row.status, "OPEN");
  assert.equal(row.createdById, "user-1");

  assert.throws(() => parseRfqInput({ requisitionId: "short" }), ProcurementWriteError);
  assert.throws(
    () => parseRfqInput({ requisitionId: "requisition-1234", deadline: "15/12/2026" }),
    ProcurementWriteError,
  );
});

test("a quotation prices every requested line and totals them", () => {
  const parsed = parseQuotationInput({
    rfqId: "rfq-12345678",
    supplierId: "supplier-1234",
    receivedAt: "2026-12-03",
    notes: "Ex works",
    lines: [
      { description: "Diesel", quantity: 100, unitPrice: 3200.55 },
      { description: "Lubricant", quantity: 4, unitPrice: 15999.45 },
    ],
  });
  const rows = quotationRowsFromInput(parsed);
  assert.equal(rows.quotation.status, "RECEIVED");
  assert.equal(rows.quotation.receivedAt, "2026-12-03T00:00:00.000Z");
  assert.equal(rows.total, 384052.8);
  assert.equal(rows.quotation.total, "384052.8");
  assert.equal(rows.lines.length, 2);
  assert.equal(rows.lines[0].quotationId, rows.quotation.id);
  assert.equal(rows.lines[0].lineTotal, "320055");
  assert.equal(rows.lines[1].lineTotal, "63997.8");
  assert.equal(rows.lines[1].sortOrder, 1);

  assert.throws(
    () =>
      parseQuotationInput({
        rfqId: "rfq-12345678",
        supplierId: "supplier-1234",
        lines: [{ description: "", quantity: 1, unitPrice: 1 }],
      }),
    ProcurementWriteError,
  );
  assert.throws(
    () => parseQuotationInput({ rfqId: "rfq-12345678", supplierId: "supplier-1234", lines: [] }),
    ProcurementWriteError,
  );
});

test("awarding a quotation builds the order, its lines and the Finance clearance", () => {
  const parsed = parseAwardInput({
    rfqId: "rfq-12345678",
    quotationId: "quotation-1234",
    expectedDate: "2026-12-20",
    notes: "Deliver to site",
  });
  const rows = awardRowsFromInput(parsed, {
    createdById: "user-1",
    requisitionId: "requisition-1234",
    supplierId: "supplier-1234",
    supplierName: "Acme Industrial Supplies",
    orderDate: "2026-12-04",
    lines: [
      { description: "Diesel", quantity: 100, unitPrice: 3200.55 },
      { description: "Lubricant", quantity: 4, unitPrice: 15999.45 },
    ],
  });
  assert.equal(rows.total, 384052.8);
  assert.equal(rows.purchaseOrder.status, "SUBMITTED");
  assert.equal(rows.purchaseOrder.total, "384052.8");
  assert.equal(rows.purchaseOrder.subtotal, "384052.8");
  assert.equal(rows.purchaseOrder.quotationId, "quotation-1234");
  assert.equal(rows.purchaseOrder.requisitionId, "requisition-1234");
  assert.equal(rows.purchaseOrder.orderDate, "2026-12-04T00:00:00.000Z");
  assert.equal(rows.purchaseOrder.expectedDate, "2026-12-20T00:00:00.000Z");
  assert.equal(rows.lines.length, 2);
  assert.equal(rows.lines[0].poId, rows.purchaseOrder.id);
  assert.equal(rows.lines[1].lineTotal, "63997.8");
  assert.equal(rows.clearance.id, clearanceId(String(rows.purchaseOrder.id)));
  assert.equal(rows.clearance.sourceType, "purchase_order");
  assert.equal(rows.clearance.sourceId, rows.purchaseOrder.id);
  assert.equal(rows.clearance.departmentCode, "PROC");
  assert.equal(rows.clearance.status, "PENDING");
  assert.equal(rows.clearance.amount, "384052.8");
  assert.equal(rows.clearance.requestedById, "user-1");

  assert.throws(
    () =>
      awardRowsFromInput(parsed, {
        createdById: "user-1",
        requisitionId: "requisition-1234",
        supplierId: "supplier-1234",
        supplierName: "Acme",
        lines: [],
      }),
    ProcurementWriteError,
  );
});

test("a goods receipt keeps the received quantities and starts pending", () => {
  const parsed = parseGoodsReceiptInput({
    poId: "purchase-order-1",
    receivedAt: "2026-12-05",
    deliveryNoteRef: "DN-42",
    lines: [
      { poLineId: "po-line-1", quantity: 10 },
      { poLineId: "po-line-2", quantity: 0 },
    ],
  });
  assert.equal(parsed.lines.length, 1);
  const rows = goodsReceiptRowsFromInput(parsed, { createdById: "user-1" });
  assert.equal(rows.receipt.status, "PENDING");
  assert.equal(rows.receipt.receivedAt, "2026-12-05T00:00:00.000Z");
  assert.equal(rows.receipt.deliveryNoteRef, "DN-42");
  assert.equal(rows.lines.length, 1);
  assert.equal(rows.lines[0].receiptId, rows.receipt.id);
  assert.equal(rows.lines[0].poLineId, "po-line-1");
  assert.equal(rows.lines[0].quantity, "10");

  assert.throws(
    () => parseGoodsReceiptInput({ poId: "purchase-order-1", lines: [] }),
    ProcurementWriteError,
  );

  const remaining = remainingByPoLine(
    [
      { id: "po-line-1", quantity: "10" },
      { id: "po-line-2", quantity: "4" },
    ],
    [{ poLineId: "po-line-1", quantity: "6" }],
  );
  assert.equal(remaining.get("po-line-1"), 4);
  assert.equal(remaining.get("po-line-2"), 4);

  const posted = goodsReceiptPostPatch({
    userId: "user-2",
    inspectionNote: "All seals intact",
    inspectedAt: "2026-12-06T08:00:00.000Z",
  });
  assert.equal(posted.status, "POSTED");
  assert.equal(posted.inspectedById, "user-2");
  assert.equal(posted.inspectedAt, "2026-12-06T08:00:00.000Z");
});

test("a supplier invoice submits with its Finance clearance and pays once cleared", () => {
  const parsed = parseSupplierInvoiceInput({
    poId: "purchase-order-1",
    invoiceNumber: " INV-2026-7 ",
    invoiceDate: "2026-12-07",
    amount: 150000.555,
  });
  assert.equal(parsed.invoiceNumber, "INV-2026-7");
  assert.equal(parsed.amount, 150000.56);

  const rows = supplierInvoiceRowsFromInput(parsed, {
    submittedById: "user-1",
    supplierId: "supplier-1234",
    supplierName: "Acme",
  });
  assert.equal(rows.invoice.status, "SUBMITTED");
  assert.equal(rows.invoice.supplierId, "supplier-1234");
  assert.equal(rows.invoice.amount, "150000.56");
  assert.equal(rows.clearance.id, clearanceId(String(rows.invoice.id)));
  assert.equal(rows.clearance.sourceType, "supplier_invoice");
  assert.equal(rows.clearance.status, "PENDING");
  assert.equal(rows.clearance.amount, "150000.56");

  const pay = parseSupplierInvoicePayInput({
    id: "invoice-1234",
    paymentMethod: "CHEQUE",
    paymentReference: " CHQ-9 ",
  });
  assert.equal(pay.paymentMethod, "CHEQUE");
  assert.equal(pay.paymentReference, "CHQ-9");
  const fallback = parseSupplierInvoicePayInput({ id: "invoice-1234", paymentMethod: "CRYPTO" });
  assert.equal(fallback.paymentMethod, "BANK_TRANSFER");

  const patch = supplierInvoicePaymentPatch({
    userId: "user-3",
    paymentMethod: pay.paymentMethod,
    paymentReference: pay.paymentReference ?? null,
    paidAt: "2026-12-08T10:00:00.000Z",
  });
  assert.equal(patch.status, "PAID");
  assert.equal(patch.paidById, "user-3");
  assert.equal(patch.paymentMethod, "CHEQUE");
  assert.equal(patch.paidAt, "2026-12-08T10:00:00.000Z");
});
