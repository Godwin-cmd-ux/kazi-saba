import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { Prisma } from "@prisma/client";
import { serializeRow, buildSelect } from "@/lib/desktop-sync/models";
import { validateWritePayload, desktopOperationsRequestSchema } from "@/lib/desktop-sync/operations";
import { recordSatisfiesPayload } from "@/lib/desktop-sync/idempotency";
import { pickWritable } from "@/lib/desktop-sync/payload";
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
    "Session",
    "UserRole",
    "RolePermission",
    "AuditLog",
    "BackupRecord",
    "SystemSetting",
  ]) {
    assert.ok(!names.includes(forbidden), `${forbidden} must not be replicable`);
  }
  // Accounts, role profiles and the permission catalogue are the Super
  // Administrator's governance surface: they replicate for an account manager
  // (password hash removed at query time) and never for anyone else.
  assert.ok(names.includes("User") && names.includes("Role") && names.includes("Permission"));
  assert.ok(!("passwordHash" in readableSelectFor(user(["users.manage"]), resourceDefinition("User")!)));
  assert.ok(!resourcesForUser(user(["dashboard.view"])).some((entry) => entry.name === "User"));
  assert.ok(!resourcesForUser(user(["finance.sales.view"])).some((entry) => entry.name === "Role"));
  assert.ok(
    resourcesForUser(user(["users.manage"])).some((entry) => entry.name === "User"),
    "an account manager receives the directory",
  );
  assert.equal(new Set(names).size, names.length, "resource names must be unique");
  for (const name of names) {
    const definition = resourceDefinition(name)!;
    // The select actually sent to Prisma, so per-resource denyFields count.
    const fields = Object.keys(readableSelectFor(user([], "super_admin"), definition));
    assert.ok(!fields.includes("passwordHash"), `${name} must not expose password hashes`);
    for (const denied of definition.denyFields ?? []) {
      assert.ok(!fields.includes(denied), `${name}.${denied} must be denied`);
    }
  }
  const documentSelect = readableSelectFor(
    user(["management.documents.view"]),
    resourceDefinition("HrDocument")!,
  );
  assert.ok(!("storageKey" in documentSelect), "blob storage keys must never sync");
});

test("the desktop local schema treats every withheld column as nullable", () => {
  // The generator cannot import the registry, so it repeats the deny list. If
  // the two drift apart, a denied NOT NULL column rejects its rows again and
  // the desktop mirror silently loses a resource.
  const metadata = path.join(
    process.cwd(),
    "kazi saba electron version",
    "src",
    "db",
    "generated",
    "models.json",
  );
  assert.ok(fs.existsSync(metadata), "run the desktop schema generator first");
  const generated = JSON.parse(fs.readFileSync(metadata, "utf8")) as {
    withheldFields?: Record<string, string[]>;
  };
  const expected: Record<string, string[]> = {};
  for (const definition of DESKTOP_SYNC_RESOURCES) {
    if (definition.denyFields?.length) expected[definition.name] = [...definition.denyFields];
  }
  assert.deepEqual(generated.withheldFields ?? {}, expected);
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
  const sale = resourceDefinition("FinanceSale")!;
  assert.equal(canWrite(finance, sale, "CREATE"), true, "invoices are raised from the desktop");
  assert.equal(canWrite(finance, sale, "DELETE"), false, "an invoice is never deleted from the desktop");
  assert.equal(canWrite(finance, resourceDefinition("PayrollItem")!, "CREATE"), false);
  assert.equal(canWrite(finance, resourceDefinition("Employee")!, "UPDATE"), false);

  const engineer = user(["engineering.machinery.create"], "engineering_officer");
  assert.equal(canWrite(engineer, resourceDefinition("Machine")!, "CREATE"), true);
  assert.equal(
    canWrite(engineer, resourceDefinition("Machine")!, "DELETE"),
    false,
    "machines are retired, never deleted",
  );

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

  const readOnly = validateWritePayload(resourceDefinition("PayrollTaxBand")!, { rate: 1 }, "UPDATE");
  assert.equal(readOnly.ok, false);
  assert.equal(readOnly.ok === false && readOnly.code, "READ_ONLY_RESOURCE");

  // Payroll lines are editable while the run is a draft, but the figures the
  // server computes are never writable fields.
  const payrollDerived = validateWritePayload(
    resourceDefinition("PayrollItem")!,
    { grossSalary: 1 },
    "UPDATE",
  );
  assert.equal(payrollDerived.ok, false);
  assert.equal(payrollDerived.ok === false && payrollDerived.code, "UNKNOWN_FIELD");

  // Invoice totals are derived on the server, so they are never writable fields.
  const derived = validateWritePayload(resourceDefinition("FinanceSale")!, { total: 1 }, "UPDATE");
  assert.equal(derived.ok, false);
  assert.equal(derived.ok === false && derived.code, "UNKNOWN_FIELD");
});

test("a whole local row is narrowed to writable fields before validation", () => {
  const machine = resourceDefinition("Machine")!;
  const row = {
    id: "machine-1234",
    seq: 4,
    code: "MC-1",
    name: "Mill",
    category: "MILL",
    status: "OPERATIONAL",
    createdById: "user-1",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
  const picked = pickWritable(machine, row) as Record<string, unknown>;
  assert.equal("createdById" in picked, false);
  assert.equal("createdAt" in picked, false);
  assert.equal("seq" in picked, false);
  assert.equal(picked.id, "machine-1234");
  assert.equal(validateWritePayload(machine, picked, "CREATE").ok, true);

  // An unpicked whole row is accepted too: the columns the server stamps are
  // ignored rather than failing the operation with "createdAt is not writable".
  assert.equal(validateWritePayload(machine, row, "CREATE").ok, true);
  const businessValue = validateWritePayload(machine, { ...row, passwordHash: "x" }, "CREATE");
  assert.equal(businessValue.ok, false);
  assert.equal(businessValue.ok === false && businessValue.code, "UNKNOWN_FIELD");
});

test("the chemical register is created from the desktop and never deleted", () => {
  const store = resourceDefinition("Chemical")!;
  const clerk = user(["chemical.chemicals.manage"], "chemical_officer");
  assert.equal(canWrite(clerk, store, "CREATE"), true);
  assert.equal(canWrite(clerk, store, "DELETE"), false, "chemicals are deactivated, not deleted");
  assert.equal(
    canWrite(clerk, store, "DELETE"),
    false,
    "the website exposes no chemical editor, so the desktop gains none",
  );

  const row = {
    id: "chemical-1234",
    seq: 3,
    code: "CYN-01",
    name: "Sodium cyanide",
    casNumber: "143-33-9",
    baseUnit: "KG",
    reorderLevel: "25",
    gclaRegistration: "GCLA-77",
    gclaPermitExpiry: "2027-01-31T00:00:00.000Z",
    sdsVersion: "1.2",
    isActive: true,
    createdById: "user-1",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
  const picked = pickWritable(store, row) as Record<string, unknown>;
  assert.equal("seq" in picked, false);
  assert.equal("createdById" in picked, false);
  assert.equal("createdAt" in picked, false);
  const validated = validateWritePayload(store, picked, "CREATE");
  assert.equal(validated.ok, true, validated.ok === false ? validated.error : "");
});

test("goods receipts and stock adjustments keep their maker-checker permissions", () => {
  const receipt = resourceDefinition("ChemicalReceipt")!;
  const line = resourceDefinition("ChemicalReceiptLine")!;
  const adjustment = resourceDefinition("ChemicalAdjustment")!;
  const maker = user(["chemical.receipts.create", "chemical.adjustments.create"], "chemical_officer");
  const checker = user(["chemical.receipts.post", "chemical.adjustments.approve"], "chemical_officer");

  assert.equal(canWrite(maker, receipt, "CREATE"), true);
  assert.equal(canWrite(maker, receipt, "UPDATE"), false);
  assert.equal(canWrite(checker, receipt, "UPDATE"), true);
  assert.equal(canWrite(checker, receipt, "DELETE"), false);
  assert.equal(canWrite(maker, line, "CREATE"), true);
  assert.equal(canWrite(maker, line, "DELETE"), false, "a receipt line is fixed once recorded");
  assert.equal(canWrite(maker, adjustment, "CREATE"), true);
  assert.equal(canWrite(maker, adjustment, "UPDATE"), false);
  assert.equal(canWrite(checker, adjustment, "UPDATE"), true);
  assert.equal(canWrite(checker, adjustment, "DELETE"), false);

  const receiptRow = {
    id: "receipt-1234",
    seq: 7,
    receivedDate: "2026-12-01T00:00:00.000Z",
    supplierName: "Tanzania Chemicals Ltd",
    deliveryNoteRef: "DN-77",
    status: "PENDING",
    createdById: "user-1",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  };
  const pickedReceipt = pickWritable(receipt, receiptRow) as Record<string, unknown>;
  assert.equal("seq" in pickedReceipt, false);
  assert.equal("createdById" in pickedReceipt, false);
  const receiptCheck = validateWritePayload(receipt, pickedReceipt, "CREATE");
  assert.equal(receiptCheck.ok, true, receiptCheck.ok === false ? receiptCheck.error : "");

  const lineCheck = validateWritePayload(
    line,
    {
      receiptId: "receipt-1234",
      chemicalId: "chemical-1234",
      batchNumber: "B-01",
      locationId: "location-1234",
      quantity: "12.5",
      expiryDate: "2027-06-30T00:00:00.000Z",
      unitCostTzs: "4500",
    },
    "CREATE",
  );
  assert.equal(lineCheck.ok, true, lineCheck.ok === false ? lineCheck.error : "");
  if (lineCheck.ok) assert.ok(lineCheck.data.expiryDate instanceof Date);

  const adjustmentCheck = validateWritePayload(
    adjustment,
    {
      id: "adjustment-1234",
      adjustmentDate: "2026-12-01T00:00:00.000Z",
      batchId: "batch-1234",
      type: "NEGATIVE",
      quantity: "3",
      reason: "Damaged during transfer",
      status: "PENDING",
    },
    "CREATE",
  );
  assert.equal(adjustmentCheck.ok, true, adjustmentCheck.ok === false ? adjustmentCheck.error : "");
  if (adjustmentCheck.ok) {
    assert.equal("requestedById" in adjustmentCheck.data, false);
    assert.equal(adjustmentCheck.data.quantity, "3");
  }
});

test("chemical issues and sales keep their request, decision and stock permissions", () => {
  const issue = resourceDefinition("ChemicalIssue")!;
  const issueLine = resourceDefinition("ChemicalIssueLine")!;
  const sale = resourceDefinition("ChemicalSale")!;
  const requester = user(["chemical.issues.create", "chemical.sales.create"], "chemical_officer");
  const approver = user(["chemical.issues.approve"], "chemical_officer");

  assert.equal(canWrite(requester, issue, "CREATE"), true);
  assert.equal(canWrite(requester, issue, "UPDATE"), false);
  assert.equal(canWrite(approver, issue, "UPDATE"), true);
  assert.equal(canWrite(approver, issue, "DELETE"), false);
  assert.equal(canWrite(requester, issueLine, "CREATE"), true);
  assert.equal(canWrite(requester, issueLine, "DELETE"), false);
  assert.equal(canWrite(requester, sale, "CREATE"), true);
  assert.equal(canWrite(requester, sale, "DELETE"), false);
  assert.equal(writableFieldsFor(issue).includes("requestedById"), false);
  assert.equal(writableFieldsFor(sale).includes("createdById"), false);

  const issueCheck = validateWritePayload(
    issue,
    { issueDate: "2026-12-01T00:00:00.000Z", requestedFor: "Processing plant", status: "PENDING" },
    "CREATE",
  );
  assert.equal(issueCheck.ok, true, issueCheck.ok === false ? issueCheck.error : "");

  const lineCheck = validateWritePayload(
    issueLine,
    { issueId: "issue-1234", batchId: "batch-1234", quantity: "2.5" },
    "CREATE",
  );
  assert.equal(lineCheck.ok, true, lineCheck.ok === false ? lineCheck.error : "");

  const saleCheck = validateWritePayload(
    sale,
    {
      saleDate: "2026-12-01T00:00:00.000Z",
      customerName: "Acme Mining",
      batchId: "batch-1234",
      quantity: "3",
      unitPriceTzs: "12000",
      status: "SUBMITTED",
    },
    "CREATE",
  );
  assert.equal(saleCheck.ok, true, saleCheck.ok === false ? saleCheck.error : "");
  if (saleCheck.ok) assert.equal(saleCheck.data.quantity, "3");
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
