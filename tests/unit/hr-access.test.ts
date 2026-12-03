import assert from "node:assert/strict";
import test from "node:test";
import { canRecordForEmployee } from "@/lib/hr/access";
import type { SessionUser } from "@/lib/auth/session";

function user(permissions: string[], roleKey: string): SessionUser {
  return {
    id: "u1",
    email: "u@kazisaba.co.tz",
    fullName: "User",
    status: "ACTIVE",
    locale: "EN",
    department: null,
    position: null,
    employee: null,
    roles: [{ id: "r1", key: roleKey, name: roleKey, nameSw: roleKey }],
    permissions,
  };
}

test("a super administrator may record HR entries for any department", () => {
  const admin = user([], "super_admin");
  assert.equal(canRecordForEmployee(admin, "MGMT"), true);
  assert.equal(canRecordForEmployee(admin, "ENG"), true);
  assert.equal(canRecordForEmployee(admin, "OTHER"), true);
});

test("an unrelated role is still refused", () => {
  const gold = user(["gold.purchases.view"], "gold_officer");
  assert.equal(canRecordForEmployee(gold, "MGMT"), false);
});
