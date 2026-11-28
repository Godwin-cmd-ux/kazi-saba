import assert from "node:assert/strict";
import { test } from "node:test";
import { buildNav, flattenNav } from "@/components/shell/nav-items";
import { en } from "@/i18n/en";
import {
  ASSIGNABLE_ROLE_KEYS,
  departmentKeysForRoles,
  hasSuperAdminRole,
  isAssignableRoleKey,
  violatesSuperAdminExclusivity,
} from "@/lib/roles";

test("exactly seven role profiles are assignable", () => {
  assert.equal(ASSIGNABLE_ROLE_KEYS.length, 7);
  assert.deepEqual([...ASSIGNABLE_ROLE_KEYS], [
    "super_admin",
    "management_officer",
    "engineering_officer",
    "finance_officer",
    "chemical_store_officer",
    "procurement_officer",
    "gold_dealing_officer",
  ]);
});

test("super administrator is exclusive", () => {
  assert.equal(violatesSuperAdminExclusivity(["super_admin"]), false);
  assert.equal(violatesSuperAdminExclusivity(["super_admin", "finance_officer"]), true);
  assert.equal(violatesSuperAdminExclusivity(["management_officer", "finance_officer"]), false);
  assert.equal(
    violatesSuperAdminExclusivity([
      "management_officer",
      "engineering_officer",
      "finance_officer",
      "chemical_store_officer",
      "procurement_officer",
      "gold_dealing_officer",
    ]),
    false,
  );
});

test("departmental roles map to their existing sidebar module", () => {
  assert.deepEqual(departmentKeysForRoles(["management_officer", "finance_officer"]), [
    "management",
    "finance",
  ]);
  assert.deepEqual(departmentKeysForRoles(["super_admin"]), []);
  assert.deepEqual(
    departmentKeysForRoles([
      "engineering_officer",
      "procurement_officer",
      "gold_dealing_officer",
    ]),
    ["engineering", "procurement", "gold"],
  );
});

test("legacy roles are not assignable from user management", () => {
  assert.equal(isAssignableRoleKey("management_officer"), true);
  assert.equal(isAssignableRoleKey("hr_officer"), false);
  assert.equal(isAssignableRoleKey("company_admin"), false);
  assert.equal(hasSuperAdminRole(["super_admin"]), true);
  assert.equal(hasSuperAdminRole(["management_officer"]), false);
});

const completePermissions = [
  "management.employees.view",
  "management.performance.view",
  "management.leave.view",
  "engineering.production.view",
  "finance.sales.view",
  "chemical.inventory.view",
  "procurement.requisitions.view",
  "gold.purchases.view",
  "reports.view",
  "audit.view",
  "users.manage",
];

test("super administrator keeps the original permission-based navigation", () => {
  const original = buildNav(en, completePermissions);
  const groups = buildNav(en, completePermissions, ["super_admin"]);
  assert.deepEqual(groups, original);
  assert.deepEqual(buildNav(en, completePermissions, ["super_admin"], true), original);
  const expectedChildren: Record<string, string[]> = {
    management: [
      en.nav.employees,
      en.nav.casualWorkers,
      en.nav.contracts,
      en.nav.dailyPerformance,
    ],
    engineering: [
      en.nav.elutionPlant,
      en.nav.production,
      en.nav.safety,
      en.nav.maintenance,
      en.nav.machinery,
    ],
    finance: [
      en.nav.sales,
      en.nav.expenses,
      en.nav.minerAdvances,
      en.nav.salaryAdvances,
      en.nav.payroll,
      en.nav.debtCollection,
      en.nav.transactions,
      en.nav.clearance,
      en.nav.companyTax,
    ],
    chemicals: [
      en.nav.chemicalStock,
      en.nav.chemicalRegister,
      en.nav.receipts,
      en.nav.issues,
      en.nav.sales,
      en.nav.adjustments,
      en.nav.movements,
    ],
    procurement: [
      en.nav.suppliers,
      en.nav.requisitions,
      en.nav.rfq,
      en.nav.purchaseOrders,
      en.nav.goodsReceipts,
      en.nav.invoices,
    ],
    gold: [
      en.nav.purchases,
      en.nav.inventory,
      en.nav.transfers,
      en.nav.sales,
      en.nav.kyc,
      en.nav.register,
    ],
  };
  for (const entry of groups[0].entries.filter((item) => item.key !== "dashboard")) {
    assert.equal(entry.href, undefined);
    assert.deepEqual(entry.children?.map((child) => child.label), expectedChildren[entry.key]);
    for (const child of entry.children ?? []) {
      assert.equal(child.href, undefined);
      assert.equal(child.soon, true);
    }
  }
});

const departmentalRoles = {
  management_officer: "management",
  engineering_officer: "engineering",
  finance_officer: "finance",
  chemical_store_officer: "chemicals",
  procurement_officer: "procurement",
  gold_dealing_officer: "gold",
} as const;

test("each assignable role gets Overview and one departmental dropdown", () => {
  for (const [role, department] of Object.entries(departmentalRoles)) {
    const groups = buildNav(en, ["gold.purchases.view"], [role], true);
    assert.equal(groups.length, 1);
    assert.deepEqual(
      groups[0].entries.map((entry) => entry.key),
      ["dashboard", department],
    );
    assert.equal(groups[0].entries[0].href, "/dashboard");
  }
});

test("eligible departmental dropdowns contain each workflow link exactly once", () => {
  for (const [role, department] of Object.entries(departmentalRoles)) {
    const permissions =
      role === "management_officer"
        ? ["management.leave.view", "management.performance.view"]
        : [];
    const groups = buildNav(en, permissions, [role], true);
    const entry = groups[0].entries.find((item) => item.key === department);
    const leaveHref = permissions.includes("management.leave.view")
      ? "/management/leave"
      : "/workflows/leave";
    const performanceHref = permissions.includes("management.performance.view")
      ? "/management/performance"
      : "/workflows/performance";
    assert.equal(entry?.children?.filter((child) => child.href === leaveHref).length, 1);
    assert.equal(
      entry?.children?.filter((child) => child.href === performanceHref).length,
      1,
    );
    assert.equal(
      flattenNav(groups).filter((item) => item.href === leaveHref).length,
      1,
    );
  }
});

test("management and operational roles show Leave and Daily Performance only once", () => {
  const groups = buildNav(
    en,
    ["management.leave.view", "management.performance.view"],
    ["management_officer", "engineering_officer", "finance_officer"],
    true,
  );
  assert.deepEqual(
    groups[0].entries.map((entry) => entry.key),
    ["dashboard", "management", "engineering", "finance"],
  );
  const entries = flattenNav(groups);
  assert.equal(
    entries.filter(
      (entry) =>
        entry.href === "/management/leave" || entry.href === "/workflows/leave",
    ).length,
    1,
  );
  assert.equal(
    entries.filter(
      (entry) =>
        entry.href === "/management/performance" ||
        entry.href === "/workflows/performance",
    ).length,
    1,
  );
  assert.equal(entries.filter((entry) => entry.href === "/management/leave").length, 1);
  assert.equal(
    entries.filter((entry) => entry.href === "/management/performance").length,
    1,
  );
});

test("multi-role operational users see self-service workflows only once", () => {
  const groups = buildNav(
    en,
    [],
    ["engineering_officer", "finance_officer", "procurement_officer"],
    true,
  );
  const entries = flattenNav(groups);
  assert.equal(entries.filter((entry) => entry.href === "/workflows/leave").length, 1);
  assert.equal(
    entries.filter((entry) => entry.href === "/workflows/performance").length,
    1,
  );
});

test("self-service workflow links require employee workflow eligibility", () => {
  for (const role of Object.keys(departmentalRoles)) {
    const entries = flattenNav(buildNav(en, [], [role], false));
    assert.equal(entries.some((entry) => entry.href?.startsWith("/workflows/")), false);
  }
});

test("mixed legacy and assignable roles retain legacy navigation without duplicates", () => {
  const groups = buildNav(
    en,
    ["management.employees.view", "finance.payroll.view", "reports.view"],
    ["finance_officer", "hr_officer"],
    true,
  );
  assert.deepEqual(
    groups[0].entries.map((entry) => entry.key),
    ["dashboard", "management", "finance"],
  );
  assert.deepEqual(
    groups[1].entries.map((entry) => entry.key),
    ["reports", "notifications"],
  );
  assert.equal(
    groups[0].entries.filter((entry) => entry.key === "finance").length,
    1,
  );
});
