import assert from "node:assert/strict";
import { test } from "node:test";
import {
  actualSalaryAdvanceOutstanding,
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
