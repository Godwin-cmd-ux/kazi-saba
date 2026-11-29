import assert from "node:assert/strict";
import { test } from "node:test";
import type { Prisma } from "@prisma/client";
import { applyClearedSource, applyRejectedSource, ClearanceSourceError } from "@/lib/finance/clearance-workflows";
import { stockSnapshot } from "@/lib/chemicals/ledger";
import { poMatchSnapshot } from "@/lib/procurement/match";

function paymentDatabase(status = "PENDING", otherPending = 100) {
  const calls = { aggregate: 0, paymentUpdate: 0, saleUpdate: 0, ledger: 0 };
  const payment = {
    id: "payment-1",
    saleId: "sale-1",
    amount: "500",
    status,
    paidAt: new Date("2026-11-28T10:00:00.000Z"),
    sale: {
      id: "sale-1",
      status: "POSTED",
      customerName: "Test Customer",
      paidAmount: "200",
      total: "1000",
    },
  };
  const db = {
    salePayment: {
      findUnique: async () => payment,
      aggregate: async () => {
        calls.aggregate += 1;
        return { _sum: { amount: otherPending } };
      },
      updateMany: async () => {
        calls.paymentUpdate += 1;
        return { count: 1 };
      },
    },
    financeSale: {
      update: async ({ data }: { data: { paidAmount: string } }) => {
        calls.saleUpdate += 1;
        return data;
      },
    },
    financeLedgerEntry: {
      upsert: async ({ create }: { create: { amount: string } }) => {
        calls.ledger += 1;
        return create;
      },
    },
  } as unknown as Prisma.TransactionClient;
  return { db, calls };
}

test("clearing a pending sale payment posts only the available amount", async () => {
  const { db, calls } = paymentDatabase();

  await applyClearedSource(db, "sale_payment", "payment-1", "approver-1");

  assert.deepEqual(calls, { aggregate: 1, paymentUpdate: 1, saleUpdate: 1, ledger: 1 });
});

test("other pending payments prevent a clearance from overpaying the invoice", async () => {
  const { db, calls } = paymentDatabase("PENDING", 400);

  await assert.rejects(applyClearedSource(db, "sale_payment", "payment-1", "approver-1"), ClearanceSourceError);
  assert.deepEqual(calls, { aggregate: 1, paymentUpdate: 0, saleUpdate: 0, ledger: 0 });
});

test("an already posted payment is not posted twice", async () => {
  const { db, calls } = paymentDatabase("POSTED");

  await applyClearedSource(db, "sale_payment", "payment-1", "approver-1");

  assert.deepEqual(calls, { aggregate: 0, paymentUpdate: 0, saleUpdate: 0, ledger: 0 });
});

function goldSaleDatabase(available: number, reserved = 0) {
  const calls = { saleUpdate: 0, movement: 0, ledger: 0 };
  const sale = {
    id: "gold-sale-1",
    saleDate: new Date("2026-11-28"),
    locationId: "location-1",
    buyerName: "Gold Buyer",
    grossWeight: "2",
    fineWeight: "1.5",
    purity: "0.75",
    totalTzs: "500000",
    status: "SUBMITTED",
  };
  const db = {
    location: {
      update: async () => ({}),
    },
    goldSale: {
      findUnique: async () => sale,
      groupBy: async ({ where }: { where?: { id?: { not?: string } } }) =>
        reserved > 0 && (!where?.id || where.id.not === sale.id)
          ? [{ locationId: sale.locationId, _sum: { fineWeight: reserved } }]
          : [],
      updateMany: async () => {
        calls.saleUpdate += 1;
        return { count: 1 };
      },
    },
    goldMovement: {
      groupBy: async () => [{ locationId: "location-1", type: "RECEIPT", _sum: { fineWeight: available, grossWeight: available } }],
      create: async () => {
        calls.movement += 1;
      },
    },
    financeLedgerEntry: {
      upsert: async () => {
        calls.ledger += 1;
      },
    },
  } as unknown as Prisma.TransactionClient;
  return { db, calls };
}

test("clearing a Gold sale posts one stock movement and one ledger entry", async () => {
  const { db, calls } = goldSaleDatabase(2);

  await applyClearedSource(db, "gold_sale", "gold-sale-1", "approver-1");

  assert.deepEqual(calls, { saleUpdate: 1, movement: 1, ledger: 1 });
});

test("Gold sale clearance fails without sufficient stock", async () => {
  const { db, calls } = goldSaleDatabase(1);

  await assert.rejects(applyClearedSource(db, "gold_sale", "gold-sale-1", "approver-1"), ClearanceSourceError);
  assert.deepEqual(calls, { saleUpdate: 0, movement: 0, ledger: 0 });
});

test("Gold sale clearance preserves stock reserved by other pending sales", async () => {
  const { db, calls } = goldSaleDatabase(2, 1);

  await assert.rejects(applyClearedSource(db, "gold_sale", "gold-sale-1", "approver-1"), ClearanceSourceError);
  assert.deepEqual(calls, { saleUpdate: 0, movement: 0, ledger: 0 });
});

function chemicalSaleDatabase(balance: number, reserved = 2) {
  const calls = { saleUpdate: 0, movementLookup: 0, movement: 0, invoiceUpdate: 0, ledger: 0 };
  const ledgerCreates: Array<{ sourceType: string; sourceId: string; amount: string }> = [];
  const sale = {
    id: "chemical-sale-1",
    saleDate: new Date("2026-11-28"),
    batchId: "batch-1",
    chemicalId: "chemical-1",
    quantity: "2",
    unitPriceTzs: "1500",
    customerName: "Chemical Buyer",
    status: "SUBMITTED",
    batch: { chemicalId: "chemical-1", chemical: { code: "CHEM-1", name: "Test Chemical" } },
  };
  const db = {
    chemicalSale: {
      findUnique: async () => sale,
      groupBy: async () => sale.status === "SUBMITTED" ? [{ batchId: sale.batchId, _sum: { quantity: reserved } }] : [],
      updateMany: async ({ data }: { data: { status: string } }) => {
        calls.saleUpdate += 1;
        sale.status = data.status;
        return { count: 1 };
      },
    },
    financeSale: {
      findUnique: async () => ({ id: "invoice-1", status: "SUBMITTED", total: "3000" }),
      updateMany: async () => {
        calls.invoiceUpdate += 1;
        return { count: 1 };
      },
    },
    chemicalMovement: {
      groupBy: async () => [{ batchId: sale.batchId, type: "RECEIPT", _sum: { quantity: balance } }],
      findFirst: async () => {
        calls.movementLookup += 1;
        return null;
      },
      create: async () => {
        calls.movement += 1;
      },
    },
    chemicalIssueLine: {
      groupBy: async () => [],
    },
    financeLedgerEntry: {
      upsert: async ({ create }: { create: { sourceType: string; sourceId: string; amount: string } }) => {
        calls.ledger += 1;
        ledgerCreates.push(create);
        return create;
      },
    },
  } as unknown as Prisma.TransactionClient;
  return { db, calls, sale, ledgerCreates };
}

test("clearing a chemical sale posts one stock movement and one idempotent Sales entry", async () => {
  const { db, calls, sale, ledgerCreates } = chemicalSaleDatabase(10, 5);

  await applyClearedSource(db, "chemical_sale", sale.id, "approver-1");
  await applyClearedSource(db, "chemical_sale", sale.id, "approver-1");

  assert.deepEqual(calls, { saleUpdate: 1, movementLookup: 1, movement: 1, invoiceUpdate: 1, ledger: 1 });
  assert.equal(ledgerCreates[0]?.sourceType, "chemical_sale");
  assert.equal(ledgerCreates[0]?.sourceId, sale.id);
  assert.equal(ledgerCreates[0]?.amount, "3000");
});

test("chemical sale clearance preserves stock reserved by other pending sales", async () => {
  const { db, calls, sale } = chemicalSaleDatabase(2, 3);

  await assert.rejects(applyClearedSource(db, "chemical_sale", sale.id, "approver-1"), ClearanceSourceError);
  assert.deepEqual(calls, { saleUpdate: 0, movementLookup: 0, movement: 0, invoiceUpdate: 0, ledger: 0 });
});

test("rejecting a chemical sale releases its reservation without stock or ledger effects", async () => {
  const { db, calls, sale } = chemicalSaleDatabase(10, 2);
  const before = await stockSnapshot(db, [sale.batchId]);
  assert.equal(before.reservations.get(sale.batchId), 2);

  await applyRejectedSource(db, "chemical_sale", sale.id, "approver-1", "Not approved");

  const after = await stockSnapshot(db, [sale.batchId]);
  assert.equal(after.reservations.get(sale.batchId) ?? 0, 0);
  assert.equal(calls.movement, 0);
  assert.equal(calls.ledger, 0);
  assert.equal(calls.invoiceUpdate, 1);
});

test("clearing an invoice posts no cash entry before collection", async () => {
  let ledgerWrites = 0;
  const db = {
    financeSale: {
      findUnique: async () => ({ id: "sale-1", sourceType: null, status: "SUBMITTED" }),
      updateMany: async () => ({ count: 1 }),
    },
    financeLedgerEntry: {
      upsert: async () => {
        ledgerWrites += 1;
      },
    },
  } as unknown as Prisma.TransactionClient;

  await applyClearedSource(db, "finance_sale", "sale-1", "approver-1");

  assert.equal(ledgerWrites, 0);
});

function supplierInvoiceDatabase(otherInvoiced: number) {
  const calls = { invoiceUpdate: 0 };
  const db = {
    supplierInvoice: {
      findUnique: async () => ({ id: "invoice-1", poId: "po-1", amount: "600", status: "SUBMITTED" }),
      updateMany: async () => {
        calls.invoiceUpdate += 1;
        return { count: 1 };
      },
    },
    purchaseOrder: {
      findUnique: async () => ({
        status: "APPROVED",
        total: "1000",
        invoices: [
          { amount: "600", status: "SUBMITTED" },
          ...(otherInvoiced > 0 ? [{ amount: otherInvoiced, status: "SUBMITTED" }] : []),
        ],
      }),
    },
    goodsReceiptLine: {
      findMany: async () => [{ quantity: "1", poLine: { unitPrice: "1000" } }],
    },
  } as unknown as Prisma.TransactionClient;
  return { db, calls };
}

test("supplier invoice clearance rejects invoices exceeding received value in aggregate", async () => {
  const { db, calls } = supplierInvoiceDatabase(600);

  await assert.rejects(applyClearedSource(db, "supplier_invoice", "invoice-1", "approver-1"), ClearanceSourceError);
  assert.deepEqual(calls, { invoiceUpdate: 0 });
});

test("supplier invoice clearance approves a matched invoice", async () => {
  const { db, calls } = supplierInvoiceDatabase(0);
  const snapshot = await poMatchSnapshot(db, "po-1");
  assert.deepEqual(snapshot, {
    status: "APPROVED",
    poTotal: 1000,
    receivedValue: 1000,
    invoicedSoFar: 600,
    available: 400,
    hasPostedReceipt: true,
  });

  await applyClearedSource(db, "supplier_invoice", "invoice-1", "approver-1");

  assert.deepEqual(calls, { invoiceUpdate: 1 });
});

function debtDatabase(type: "ADVANCE" | "REPAYMENT", amount = 500, approvedOutstanding = 1_000) {
  const transaction = {
    id: "debt-1",
    accountId: "miner-1",
    account: { id: "miner-1", name: "Test Miner" },
    type,
    amount: String(amount),
    status: "PENDING",
    transactionDate: new Date("2026-11-28T00:00:00.000Z"),
  };
  const calls = { update: 0, accountUpdate: 0, ledger: 0 };
  const ledgerCreates: Array<{ direction: string; category: string; amount: string; sourceId: string }> = [];
  const db = {
    debtTransaction: {
      findUnique: async () => transaction,
      groupBy: async ({ where }: { where: { status: string } }) =>
        where.status === "APPROVED"
          ? [{ accountId: transaction.accountId, type: "ADVANCE", _sum: { amount: String(approvedOutstanding) } }]
          : [],
      updateMany: async ({ data }: { data: { status: string; decidedById: string } }) => {
        calls.update += 1;
        transaction.status = data.status;
        return { count: 1 };
      },
    },
    debtorAccount: { update: async () => { calls.accountUpdate += 1; } },
    financeLedgerEntry: {
      upsert: async ({ create }: { create: { direction: string; category: string; amount: string; sourceId: string } }) => {
        calls.ledger += 1;
        ledgerCreates.push(create);
        return create;
      },
    },
  } as unknown as Prisma.TransactionClient;
  return { db, calls, transaction, ledgerCreates };
}

test("clearing a miner advance approves it and posts one outflow ledger entry", async () => {
  const { db, calls, transaction, ledgerCreates } = debtDatabase("ADVANCE", 500);

  await applyClearedSource(db, "debt_transaction", transaction.id, "approver-1");

  assert.equal(transaction.status, "APPROVED");
  assert.deepEqual(calls, { update: 1, accountUpdate: 0, ledger: 1 });
  assert.equal(ledgerCreates.length, 1);
  assert.equal(ledgerCreates[0]?.direction, "OUTFLOW");
  assert.equal(ledgerCreates[0]?.category, "MINER_ADVANCE");
  assert.equal(ledgerCreates[0]?.amount, "500");
  assert.equal(ledgerCreates[0]?.sourceId, "debt-1");
});

test("clearing a miner repayment validates capacity and posts one inflow ledger entry", async () => {
  const { db, calls, transaction, ledgerCreates } = debtDatabase("REPAYMENT", 500);

  await applyClearedSource(db, "debt_transaction", transaction.id, "approver-1");

  assert.equal(transaction.status, "APPROVED");
  assert.deepEqual(calls, { update: 1, accountUpdate: 1, ledger: 1 });
  assert.equal(ledgerCreates.length, 1);
  assert.equal(ledgerCreates[0]?.direction, "INFLOW");
  assert.equal(ledgerCreates[0]?.category, "MINER_REPAYMENT");
  assert.equal(ledgerCreates[0]?.amount, "500");
  assert.equal(ledgerCreates[0]?.sourceId, "debt-1");
});

test("miner repayment clearance fails when it exceeds outstanding without posting", async () => {
  const { db, calls, transaction } = debtDatabase("REPAYMENT", 1_500, 1_000);

  await assert.rejects(applyClearedSource(db, "debt_transaction", transaction.id, "approver-1"), ClearanceSourceError);
  assert.equal(transaction.status, "PENDING");
  assert.deepEqual(calls, { update: 0, accountUpdate: 1, ledger: 0 });
});
