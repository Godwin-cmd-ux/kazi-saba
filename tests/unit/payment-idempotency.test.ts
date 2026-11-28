import assert from "node:assert/strict";
import { test } from "node:test";
import { salePaymentIdempotencyKey } from "@/lib/finance/idempotency";

const payment = {
  userId: "user-1",
  saleId: "sale-1",
  amount: 1250.5,
  paidAt: new Date("2026-11-28T15:30:00.000Z"),
  method: "BANK_TRANSFER",
  reference: "BANK-991",
};

test("sale payment idempotency is stable regardless of time of day", () => {
  assert.equal(
    salePaymentIdempotencyKey(payment),
    salePaymentIdempotencyKey({ ...payment, paidAt: new Date("2026-11-28T08:00:00.000Z") }),
  );
});

test("sale payment idempotency changes with every business dimension", () => {
  const changes = [
    { userId: "user-2" },
    { saleId: "sale-2" },
    { amount: 1250.51 },
    { paidAt: new Date("2026-11-29T15:30:00.000Z") },
    { method: "CASH" },
    { reference: "BANK-992" },
    { reference: null },
  ];

  for (const change of changes) {
    assert.notEqual(
      salePaymentIdempotencyKey({ ...payment, ...change }),
      salePaymentIdempotencyKey(payment),
    );
  }
});

test("sale payment idempotency treats an absent reference like an empty reference", () => {
  assert.equal(
    salePaymentIdempotencyKey({ ...payment, reference: undefined }),
    salePaymentIdempotencyKey({ ...payment, reference: "" }),
  );
});
