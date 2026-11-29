import assert from "node:assert/strict";
import { test } from "node:test";
import {
  actualSalaryAdvanceOutstanding,
  canManageUnapprovedDebtTransaction,
  superAdminOnly,
} from "@/lib/finance/visibility";

test("operational roles never invoke Super-Administrator-only queries", () => {
  const operationalRoles = [
    [],
    ["finance_officer"],
    ["gold_dealing_officer"],
    ["finance_officer", "gold_dealing_officer", "management_officer"],
    ["legacy_finance_role"],
  ];

  for (const roleKeys of operationalRoles) {
    let queryCalls = 0;
    const result = superAdminOnly(roleKeys, () => {
      queryCalls += 1;
      return { restrictedBalance: 125_000 };
    });

    assert.equal(result, null);
    assert.equal(queryCalls, 0);
  }
});

test("Super Administrator receives synchronous and asynchronous query results", async () => {
  const syncResult = superAdminOnly(["super_admin"], () => ({ restrictedBalance: 125_000 }));
  assert.deepEqual(syncResult, { restrictedBalance: 125_000 });

  const asyncResult = await superAdminOnly(["super_admin"], async () => ({
    restrictedBalance: 250_000,
  }));
  assert.deepEqual(asyncResult, { restrictedBalance: 250_000 });
});

test("salary outstanding uses paid balances rather than requested amounts", () => {
  for (const status of ["PENDING", "APPROVED", "REJECTED"]) {
    assert.equal(actualSalaryAdvanceOutstanding(status, 500_000), 0);
  }

  assert.equal(actualSalaryAdvanceOutstanding("PAID", 125_000), 125_000);
  assert.equal(actualSalaryAdvanceOutstanding("CLOSED", 0), 0);
  assert.equal(actualSalaryAdvanceOutstanding("PAID", -10), 0);
  assert.equal(actualSalaryAdvanceOutstanding("PAID", undefined), 0);
});

test("miner creators can amend pending or rejected transactions they submitted", () => {
  const user = { id: "creator-1", permissions: ["finance.miner_advances.create"] };
  const account = { type: "MINER" as const };

  for (const status of ["PENDING", "REJECTED"] as const) {
    assert.equal(canManageUnapprovedDebtTransaction(user, account, { createdById: user.id, status }), true);
  }
});

test("miner creators cannot amend another officer's transaction or an approved record", () => {
  const user = { id: "creator-1", permissions: ["finance.miner_advances.create"] };
  const account = { type: "MINER" as const };

  assert.equal(canManageUnapprovedDebtTransaction(user, account, { createdById: "creator-2", status: "PENDING" }), false);
  assert.equal(canManageUnapprovedDebtTransaction(user, account, { createdById: user.id, status: "APPROVED" }), false);
});

test("debt managers can amend unapproved records but never approved records", () => {
  const user = { id: "manager-1", permissions: ["finance.debts.manage"] };
  const account = { type: "MINER" as const };

  assert.equal(canManageUnapprovedDebtTransaction(user, account, { createdById: "creator-1", status: "PENDING" }), true);
  assert.equal(canManageUnapprovedDebtTransaction(user, account, { createdById: "creator-1", status: "REJECTED" }), true);
  assert.equal(canManageUnapprovedDebtTransaction(user, account, { createdById: "creator-1", status: "APPROVED" }), false);
});
