import assert from "node:assert/strict";
import test from "node:test";
import { openInMemoryDatabase } from "../src/db/database.js";
import { LocalStore } from "../src/db/store.js";
import {
  parseSaleInput,
  parseSalePaymentInput,
  SaleWriteError,
  salePaymentKey,
  salePaymentRowsFromInput,
  saleRowsFromInput,
} from "../src/desktop/sale-write.js";

const invoice = {
  saleDate: "2026-12-01",
  customerName: "North Mara Gold Mine",
  customerPhone: "+255 712 000 000",
  taxTreatment: "STANDARD",
  notes: "",
  vatRate: 0.18,
  lines: [
    { description: "Ball mill liners", quantity: "2", unitPrice: "1500000", discount: "50000" },
    { description: "Transport", quantity: "1", unitPrice: "300000", discount: "" },
    { description: "", quantity: "", unitPrice: "", discount: "" },
  ],
};

test("an invoice keeps the website's line and header rules", () => {
  const parsed = parseSaleInput(invoice);
  assert.equal(parsed.lines.length, 2, "blank rows are skipped");
  assert.equal(parsed.taxTreatment, "STANDARD");
  assert.equal(parsed.customerPhone, "+255 712 000 000");

  try {
    parseSaleInput({ ...invoice, customerName: "A", saleDate: "01/12/2026" });
    assert.fail("expected validation to fail");
  } catch (error) {
    assert.ok(error instanceof SaleWriteError);
    assert.ok(error.fieldErrors.customerName);
    assert.ok(error.fieldErrors.saleDate);
  }

  assert.throws(() => parseSaleInput({ ...invoice, lines: [] }), SaleWriteError);
  assert.throws(
    () =>
      parseSaleInput({
        ...invoice,
        lines: [{ description: "Liner", quantity: "1", unitPrice: "100", discount: "500" }],
      }),
    SaleWriteError,
    "a line discount cannot exceed the line value",
  );
});

test("totals follow the same tax treatment rule as the server", () => {
  const standard = saleRowsFromInput(parseSaleInput(invoice), { createdById: "user-1" });
  // subtotal 2*1,500,000 + 300,000 = 3,300,000; discount 50,000; VAT 18% of 3,250,000
  assert.equal(standard.totals.subtotal, 3_300_000);
  assert.equal(standard.totals.discountTotal, 50_000);
  assert.equal(standard.totals.taxAmount, 585_000);
  assert.equal(standard.totals.total, 3_835_000);
  assert.equal(standard.sale.total, "3835000");
  assert.equal(standard.sale.status, "SUBMITTED");
  assert.equal(standard.sale.paidAmount, "0");
  assert.equal(standard.lines.length, 2);
  assert.equal(standard.lines[0].lineTotal, "2950000");
  assert.equal(standard.clearance.id, `fc-${String(standard.sale.id)}`);
  assert.equal(standard.clearance.sourceType, "finance_sale");
  assert.equal(standard.clearance.amount, "3835000");

  const exempt = saleRowsFromInput(parseSaleInput({ ...invoice, taxTreatment: "EXEMPT" }), {
    createdById: "user-1",
  });
  assert.equal(exempt.totals.taxAmount, 0);
  assert.equal(exempt.sale.total, "3250000");
});

test("an offline invoice queues the sale, its lines and its clearance", () => {
  const db = openInMemoryDatabase();
  try {
    const store = new LocalStore(db);
    const rows = saleRowsFromInput(parseSaleInput(invoice), { createdById: "user-1" });
    const sale = store.create("FinanceSale", rows.sale, {
      userId: "user-1",
      serverPayload: { lines: rows.lines },
    });
    for (const line of rows.lines) store.create("FinanceSaleLine", line, { userId: "user-1" });
    store.create("FinanceClearance", rows.clearance, { userId: "user-1" });

    assert.equal(store.pendingCount(), 4, "one sale, two lines and one claim");
    assert.equal(store.get("FinanceSale", String(sale.id))?.status, "SUBMITTED");
    assert.equal(
      store.list("FinanceSaleLine", { where: { saleId: String(sale.id) } }).length,
      2,
    );
    assert.equal(store.get("FinanceClearance", `fc-${String(sale.id)}`)?.status, "PENDING");

    // The invoice is created on the server from the payload, so its lines must
    // travel with the operation (they are not a local column).
    const saleOperation = store
      .listOutbox({ limit: 10 })
      .find((operation) => operation.resource === "FinanceSale");
    const payload = saleOperation?.payload as { lines?: Array<{ id?: string }> } | undefined;
    assert.equal(payload?.lines?.length, 2);
    assert.deepEqual(
      payload?.lines?.map((line) => line.id),
      rows.lines.map((line) => line.id),
    );
  } finally {
    db.close();
  }
});

test("a payment carries the same idempotency key as the server", () => {
  const parsed = parseSalePaymentInput({
    saleId: "sale-1234",
    amount: "250000.456",
    paidAt: "2026-12-02",
    method: "MOBILE_MONEY",
    reference: "  MPESA-1 ",
  });
  assert.equal(parsed.amount, 250000.46, "amounts are rounded to two decimals");
  assert.equal(parsed.reference, "MPESA-1");

  const rows = salePaymentRowsFromInput(parsed, { userId: "user-1", customerName: "North Mara" });
  assert.equal(rows.payment.status, "PENDING");
  assert.equal(rows.payment.receivedById, "user-1");
  assert.equal(
    rows.payment.idempotencyKey,
    salePaymentKey({
      userId: "user-1",
      saleId: "sale-1234",
      amount: 250000.46,
      paidAt: "2026-12-02",
      method: "MOBILE_MONEY",
      reference: "MPESA-1",
    }),
  );
  assert.equal(rows.clearance.id, `fc-${String(rows.payment.id)}`);
  assert.equal(rows.clearance.sourceType, "sale_payment");

  try {
    parseSalePaymentInput({ saleId: "sale-1234", amount: 0, paidAt: "nope", method: "BITCOIN" });
    assert.fail("expected validation to fail");
  } catch (error) {
    assert.ok(error instanceof SaleWriteError);
    assert.ok(error.fieldErrors.amount);
    assert.ok(error.fieldErrors.paidAt);
    assert.ok(error.fieldErrors.method);
  }
  assert.throws(() => parseSalePaymentInput({ saleId: "x", amount: 5, paidAt: "2026-12-02" }), SaleWriteError);
});
