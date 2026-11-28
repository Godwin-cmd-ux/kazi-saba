import assert from "node:assert/strict";
import { test } from "node:test";
import type { Prisma } from "@prisma/client";
import { ensureFinanceClearance } from "@/lib/finance/clearance";

const request = {
  sourceType: "expense",
  sourceId: "expense-1",
  departmentCode: "FIN",
  description: "Office supplies",
  amount: 125_000,
  requestedById: "user-1",
};

test("a new money source creates a clearance request and history event", async () => {
  const created = { id: "clearance-1", ...request };
  const writes: Array<{ operation: string; data: unknown }> = [];
  const db = {
    financeClearance: {
      findUnique: async () => null,
      create: async ({ data }: { data: unknown }) => {
        writes.push({ operation: "create", data });
        return created;
      },
    },
    financeClearanceEvent: {
      create: async ({ data }: { data: unknown }) => {
        writes.push({ operation: "event", data });
        return data;
      },
    },
  } as unknown as Prisma.TransactionClient;

  assert.equal(await ensureFinanceClearance(db, request), created);
  assert.deepEqual(writes, [
    { operation: "create", data: request },
    {
      operation: "event",
      data: { clearanceId: "clearance-1", actorId: "user-1", action: "REQUESTED" },
    },
  ]);
});

test("resubmission assigns the latest requester so they cannot approve their own request", async () => {
  const existing = {
    id: "clearance-1",
    ...request,
    amount: 100_000,
    status: "REJECTED",
    decidedById: "approver-1",
  };
  const updates: unknown[] = [];
  const events: unknown[] = [];
  const db = {
    financeClearance: {
      findUnique: async () => existing,
      update: async ({ data }: { data: unknown }) => {
        updates.push(data);
        return { ...existing, ...(data as object) };
      },
    },
    financeClearanceEvent: {
      create: async ({ data }: { data: unknown }) => {
        events.push(data);
        return data;
      },
    },
  } as unknown as Prisma.TransactionClient;

  const result = await ensureFinanceClearance(db, { ...request, requestedById: "user-2" });

  assert.equal(result.status, "PENDING");
  assert.equal(result.requestedById, "user-2");
  assert.deepEqual(updates, [
    {
      departmentCode: "FIN",
      description: "Office supplies",
      amount: 125_000,
      requestedById: "user-2",
      status: "PENDING",
      decidedById: null,
      decidedAt: null,
      decisionNote: null,
    },
  ]);
  assert.deepEqual(events, [
    {
      clearanceId: "clearance-1",
      actorId: "user-2",
      action: "AMOUNT_CHANGED",
      note: "Amount changed to 125000",
    },
  ]);
});

test("a changed source invalidates an unchanged cleared amount", async () => {
  const existing = { id: "clearance-1", ...request, status: "CLEARED", decidedById: "approver-1" };
  const events: Array<{ action: string }> = [];
  const db = {
    financeClearance: {
      findUnique: async () => existing,
      update: async ({ data }: { data: Record<string, unknown> }) => ({ ...existing, ...data }),
    },
    financeClearanceEvent: {
      create: async ({ data }: { data: { action: string } }) => {
        events.push(data);
        return data;
      },
    },
  } as unknown as Prisma.TransactionClient;

  const result = await ensureFinanceClearance(db, { ...request, forceRefresh: true });

  assert.equal(result.status, "PENDING");
  assert.equal(result.decidedById, null);
  assert.deepEqual(events, [{
    clearanceId: "clearance-1",
    actorId: "user-1",
    action: "SOURCE_CHANGED",
    note: undefined,
  }]);
});

test("an unchanged pending request is not duplicated or rewritten", async () => {
  const existing = { id: "clearance-1", ...request, status: "PENDING" };
  let writes = 0;
  const db = {
    financeClearance: {
      findUnique: async () => existing,
      create: async () => {
        writes += 1;
        return existing;
      },
      update: async () => {
        writes += 1;
        return existing;
      },
    },
    financeClearanceEvent: {
      create: async () => {
        writes += 1;
        return null;
      },
    },
  } as unknown as Prisma.TransactionClient;

  assert.equal(await ensureFinanceClearance(db, request), existing);
  assert.equal(writes, 0);
});
