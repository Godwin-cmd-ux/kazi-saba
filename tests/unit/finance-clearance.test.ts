import assert from "node:assert/strict";
import { test } from "node:test";
import type { Prisma } from "@prisma/client";
import type { SessionUser } from "@/lib/auth/session";
import { canDecideClearance, ensureFinanceClearance } from "@/lib/finance/clearance";
import { roundMoney } from "@/lib/finance/format";
import { decisionReturnPath } from "@/lib/system/approvals";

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

test("debt amounts round to cents before the minimum-value check", () => {
  assert.equal(roundMoney(0.001), 0);
  assert.equal(roundMoney(0.004), 0);
  assert.equal(roundMoney(0.014), 0.01);
  assert.equal(roundMoney(1234.567), 1234.57);
});

test("central approval decisions accept only the internal queue return path", () => {
  const formData = (returnTo: string) => {
    const form = new FormData();
    form.set("returnTo", returnTo);
    return form;
  };

  assert.equal(decisionReturnPath(formData("/system/approvals")), "/system/approvals?saved=1");
  assert.equal(decisionReturnPath(formData("https://example.com")), null);
  assert.equal(decisionReturnPath(formData("/finance/clearance")), null);
  assert.equal(decisionReturnPath(new FormData()), null);
});

test("finance clearance allows Super Administrators to decide their own requests", () => {
  const user = {
    id: "officer-1",
    permissions: ["finance.clearance.act"],
    roles: [{ key: "super_admin" }],
  } as SessionUser;
  const regularOfficer = {
    ...user,
    roles: [{ key: "finance_officer" }],
  } as SessionUser;

  assert.equal(canDecideClearance(user, "officer-1"), true);
  assert.equal(canDecideClearance(user, "officer-2"), true);
  assert.equal(canDecideClearance(regularOfficer, "officer-1"), false);
  assert.equal(canDecideClearance(regularOfficer, "officer-2"), true);
  assert.equal(canDecideClearance({ ...user, permissions: [] }, "officer-2"), false);
});
