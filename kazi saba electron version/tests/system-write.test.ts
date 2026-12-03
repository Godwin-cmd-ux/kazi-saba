import assert from "node:assert/strict";
import test from "node:test";
import {
  SystemWriteError,
  isAssignableRoleKey,
  parseSystemRoleInput,
  parseSystemUserInput,
  roleAssignmentFailure,
  violatesSuperAdminExclusivity,
} from "../src/desktop/system-write.js";

const userId = "usr-aaaaaaaa-1111";
const roleId = "rol-bbbbbbbb-2222";
const permissionId = "prm-cccccccc-3333";

test("account input is normalised and validated", () => {
  const parsed = parseSystemUserInput({
    id: userId,
    fullName: "  Amina Hassan  ",
    email: "  Amina@Example.COM ",
    phone: " 0712 345 678 ",
    employeeNumber: " KS-001 ",
    status: "ACTIVE",
    roleIds: [roleId, roleId],
  });
  assert.equal(parsed.fullName, "Amina Hassan");
  assert.equal(parsed.email, "amina@example.com");
  assert.equal(parsed.phone, "0712 345 678");
  assert.deepEqual(parsed.roleIds, [roleId]);
});

test("over-long values are rejected rather than truncated", () => {
  assert.throws(
    () =>
      parseSystemUserInput({
        id: userId,
        fullName: "A".repeat(121),
        email: "amina@example.com",
        status: "ACTIVE",
        roleIds: [roleId],
      }),
    (error: unknown) => {
      assert.ok(error instanceof SystemWriteError);
      assert.deepEqual(Object.keys(error.fieldErrors), ["fullName"]);
      return true;
    },
  );
  assert.throws(
    () =>
      parseSystemRoleInput(
        { key: "finance_lead", name: "Finance Lead", nameSw: "Mkuu", description: "x".repeat(401), permissionIds: [permissionId] },
        "create",
      ),
    SystemWriteError,
  );
});

test("account input rejects a missing role, a bad email and an unknown status", () => {
  assert.throws(
    () =>
      parseSystemUserInput({
        id: userId,
        fullName: "Amina Hassan",
        email: "not-an-email",
        status: "DELETED",
        roleIds: [],
      }),
    (error: unknown) => {
      assert.ok(error instanceof SystemWriteError);
      assert.deepEqual(Object.keys(error.fieldErrors).sort(), ["email", "roleIds", "status"]);
      return true;
    },
  );
});

test("the email rule matches the website's zod validator", () => {
  const base = {
    id: userId,
    fullName: "Amina Hassan",
    status: "ACTIVE" as const,
    roleIds: [roleId],
  };
  assert.equal(parseSystemUserInput({ ...base, email: "amina.hassan@kazisaba.co.tz" }).email, "amina.hassan@kazisaba.co.tz");
  for (const email of ["a@b.c", "user..x@example.com", ".user@example.com", "user@example", "user@-bad.com"]) {
    assert.throws(() => parseSystemUserInput({ ...base, email }), SystemWriteError, email);
  }
});

test("super administrator cannot be combined with another role profile", () => {
  assert.equal(violatesSuperAdminExclusivity(["super_admin"]), false);
  assert.equal(violatesSuperAdminExclusivity(["super_admin", "finance_officer"]), true);
  assert.equal(violatesSuperAdminExclusivity(["hr_officer", "finance_officer"]), false);
});

test("only a super administrator may hand out the super administrator role", () => {
  const failure = roleAssignmentFailure({
    actorIsSuperAdmin: false,
    targetIsSuperAdmin: false,
    nextIsSuperAdmin: true,
    actorUserId: "usr-actor-0000",
    targetUserId: userId,
    targetStatus: "ACTIVE",
    nextStatus: "ACTIVE",
    rolesChanged: true,
    activeSuperAdmins: 2,
  });
  assert.match(String(failure), /Only a Super Administrator/);
});

test("an account cannot change its own roles or suspend itself", () => {
  const base = {
    actorIsSuperAdmin: true,
    targetIsSuperAdmin: true,
    nextIsSuperAdmin: true,
    actorUserId: userId,
    targetUserId: userId,
    targetStatus: "ACTIVE" as const,
    nextStatus: "ACTIVE" as const,
    rolesChanged: false,
    activeSuperAdmins: 3,
  };
  assert.match(String(roleAssignmentFailure({ ...base, rolesChanged: true })), /your own roles/);
  assert.match(
    String(roleAssignmentFailure({ ...base, nextStatus: "SUSPENDED" as const })),
    /suspend your own account/,
  );
  assert.equal(roleAssignmentFailure(base), null);
});

test("the last active super administrator cannot be removed or suspended", () => {
  const base = {
    actorIsSuperAdmin: true,
    targetIsSuperAdmin: true,
    nextIsSuperAdmin: true,
    actorUserId: "usr-actor-0000",
    targetUserId: userId,
    targetStatus: "ACTIVE" as const,
    nextStatus: "ACTIVE" as const,
    rolesChanged: true,
    activeSuperAdmins: 1,
  };
  assert.match(String(roleAssignmentFailure({ ...base, nextIsSuperAdmin: false })), /must remain/);
  assert.match(
    String(roleAssignmentFailure({ ...base, nextStatus: "SUSPENDED" as const })),
    /must remain/,
  );
  // A second administrator may be edited normally.
  assert.equal(roleAssignmentFailure({ ...base, activeSuperAdmins: 2, nextIsSuperAdmin: false }), null);
  // An already suspended administrator does not count as the last active one,
  // which is exactly how the website's transactional guard behaves.
  assert.equal(
    roleAssignmentFailure({ ...base, targetStatus: "SUSPENDED", nextIsSuperAdmin: false }),
    null,
  );
});

test("only the seven assignable role profiles can be granted", () => {
  for (const key of [
    "super_admin",
    "management_officer",
    "engineering_officer",
    "finance_officer",
    "chemical_store_officer",
    "procurement_officer",
    "gold_dealing_officer",
  ]) {
    assert.equal(isAssignableRoleKey(key), true, key);
  }
  for (const key of ["hr_officer", "hr_manager", "company_admin", "auditor"]) {
    assert.equal(isAssignableRoleKey(key), false, key);
  }
});

test("role profiles require a key on create and permission on both modes", () => {
  const created = parseSystemRoleInput(
    { key: "finance_lead", name: "Finance Lead", nameSw: "Mkuu wa Fedha", permissionIds: [permissionId] },
    "create",
  );
  assert.equal(created.key, "finance_lead");
  assert.deepEqual(created.permissionIds, [permissionId]);

  assert.throws(
    () => parseSystemRoleInput({ key: "Bad Key", name: "X", nameSw: "Y" }, "create"),
    (error: unknown) => {
      assert.ok(error instanceof SystemWriteError);
      assert.deepEqual(Object.keys(error.fieldErrors).sort(), ["key", "name", "nameSw", "permissionIds"]);
      return true;
    },
  );

  assert.throws(
    () => parseSystemRoleInput({ id: roleId, name: "Finance Lead", nameSw: "Mkuu", permissionIds: [] }, "update"),
    (error: unknown) => {
      assert.ok(error instanceof SystemWriteError);
      assert.deepEqual(Object.keys(error.fieldErrors), ["permissionIds"]);
      return true;
    },
  );
});
