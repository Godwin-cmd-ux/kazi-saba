import assert from "node:assert/strict";
import { test } from "node:test";
import type { Prisma } from "@prisma/client";
import { batchReservations, movementDelta } from "@/lib/chemicals/ledger";

test("chemical reservations include pending issues and submitted sales", async () => {
  const issueCalls: unknown[] = [];
  const saleCalls: unknown[] = [];
  const db = {
    chemicalIssueLine: {
      groupBy: async (args: unknown) => {
        issueCalls.push(args);
        return [
          { batchId: "batch-1", _sum: { quantity: 4.5 } },
          { batchId: "batch-2", _sum: { quantity: null } },
        ];
      },
    },
    chemicalSale: {
      groupBy: async (args: unknown) => {
        saleCalls.push(args);
        return [
          { batchId: "batch-1", _sum: { quantity: 2.25 } },
          { batchId: "batch-3", _sum: { quantity: 8 } },
        ];
      },
    },
  } as unknown as Prisma.TransactionClient;
  const batchIds = ["batch-1", "batch-2", "batch-3"];

  assert.deepEqual(
    await batchReservations(db, batchIds),
    new Map([
      ["batch-1", 6.75],
      ["batch-2", 0],
      ["batch-3", 8],
    ]),
  );
  assert.deepEqual(issueCalls, [
    {
      by: ["batchId"],
      where: { batchId: { in: batchIds }, issue: { status: "PENDING" } },
      _sum: { quantity: true },
    },
  ]);
  assert.deepEqual(saleCalls, [
    {
      by: ["batchId"],
      where: { batchId: { in: batchIds }, status: "SUBMITTED" },
      _sum: { quantity: true },
    },
  ]);
});

test("chemical reservations skip queries for an empty batch selection", async () => {
  let calls = 0;
  const db = {
    chemicalIssueLine: {
      groupBy: async () => {
        calls += 1;
        return [];
      },
    },
    chemicalSale: {
      groupBy: async () => {
        calls += 1;
        return [];
      },
    },
  } as unknown as Prisma.TransactionClient;

  assert.deepEqual(await batchReservations(db, []), new Map());
  assert.equal(calls, 0);
});

test("chemical stock movements use signed quantities", () => {
  assert.equal(movementDelta("RECEIPT", 10), 10);
  assert.equal(movementDelta("ADJUSTMENT_POSITIVE", 3), 3);
  assert.equal(movementDelta("ISSUE", 4), -4);
  assert.equal(movementDelta("SALE", 2.5), -2.5);
  assert.equal(movementDelta("ADJUSTMENT_NEGATIVE", 1), -1);
});
