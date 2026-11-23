import assert from "node:assert/strict";
import { test } from "node:test";
import { canAccessDepartment, hasAnyPermission, hasPermission } from "@/lib/rbac";

const user = { permissions: ["finance.sales.view", "system.backups.view"] };

test("hasPermission checks exact membership", () => {
  assert.equal(hasPermission(user, "finance.sales.view"), true);
  assert.equal(hasPermission(user, "finance.sales.create"), false);
});

test("hasAnyPermission matches at least one key", () => {
  assert.equal(hasAnyPermission(user, ["finance.sales.create", "system.backups.view"]), true);
  assert.equal(hasAnyPermission(user, ["gold.purchases.view", "audit.view"]), false);
  assert.equal(hasAnyPermission(user, []), false);
});

test("department gates use their permission sets", () => {
  assert.equal(canAccessDepartment(user, "FIN"), true);
  assert.equal(canAccessDepartment(user, "GOLD"), false);
  assert.equal(canAccessDepartment({ permissions: [] }, "MGMT"), false);
});
