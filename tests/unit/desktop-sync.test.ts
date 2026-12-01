import assert from "node:assert/strict";
import { test } from "node:test";
import { Prisma } from "@prisma/client";
import { serializeRow, buildSelect, readableFieldNames } from "@/lib/desktop-sync/models";
import { validateWritePayload, desktopOperationsRequestSchema } from "@/lib/desktop-sync/operations";
import { recordSatisfiesPayload } from "@/lib/desktop-sync/idempotency";
import { buildDesktopSessionPayload } from "@/lib/desktop-sync/session-payload";
import {
  DESKTOP_SYNC_RESOURCES,
  canRead,
  canWrite,
  readableSelectFor,
  resourceDefinition,
  resourcesForUser,
  scopeFor,
  writableFieldsFor,
} from "@/lib/desktop-sync/resources";
import type { SessionUser } from "@/lib/auth/session";

function user(permissions: string[], roleKey = "finance_officer"): SessionUser {
  return {
    id: "user-desktop-1",
    email: "officer@kazisaba.co.tz",
    fullName: "Desktop Officer",
    status: "ACTIVE",
    locale: "EN",
    department: null,
    position: null,
    employee: null,
    roles: [{ id: "role-1", key: roleKey, name: roleKey, nameSw: roleKey }],
    permissions,
  };
}

test("a retried desktop write that already landed is a duplicate, not a conflict", () => {
  const payload = {
    fullName: "Asha Mwakyusa",
    status: "ACTIVE",
    hiredAt: new Date("2026-01-02T00:00:00.000Z"),
    basicSalaryTzs: "1200000",
  };
  const record = {
    id: "employee-1",
    fullName: "Asha Mwakyusa",
    status: "ACTIVE",
    hiredAt: "2026-01-02T00:00:00.000Z",
    basicSalaryTzs: new Prisma.Decimal("1200000"),
  };

  assert.equal(recordSatisfiesPayload(record, payload), true);
  assert.equal(recordSatisfiesPayload({ ...record, fullName: "Neema Joseph" }, payload), false);
  assert.equal(recordSatisfiesPayload({ ...record, status: "ARCHIVED" }, payload), false);
  assert.equal(recordSatisfiesPayload(null, payload), false);
});

test("the desktop registry never exposes credentials, sessions or audit data", () => {
  const names = DESKTOP_SYNC_RESOURCES.map((entry) => entry.name);
  for (const forbidden of [
    "User",
    "Session",
    "Role",
    "Permission",
    "UserRole",
    "RolePermission",
    "AuditLog",
    "BackupRecord",
    "SystemSetting",
  ]) {
    assert.ok(!names.includes(forbidden), `${forbidden} must not be replicable`);
  }
  assert.equal(new Set(names).size, names.length, "resource names must be unique");
  for (const name of names) {
    const fields = readableFieldNames(name);
    assert.ok(!fields.includes("passwordHash"), `${name} must not expose password hashes`);
  }
  const documentSelect = readableSelectFor(
    user(["management.documents.view"]),
    resourceDefinition("HrDocument")!,
  );
  assert.ok(!("storageKey" in documentSelect), "blob storage keys must never sync");
});

test("only authorized resources are advertised and served", () => {
  const finance = user(["finance.sales.view", "finance.expenses.view"]);
  const resources = resourcesForUser(finance).map((entry) => entry.name);
  assert.ok(resources.includes("FinanceSale"));
  assert.ok(resources.includes("Expense"));
  assert.ok(!resources.includes("Employee"), "no employee permission was granted");
  assert.ok(!resources.includes("FinanceLedgerEntry"), "ledger is management-only");
  assert.equal(canRead(finance, resourceDefinition("FinanceLedgerEntry")!), false);

  const superAdmin = resourcesForUser(user([], "super_admin")).map((entry) => entry.name);
  assert.ok(superAdmin.includes("FinanceLedgerEntry"));
  assert.ok(superAdmin.includes("FinanceSetting"));

  assert.deepEqual(
    resourcesForUser(user(["dashboard.view"])).map((entry) => entry.name),
    ["Department", "Position", "Location"],
    "reference data is the only general read access",
  );
});

test("sensitive salary and bank fields never reach an unauthorized snapshot", () => {
  const manager = user(["management.employees.view"]);
  const select = readableSelectFor(manager, resourceDefinition("Employee")!);
  for (const field of ["basicSalaryTzs", "salaryGrade", "bankName", "bankAccount", "nidaNumber"]) {
    assert.ok(!(field in select), `${field} must be filtered at query time`);
  }
  assert.equal(select.fullName, true);

  const hr = user(["management.employees.view", "management.sensitive.view"]);
  const privileged = readableSelectFor(hr, resourceDefinition("Employee")!);
  for (const field of ["basicSalaryTzs", "bankName", "bankAccount", "nidaNumber"]) {
    assert.ok(privileged[field], `${field} must be available to management/HR`);
  }
});

test("self-service employees are scoped to their own leave and performance records", () => {
  const employeeUser: SessionUser = {
    ...user(["dashboard.view", "workflows.leave.view", "workflows.performance.view"], "engineering_officer"),
    employee: {
      id: "employee-self",
      status: "ACTIVE",
      departmentId: "department-eng",
      department: { code: "ENG" },
    },
  };
  const leave = resourceDefinition("LeaveRequest")!;
  assert.equal(canRead(employeeUser, leave), true);
  assert.deepEqual(scopeFor(employeeUser, leave), {
    OR: [{ employeeId: "employee-self" }, { requestedById: "user-desktop-1" }],
  });
  assert.deepEqual(scopeFor(employeeUser, resourceDefinition("DailyPerformanceReport")!), {
    employeeId: "employee-self",
  });

  // A management approver sees the department-wide queue.
  const management = user(["management.leave.view"], "management_officer");
  assert.deepEqual(scopeFor(management, leave), {});

  // A login without an employee record cannot pull leave data at all.
  assert.equal(canRead(user(["workflows.leave.view"], "finance_officer"), leave), false);
});

test("desktop writes are limited to authorized master data", () => {
  const finance = user(["finance.sales.create", "finance.sales.view"], "finance_officer");
  assert.equal(canWrite(finance, resourceDefinition("Customer")!, "CREATE"), true);
  assert.equal(canWrite(finance, resourceDefinition("FinanceSale")!, "CREATE"), false);
  assert.equal(canWrite(finance, resourceDefinition("Employee")!, "UPDATE"), false);

  const engineer = user(["engineering.machinery.create"], "engineering_officer");
  assert.equal(canWrite(engineer, resourceDefinition("Machine")!, "CREATE"), true);
  assert.equal(canWrite(engineer, resourceDefinition("Machine")!, "DELETE"), true);

  const procurement = user(["procurement.suppliers.manage"], "procurement_officer");
  const supplier = resourceDefinition("Supplier")!;
  assert.equal(canWrite(procurement, supplier, "CREATE"), true);
  assert.equal(canWrite(procurement, supplier, "DELETE"), false, "suppliers are archived, not deleted");
});

test("write payloads reject unknown fields, bad enums, wrong types and missing required values", () => {
  const machine = resourceDefinition("Machine")!;
  assert.equal(validateWritePayload(machine, { code: "MC-1", name: "Mill", category: "MILL" }, "CREATE").ok, true);

  const unknown = validateWritePayload(machine, { code: "MC-1", name: "Mill", category: "MILL", passwordHash: "x" }, "CREATE");
  assert.equal(unknown.ok, false);
  assert.equal(unknown.ok === false && unknown.code, "UNKNOWN_FIELD");

  const invalidEnum = validateWritePayload(machine, { code: "MC-1", name: "Mill", category: "SPACESHIP" }, "CREATE");
  assert.equal(invalidEnum.ok, false);
  assert.equal(invalidEnum.ok === false && invalidEnum.code, "VALIDATION");

  const missing = validateWritePayload(machine, { name: "Mill" }, "CREATE");
  assert.equal(missing.ok, false);
  assert.equal(missing.ok === false && /Missing required fields/.test(missing.error), true);

  const noChange = validateWritePayload(machine, {}, "UPDATE");
  assert.equal(noChange.ok, false);

  const readOnly = validateWritePayload(resourceDefinition("FinanceSale")!, { total: 1 }, "UPDATE");
  assert.equal(readOnly.ok, false);
  assert.equal(readOnly.ok === false && readOnly.code, "READ_ONLY_RESOURCE");
});

test("write payloads convert and validate dates and decimals", () => {
  const chemical = resourceDefinition("Chemical")!;
  const valid = validateWritePayload(
    chemical,
    {
      code: "CHEM-1",
      name: "Sodium cyanide",
      baseUnit: "KG",
      reorderLevel: "25.5",
      gclaPermitExpiry: "2027-01-31T00:00:00.000Z",
      isActive: true,
    },
    "CREATE",
  );
  assert.equal(valid.ok, true, valid.ok === false ? valid.error : "");
  if (valid.ok) {
    assert.equal(valid.data.reorderLevel, "25.5");
    assert.ok(valid.data.gclaPermitExpiry instanceof Date);
    assert.equal(valid.data.isActive, true);
  }

  const badDate = validateWritePayload(
    chemical,
    { code: "CHEM-1", name: "X", baseUnit: "KG", gclaPermitExpiry: "not-a-date" },
    "CREATE",
  );
  assert.equal(badDate.ok, false);
  const badDecimal = validateWritePayload(
    chemical,
    { code: "CHEM-1", name: "X", baseUnit: "KG", reorderLevel: "twelve" },
    "CREATE",
  );
  assert.equal(badDecimal.ok, false);
});

test("cloud rows are serialized without losing decimal precision", () => {
  const row = serializeRow("Employee", {
    id: "emp-1",
    fullName: "Amina",
    hiredAt: new Date("2026-01-01T00:00:00.000Z"),
    basicSalaryTzs: new Prisma.Decimal("1234567.89"),
    dateOfBirth: null,
  });
  assert.equal(row.hiredAt, "2026-01-01T00:00:00.000Z");
  assert.equal(row.basicSalaryTzs, "1234567.89");
  assert.equal(row.dateOfBirth, null);
  assert.equal(typeof row.basicSalaryTzs, "string");
});

test("only scalar columns are requested from Prisma", () => {
  const select = buildSelect("FinanceSale");
  assert.equal(select.id, true);
  assert.equal(select.updatedAt, true);
  assert.ok(!("lines" in select), "relations are never selected");
  assert.ok(!("customer" in select));
});

test("the operations request schema enforces ids, types and batch limits", () => {
  const base = {
    id: "operation-1234",
    type: "CREATE",
    resource: "Machine",
    recordId: "machine-1234",
    payload: { code: "MC-1" },
    baseVersion: null,
  };
  assert.equal(desktopOperationsRequestSchema.safeParse({ operations: [base] }).success, true);
  assert.equal(
    desktopOperationsRequestSchema.safeParse({ operations: [{ ...base, type: "PATCH" }] }).success,
    false,
  );
  assert.equal(
    desktopOperationsRequestSchema.safeParse({ operations: [{ ...base, recordId: "no spaces allowed" }] }).success,
    false,
  );
  assert.equal(
    desktopOperationsRequestSchema.safeParse({ operations: [{ ...base, extra: true }] }).success,
    false,
  );
  assert.equal(desktopOperationsRequestSchema.safeParse({ operations: [] }).success, false);
});

test("employee writes are authorized for HR edits and never allow deletion", () => {
  const definition = resourceDefinition("Employee");
  assert.ok(definition);
  const editor = user(["management.employees.view", "management.employees.edit"]);
  const creator = user(["management.employees.view", "management.employees.create"]);
  const viewer = user(["management.employees.view"]);
  assert.equal(canWrite(creator, definition, "CREATE"), true);
  assert.equal(canWrite(creator, definition, "UPDATE"), false);
  assert.equal(canWrite(editor, definition, "CREATE"), false);
  assert.equal(canWrite(editor, definition, "UPDATE"), true);
  assert.equal(canWrite(editor, definition, "DELETE"), false);
  assert.equal(canWrite(viewer, definition, "UPDATE"), false);
  assert.ok(writableFieldsFor(definition).includes("departmentId"));
  assert.equal(writableFieldsFor(definition).includes("createdById"), false);
});

test("casual worker and contract writes require the HR workflow permissions", () => {
  const casual = resourceDefinition("CasualWorker")!;
  const assignment = resourceDefinition("CasualAssignment")!;
  const contract = resourceDefinition("EmploymentContract")!;

  const registrar = user(["management.casual_workers.view", "management.casual_workers.create"]);
  assert.equal(canWrite(registrar, casual, "CREATE"), true);
  assert.equal(canWrite(registrar, casual, "UPDATE"), true);
  assert.equal(canWrite(registrar, casual, "DELETE"), false);
  assert.equal(canWrite(registrar, assignment, "CREATE"), true);

  const viewer = user(["management.casual_workers.view"]);
  assert.equal(canWrite(viewer, casual, "CREATE"), false);
  assert.equal(canWrite(viewer, assignment, "CREATE"), false);

  const contractCreator = user(["management.contracts.view", "management.contracts.create"]);
  const renewer = user(["management.contracts.view", "management.contracts.renew"]);
  assert.equal(canWrite(contractCreator, contract, "CREATE"), true);
  assert.equal(canWrite(contractCreator, contract, "UPDATE"), false);
  assert.equal(canWrite(renewer, contract, "UPDATE"), true);
  assert.equal(canWrite(renewer, contract, "DELETE"), false);
  assert.ok(writableFieldsFor(casual).includes("dailyRate"));
  assert.ok(!writableFieldsFor(casual).includes("seq"));
  assert.ok(writableFieldsFor(contract).includes("startDate"));
});

test("casual and contract payload validation rejects bad values", () => {
  const casual = resourceDefinition("CasualWorker")!;
  const valid = validateWritePayload(
    casual,
    {
      fullName: "Juma Ally",
      phone: "+255712000111",
      departmentId: "dept-1",
      dailyRate: "25000.00",
      startDate: "2026-02-01T00:00:00.000Z",
      status: "ACTIVE",
    },
    "CREATE",
  );
  assert.equal(valid.ok, true, valid.ok === false ? valid.error : "");

  const badRate = validateWritePayload(
    casual,
    { fullName: "Juma Ally", phone: "1", departmentId: "dept-1", dailyRate: "free", startDate: "2026-02-01" },
    "CREATE",
  );
  assert.equal(badRate.ok, false);

  const contract = resourceDefinition("EmploymentContract")!;
  const badStatus = validateWritePayload(
    contract,
    { employeeId: "employee-1", version: 1, startDate: "2026-02-01", status: "PAUSED" },
    "CREATE",
  );
  assert.equal(badStatus.ok, false);
});

test("external contract writes use their own permissions and writable fields", () => {
  const definition = resourceDefinition("ExternalContract")!;
  const creator = user(["management.external_contracts.view", "management.external_contracts.create"]);
  const editor = user(["management.external_contracts.view", "management.external_contracts.edit"]);
  const archivist = user(["management.external_contracts.view", "management.external_contracts.archive"]);

  assert.equal(canWrite(creator, definition, "CREATE"), true);
  assert.equal(canWrite(creator, definition, "UPDATE"), false);
  assert.equal(canWrite(editor, definition, "UPDATE"), true);
  assert.equal(canWrite(editor, definition, "DELETE"), false);
  assert.equal(canWrite(archivist, definition, "DELETE"), false);

  for (const field of ["title", "reference", "status", "archiveReason"]) {
    assert.ok(writableFieldsFor(definition).includes(field), `${field} must be writable`);
  }
  assert.equal(writableFieldsFor(definition).includes("seq"), false);
  assert.equal(writableFieldsFor(definition).includes("createdById"), false);

  const valid = validateWritePayload(
    definition,
    {
      title: "Supply of cassava bags",
      reference: "KS-EXT-0001",
      externalParty: "Mwanza Suppliers Ltd",
      category: "SUPPLIER",
      startDate: "2026-02-01",
      valueTzs: "1500000.00",
    },
    "CREATE",
  );
  assert.equal(valid.ok, true, valid.ok === false ? valid.error : "");

  const badCategory = validateWritePayload(
    definition,
    {
      title: "Supply",
      reference: "KS-EXT-0002",
      externalParty: "Party",
      category: "NOT_A_CATEGORY",
      startDate: "2026-02-01",
    },
    "CREATE",
  );
  assert.equal(badCategory.ok, false);

  const unknownField = validateWritePayload(definition, { seq: 4 }, "UPDATE");
  assert.equal(unknownField.ok, false);
});

test("leave and performance writes use their own permissions and writable fields", () => {
  const leave = resourceDefinition("LeaveRequest")!;
  const performance = resourceDefinition("DailyPerformanceReport")!;
  const officer = user([
    "management.leave.view",
    "management.leave.request",
    "management.leave.approve",
  ]);
  const supervisor = user([
    "management.performance.view",
    "management.performance.submit",
    "management.performance.review",
  ]);

  assert.equal(canWrite(officer, leave, "CREATE"), true);
  assert.equal(canWrite(officer, leave, "UPDATE"), true);
  assert.equal(canWrite(officer, leave, "DELETE"), false);
  assert.equal(canWrite(supervisor, performance, "CREATE"), true);
  assert.equal(canWrite(supervisor, performance, "DELETE"), false);

  assert.ok(writableFieldsFor(leave).includes("days"));
  assert.ok(writableFieldsFor(leave).includes("status"));
  assert.equal(writableFieldsFor(leave).includes("requestedById"), false);
  assert.ok(writableFieldsFor(performance).includes("managementComment"));
  assert.equal(writableFieldsFor(performance).includes("submittedById"), false);

  const validLeave = validateWritePayload(
    leave,
    {
      employeeId: "employee-1",
      departmentId: "dept-1",
      type: "ANNUAL",
      startDate: "2026-12-01",
      endDate: "2026-12-05",
      days: 5,
    },
    "CREATE",
  );
  assert.equal(validLeave.ok, true, validLeave.ok === false ? validLeave.error : "");

  const badLeaveType = validateWritePayload(
    leave,
    {
      employeeId: "employee-1",
      departmentId: "dept-1",
      type: "HOLIDAY",
      startDate: "2026-12-01",
      endDate: "2026-12-05",
      days: 5,
    },
    "CREATE",
  );
  assert.equal(badLeaveType.ok, false);

  const validReport = validateWritePayload(
    performance,
    {
      employeeId: "employee-1",
      departmentId: "dept-1",
      reportDate: "2026-11-30",
      workCompleted: "Milled 40 tonnes of ore",
      status: "DRAFT",
    },
    "CREATE",
  );
  assert.equal(validReport.ok, true, validReport.ok === false ? validReport.error : "");

  const unknownField = validateWritePayload(performance, { submittedById: "user-1" }, "UPDATE");
  assert.equal(unknownField.ok, false);
});

test("desktop session payload exposes identity, roles and server expiry without credentials", () => {
  const officer = user(["leave.read", "leave.approve", "leave.read"]);
  const expiresAt = new Date("2026-12-01T08:30:00.000Z");
  const payload = buildDesktopSessionPayload(officer, expiresAt, new Date("2026-11-30T10:00:00.000Z"));

  assert.equal(payload.user.id, officer.id);
  assert.equal(payload.user.fullName, officer.fullName);
  assert.deepEqual(payload.user.permissions, ["leave.approve", "leave.read"]);
  assert.deepEqual(payload.user.roles, ["finance_officer"]);
  assert.equal(payload.session.expiresAt, expiresAt.toISOString());
  assert.equal(payload.serverTime, "2026-11-30T10:00:00.000Z");

  const serialized = JSON.stringify(payload);
  assert.ok(!/password|passwordHash|bearer|ks_session|jwt/i.test(serialized));
});
