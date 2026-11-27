import { PrismaClient, Locale, UserStatus } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();
const DEMO_PASSWORD = "KaziSaba@2026";

const MODULE_LABELS: Record<string, string> = {
  dashboard: "Dashboard",
  management: "Management & HR",
  engineering: "Engineering",
  finance: "Finance",
  chemical: "Chemical Department",
  procurement: "Procurement Management Unit",
  gold: "Gold Unit Unit",
  approvals: "Approvals",
  reports: "Reports",
  audit: "Audit Trail",
  users: "User Management",
  roles: "Roles & Permissions",
  settings: "Settings",
  system: "System",
  workflows: "My departmental workflows",
};

const ACTION_LABELS: Record<string, string> = {
  view: "View",
  create: "Create",
  edit: "Edit draft",
  export: "Export",
  approve: "Approve",
  post: "Post",
  review: "Review",
  submit: "Submit",
  evaluate: "Evaluate",
  manage: "Manage",
  act: "Act on",
  archive: "Archive",
  assign: "Assign",
  renew: "Renew",
  request: "Request",
  documents: "Manage documents",
};

const PERMISSION_CATALOGUE = [
  "dashboard.view",
  "workflows.leave.view",
  "workflows.leave.create",
  "workflows.leave.represent",
  "workflows.performance.view",
  "workflows.performance.submit",
  "management.employees.view",
  "management.employees.create",
  "management.employees.edit",
  "management.employees.archive",
  "management.employees.documents",
  "management.casual_workers.view",
  "management.casual_workers.create",
  "management.casual_workers.assign",
  "management.contracts.view",
  "management.contracts.create",
  "management.contracts.renew",
  "management.external_contracts.view",
  "management.external_contracts.create",
  "management.external_contracts.edit",
  "management.external_contracts.archive",
  "management.external_contracts.documents",
  "management.performance.view",
  "management.performance.submit",
  "management.performance.review",
  "management.performance.approve",
  "management.leave.view",
  "management.leave.request",
  "management.leave.approve",
  "management.documents.view",
  "management.sensitive.view",
  "management.export",
  "engineering.production.view",
  "engineering.production.create",
  "engineering.production.approve",
  "engineering.elution.view",
  "engineering.elution.create",
  "engineering.elution.verify",
  "engineering.safety.view",
  "engineering.safety.create",
  "engineering.safety.close",
  "engineering.maintenance.view",
  "engineering.maintenance.create",
  "engineering.maintenance.approve",
  "engineering.maintenance.complete",
  "engineering.machinery.view",
  "engineering.machinery.create",
  "engineering.export",
  "finance.sales.view",
  "finance.sales.create",
  "finance.sales.approve",
  "finance.expenses.view",
  "finance.expenses.create",
  "finance.expenses.approve",
  "finance.miner_advances.view",
  "finance.miner_advances.create",
  "finance.salary_advances.view",
  "finance.salary_advances.create",
  "finance.salary_advances.approve",
  "finance.payroll.view",
  "finance.payroll.create",
  "finance.payroll.approve",
  "finance.payroll.post",
  "finance.debts.view",
  "finance.debts.manage",
  "finance.debts.approve",
  "finance.clearance.view",
  "finance.clearance.act",
  "finance.tax.view",
  "finance.tax.create",
  "finance.tax.assess",
  "finance.tax.configure",
  "finance.export",
  "chemical.inventory.view",
  "chemical.chemicals.manage",
  "chemical.receipts.view",
  "chemical.receipts.create",
  "chemical.receipts.post",
  "chemical.issues.view",
  "chemical.issues.create",
  "chemical.issues.approve",
  "chemical.sales.view",
  "chemical.sales.create",
  "chemical.adjustments.view",
  "chemical.adjustments.create",
  "chemical.adjustments.approve",
  "chemical.movements.view",
  "chemical.reports.export",
  "procurement.requisitions.view",
  "procurement.requisitions.create",
  "procurement.requisitions.review",
  "procurement.requisitions.approve",
  "procurement.rfq.view",
  "procurement.rfq.create",
  "procurement.quotations.view",
  "procurement.quotations.submit",
  "procurement.quotations.evaluate",
  "procurement.purchase_orders.view",
  "procurement.purchase_orders.create",
  "procurement.purchase_orders.approve",
  "procurement.receipts.view",
  "procurement.receipts.create",
  "procurement.receipts.post",
  "procurement.suppliers.view",
  "procurement.suppliers.manage",
  "procurement.invoices.view",
  "procurement.invoices.create",
  "procurement.invoices.approve",
  "procurement.invoices.pay",
  "procurement.export",
  "gold.purchases.view",
  "gold.purchases.create",
  "gold.purchases.approve",
  "gold.sales.view",
  "gold.sales.create",
  "gold.inventory.view",
  "gold.transfers.view",
  "gold.transfers.create",
  "gold.adjustments.view",
  "gold.adjustments.create",
  "gold.adjustments.approve",
  "gold.kyc.view",
  "gold.kyc.create",
  "gold.kyc.verify",
  "gold.purchases.receive",
  "gold.sales.approve",
  "gold.transfers.receive",
  "gold.register.view",
  "gold.register.export",
  "approvals.view",
  "approvals.act",
  "reports.view",
  "reports.export",
  "audit.view",
  "audit.export",
  "users.manage",
  "roles.manage",
  "settings.manage",
  "system.backups.view",
  "system.backups.create",
] as const;

type PermissionKey = (typeof PERMISSION_CATALOGUE)[number];

const byPrefix = (prefix: string) =>
  PERMISSION_CATALOGUE.filter((key) => key.startsWith(prefix)) as PermissionKey[];

const ROLES: {
  key: string;
  name: string;
  nameSw: string;
  description: string;
  permissions: PermissionKey[] | "*";
}[] = [
  {
    key: "super_admin",
    name: "Super Administrator",
    nameSw: "Msimamizi Mkuu",
    description: "Full control of the platform, roles and statutory configuration.",
    permissions: "*",
  },
  {
    key: "company_admin",
    name: "Company Administrator",
    nameSw: "Msimamizi wa Kampuni",
    description: "Company-wide administration with role-governance reserved to the Super Administrator.",
    permissions: PERMISSION_CATALOGUE.filter((key) => key !== "roles.manage") as PermissionKey[],
  },
  {
    key: "management_officer",
    name: "Management and HR",
    nameSw: "Utawala na Rasilimali Watu",
    description:
      "Employee lifecycle, casual workers, contracts, daily performance and leave administration.",
    permissions: ["dashboard.view", ...byPrefix("management."), ...byPrefix("workflows.")],
  },
  {
    key: "hr_officer",
    name: "HR Officer",
    nameSw: "Afisa Rasilimali Watu",
    description: "Employee lifecycle, contracts and daily performance submissions.",
    permissions: [
      "dashboard.view",
      "management.employees.view",
      "management.employees.create",
      "management.employees.edit",
      "management.employees.archive",
      "management.employees.documents",
      "management.casual_workers.view",
      "management.casual_workers.create",
      "management.casual_workers.assign",
      "management.contracts.view",
      "management.contracts.create",
      "management.contracts.renew",
      "management.external_contracts.view",
      "management.external_contracts.create",
      "management.external_contracts.edit",
      "management.external_contracts.archive",
      "management.external_contracts.documents",
      "management.performance.view",
      "management.performance.submit",
      "management.leave.view",
      "management.leave.request",
      "management.documents.view",
      "management.sensitive.view",
      "management.export",
      "reports.view",
      ...byPrefix("workflows."),
    ],
  },
  {
    key: "department_manager",
    name: "Department Manager",
    nameSw: "Meneja wa Idara",
    description: "Departmental supervision, performance submission and approval actions.",
    permissions: [
      "dashboard.view",
      "management.performance.view",
      "management.performance.submit",
      "management.performance.review",
      "management.leave.view",
      "engineering.elution.view",
      "engineering.elution.verify",
      "engineering.production.view",
      "engineering.safety.view",
      "engineering.safety.close",
      "engineering.maintenance.view",
      "engineering.maintenance.approve",
      "engineering.maintenance.complete",
      "engineering.machinery.view",
      "chemical.inventory.view",
      "chemical.receipts.view",
      "chemical.receipts.post",
      "chemical.issues.view",
      "chemical.issues.approve",
      "chemical.sales.view",
      "chemical.adjustments.view",
      "chemical.adjustments.approve",
      "chemical.movements.view",
      ...byPrefix("finance.").filter(
        (key) => key.endsWith(".view") || key.endsWith(".approve"),
      ),
      "approvals.view",
      "approvals.act",
      "reports.view",
      ...byPrefix("workflows."),
    ],
  },
  {
    key: "engineering_officer",
    name: "Engineering Officer",
    nameSw: "Afisa Uhandisi",
    description: "Elution plant, production, safety, maintenance and machinery operations.",
    permissions: [
      "dashboard.view",
      ...byPrefix("engineering.").filter(
        (key) =>
          key !== "engineering.maintenance.approve" &&
          key !== "engineering.elution.verify" &&
          key !== "engineering.safety.close",
      ),
      ...byPrefix("workflows."),
    ],
  },
  {
    key: "finance_officer",
    name: "Finance Officer",
    nameSw: "Afisa Fedha",
    description: "Sales, expenses, advances, payroll preparation and debt collection.",
    permissions: [
      "dashboard.view",
      ...byPrefix("finance.").filter(
        (key) => !key.endsWith(".approve") && key !== "finance.tax.configure",
      ),
      ...byPrefix("workflows."),
    ],
  },
  {
    key: "procurement_officer",
    name: "Procurement Officer",
    nameSw: "Afisa Ununuzi",
    description: "Requisitions, RFQs, quotations, purchase orders and supplier invoices.",
    permissions: [
      "dashboard.view",
      ...byPrefix("procurement.").filter(
        (key) =>
          key !== "procurement.purchase_orders.approve" &&
          key !== "procurement.invoices.approve",
      ),
      ...byPrefix("workflows."),
    ],
  },
  {
    key: "chemical_store_officer",
    name: "Chemical Store Officer",
    nameSw: "Afisa Stoo ya Kemikali",
    description: "Chemical receipts, issues, stock ledger and regulated batch control.",
    permissions: [
      "dashboard.view",
      ...byPrefix("chemical.").filter(
        (key) =>
          key !== "chemical.receipts.post" &&
          key !== "chemical.issues.approve" &&
          key !== "chemical.adjustments.approve",
      ),
      ...byPrefix("workflows."),
    ],
  },
  {
    key: "gold_dealing_officer",
    name: "Gold Unit Officer",
    nameSw: "Afisa wa Kitengo cha Dhahabu",
    description: "Gold purchases, custody, KYC, transfers and the transaction register.",
    permissions: [
      "dashboard.view",
      ...byPrefix("gold.").filter(
        (key) =>
          key !== "gold.purchases.approve" &&
          key !== "gold.adjustments.approve" &&
          key !== "gold.sales.approve" &&
          key !== "gold.kyc.verify" &&
          key !== "gold.transfers.receive",
      ),
      ...byPrefix("workflows."),
    ],
  },
  {
    key: "auditor",
    name: "Auditor",
    nameSw: "Mkaguzi",
    description: "Read-only access across modules with audit-trail export.",
    permissions: [
      ...(PERMISSION_CATALOGUE.filter(
        (key) => key.endsWith(".view") && key !== "management.sensitive.view",
      ) as PermissionKey[]),
      "reports.view",
      "reports.export",
      "audit.view",
      "audit.export",
    ],
  },
  {
    key: "read_only",
    name: "Read-only User",
    nameSw: "Mtumiaji wa Kusoma Tu",
    description: "Dashboard and report viewing for self-registered staff accounts.",
    permissions: ["dashboard.view", "reports.view"],
  },
];

const DEPARTMENTS = [
  {
    code: "MGMT",
    name: "Management and HR",
    nameSw: "Utawala na Rasilimali Watu",
    description: "Executive oversight, human resources and daily performance coordination.",
    sortOrder: 1,
  },
  {
    code: "ENG",
    name: "Engineering",
    nameSw: "Uhandisi",
    description: "Elution plant, production, safety, maintenance and machinery.",
    sortOrder: 2,
  },
  {
    code: "FIN",
    name: "Finance",
    nameSw: "Fedha",
    description: "Sales, expenses, advances, payroll, debt collection and financial control.",
    sortOrder: 3,
  },
  {
    code: "CHEM",
    name: "Chemical Store",
    nameSw: "Hifadhi ya Kemikali",
    description: "Regulated chemical stock, receipts, issues, sales and batch traceability.",
    sortOrder: 4,
  },
  {
    code: "PMU",
    name: "Procurement",
    nameSw: "Ununuzi",
    description: "Requisitions, RFQs, quotations, purchase orders and supplier invoices.",
    sortOrder: 5,
  },
  {
    code: "GOLD",
    name: "Gold Unit",
    nameSw: "Kitengo cha Dhahabu",
    description: "Verified gold custody, purchases, sales, transfers and regulatory records.",
    sortOrder: 6,
  },
  {
    code: "OTHER",
    name: "Other",
    nameSw: "Nyingine",
    description: "Employees whose responsibilities fall outside the six operational departments.",
    sortOrder: 7,
  },
];

const POSITIONS = [
  { title: "Managing Director", titleSw: "Mkurugenzi Mkuu", dept: "MGMT" },
  { title: "Company Administrator", titleSw: "Msimamizi wa Kampuni", dept: "MGMT" },
  { title: "HR Officer", titleSw: "Afisa Rasilimali Watu", dept: "MGMT" },
  { title: "Internal Auditor", titleSw: "Mkaguzi wa Ndani", dept: "MGMT" },
  { title: "Department Manager", titleSw: "Meneja wa Idara", dept: "MGMT" },
  { title: "System Administrator", titleSw: "Msimamizi wa Mfumo", dept: "MGMT" },
  { title: "Engineering Officer", titleSw: "Afisa Uhandisi", dept: "ENG" },
  { title: "Finance Officer", titleSw: "Afisa Fedha", dept: "FIN" },
  { title: "Chemical Store Officer", titleSw: "Afisa Stoo ya Kemikali", dept: "CHEM" },
  { title: "Procurement Officer", titleSw: "Afisa Ununuzi", dept: "PMU" },
  { title: "Gold Unit Officer", titleSw: "Afisa Kitengo cha Dhahabu", dept: "GOLD" },
];

const LOCATIONS = [
  { code: "HQ", name: "Main Office", dept: "MGMT" },
  { code: "CHEM-A", name: "Chemical Store A", dept: "CHEM" },
  { code: "GOLD-V", name: "Gold Vault", dept: "GOLD" },
  { code: "GOLD-V2", name: "Gold Vault — Annex", dept: "GOLD" },
  { code: "ENG-WS", name: "Engineering Workshop", dept: "ENG" },
];

const ACCOUNTS = [
  {
    email: "admin@kazisaba.co.tz",
    fullName: "System Administrator",
    role: "super_admin",
    dept: "MGMT",
    position: "System Administrator",
  },
  {
    email: "admin.company@kazisaba.co.tz",
    fullName: "Company Administrator",
    role: "company_admin",
    dept: "MGMT",
    position: "Company Administrator",
  },
  {
    email: "md@kazisaba.co.tz",
    fullName: "Managing Director",
    role: "management_officer",
    dept: "MGMT",
    position: "Managing Director",
  },
  {
    email: "hr@kazisaba.co.tz",
    fullName: "HR Officer",
    role: "management_officer",
    dept: "MGMT",
    position: "HR Officer",
  },
  {
    email: "manager@kazisaba.co.tz",
    fullName: "Department Manager",
    role: "department_manager",
    dept: "MGMT",
    position: "Department Manager",
  },
  {
    email: "auditor@kazisaba.co.tz",
    fullName: "Internal Auditor",
    role: "auditor",
    dept: "MGMT",
    position: "Internal Auditor",
  },
  {
    email: "engineering@kazisaba.co.tz",
    fullName: "Engineering Officer",
    role: "engineering_officer",
    dept: "ENG",
    position: "Engineering Officer",
  },
  {
    email: "finance@kazisaba.co.tz",
    fullName: "Finance Officer",
    role: "finance_officer",
    dept: "FIN",
    position: "Finance Officer",
  },
  {
    email: "chemicals@kazisaba.co.tz",
    fullName: "Chemical Store Officer",
    role: "chemical_store_officer",
    dept: "CHEM",
    position: "Chemical Store Officer",
  },
  {
    email: "procurement@kazisaba.co.tz",
    fullName: "Procurement Officer",
    role: "procurement_officer",
    dept: "PMU",
    position: "Procurement Officer",
  },
  {
    email: "gold@kazisaba.co.tz",
    fullName: "Gold Unit Officer",
    role: "gold_dealing_officer",
    dept: "GOLD",
    position: "Gold Unit Officer",
  },
  {
    email: "viewer@kazisaba.co.tz",
    fullName: "Read-only User",
    role: "read_only",
    dept: "MGMT",
    position: "Department Manager",
  },
];

async function main() {
  console.log("Seeding KAZI SABA IMS foundation...");

  const departmentIds = new Map<string, string>();
  for (const dept of DEPARTMENTS) {
    const record = await prisma.department.upsert({
      where: { code: dept.code },
      update: {
        name: dept.name,
        nameSw: dept.nameSw,
        description: dept.description,
        sortOrder: dept.sortOrder,
      },
      create: dept,
    });
    departmentIds.set(dept.code, record.id);
  }

  const positionIds = new Map<string, string>();
  for (const position of POSITIONS) {
    const existing = await prisma.position.findFirst({ where: { title: position.title } });
    const record = existing
      ? await prisma.position.update({
          where: { id: existing.id },
          data: { titleSw: position.titleSw, departmentId: departmentIds.get(position.dept) },
        })
      : await prisma.position.create({
          data: {
            title: position.title,
            titleSw: position.titleSw,
            departmentId: departmentIds.get(position.dept),
          },
        });
    positionIds.set(position.title, record.id);
  }

  for (const location of LOCATIONS) {
    await prisma.location.upsert({
      where: { code: location.code },
      update: { name: location.name, departmentId: departmentIds.get(location.dept) },
      create: {
        code: location.code,
        name: location.name,
        departmentId: departmentIds.get(location.dept),
      },
    });
  }

  for (const key of PERMISSION_CATALOGUE) {
    const parts = key.split(".");
    const module = parts[0];
    const action = parts[parts.length - 1];
    const subject = parts.length > 2 ? parts[1].replace(/_/g, " ") : null;
    const label = `${MODULE_LABELS[module] ?? module} — ${
      subject ? `${subject.charAt(0).toUpperCase()}${subject.slice(1)} · ` : ""
    }${ACTION_LABELS[action] ?? action}`;
    await prisma.permission.upsert({
      where: { key },
      update: { module, action, label },
      create: { key, module, action, label },
    });
  }
  console.log(`  ${PERMISSION_CATALOGUE.length} permissions provisioned`);

  const permissionIds = new Map<string, string>();
  for (const permission of await prisma.permission.findMany()) {
    permissionIds.set(permission.key, permission.id);
  }

  for (const role of ROLES) {
    const roleRecord = await prisma.role.upsert({
      where: { key: role.key },
      update: { name: role.name, nameSw: role.nameSw, description: role.description },
      create: {
        key: role.key,
        name: role.name,
        nameSw: role.nameSw,
        description: role.description,
      },
    });

    const keys = role.permissions === "*" ? PERMISSION_CATALOGUE : role.permissions;
    await prisma.rolePermission.deleteMany({ where: { roleId: roleRecord.id } });
    await prisma.rolePermission.createMany({
      data: keys.map((key) => ({
        roleId: roleRecord.id,
        permissionId: permissionIds.get(key)!,
      })),
      skipDuplicates: true,
    });
  }
  console.log(`  ${ROLES.length} roles provisioned`);

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  for (const account of ACCOUNTS) {
    const role = await prisma.role.findUniqueOrThrow({ where: { key: account.role } });
    const departmentId = departmentIds.get(account.dept)!;
    const positionId = positionIds.get(account.position);
    const user = await prisma.$transaction(async (tx) => {
      const existingEmployee = await tx.employee.findFirst({
        where: { email: { equals: account.email, mode: "insensitive" } },
        orderBy: { createdAt: "asc" },
      });
      const employee = existingEmployee
        ? await tx.employee.update({
            where: { id: existingEmployee.id },
            data: {
              fullName: account.fullName,
              departmentId: departmentId,
              positionId: positionId,
            },
          })
        : await tx.employee.create({
            data: {
              fullName: account.fullName,
              phone: "",
              email: account.email,
              departmentId: departmentId,
              positionId: positionId,
              hiredAt: new Date(),
              notes: "Employee record provisioned with the foundation system account.",
            },
          });

      return tx.user.upsert({
        where: { email: account.email },
        update: {
          fullName: account.fullName,
          employeeId: employee.id,
          departmentId: employee.departmentId,
          positionId: employee.positionId,
          locale: Locale.EN,
          status: UserStatus.ACTIVE,
        },
        create: {
          email: account.email,
          passwordHash,
          fullName: account.fullName,
          phone: employee.phone,
          employeeId: employee.id,
          departmentId: employee.departmentId,
          positionId: employee.positionId,
          locale: Locale.EN,
          status: UserStatus.ACTIVE,
          emailVerifiedAt: new Date(),
        },
      });
    });

    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: user.id, roleId: role.id } },
      update: {},
      create: { userId: user.id, roleId: role.id },
    });

    const welcome = await prisma.notification.findFirst({
      where: { userId: user.id, type: "account.welcome" },
    });
    if (!welcome) {
      await prisma.notification.create({
        data: {
          userId: user.id,
          type: "account.welcome",
          title: "Welcome to KAZI SABA IMS",
          body: "Your account is active. Departmental workspaces are being rolled out module by module.",
        },
      });
    }
  }
  console.log(`  ${ACCOUNTS.length} accounts provisioned`);

  const payeEffectiveFrom = new Date("2025-07-01T00:00:00.000Z");
  const PAYE_BANDS = [
    { sortOrder: 1, label: "First 270,000", lowerBound: 0, upperBound: 270_000, fixedAmount: 0, rate: 0 },
    { sortOrder: 2, label: "270,000 – 520,000", lowerBound: 270_000, upperBound: 520_000, fixedAmount: 0, rate: 0.08 },
    { sortOrder: 3, label: "520,000 – 760,000", lowerBound: 520_000, upperBound: 760_000, fixedAmount: 20_000, rate: 0.2 },
    { sortOrder: 4, label: "760,000 – 1,000,000", lowerBound: 760_000, upperBound: 1_000_000, fixedAmount: 68_000, rate: 0.25 },
    { sortOrder: 5, label: "Above 1,000,000", lowerBound: 1_000_000, upperBound: null, fixedAmount: 128_000, rate: 0.3 },
  ];
  for (const band of PAYE_BANDS) {
    await prisma.payrollTaxBand.upsert({
      where: {
        effectiveFrom_sortOrder: { effectiveFrom: payeEffectiveFrom, sortOrder: band.sortOrder },
      },
      update: {
        label: band.label,
        lowerBound: String(band.lowerBound),
        upperBound: band.upperBound === null ? null : String(band.upperBound),
        fixedAmount: String(band.fixedAmount),
        rate: String(band.rate),
      },
      create: {
        label: band.label,
        effectiveFrom: payeEffectiveFrom,
        sortOrder: band.sortOrder,
        lowerBound: String(band.lowerBound),
        upperBound: band.upperBound === null ? null : String(band.upperBound),
        fixedAmount: String(band.fixedAmount),
        rate: String(band.rate),
      },
    });
  }

  const FINANCE_SETTINGS = [
    { key: "VAT_RATE", label: "VAT rate", value: "0.18" },
    { key: "NSSF_EMPLOYEE_RATE", label: "NSSF employee contribution rate", value: "0.10" },
    { key: "NSSF_EMPLOYER_RATE", label: "NSSF employer contribution rate", value: "0.10" },
  ];
  for (const setting of FINANCE_SETTINGS) {
    await prisma.financeSetting.upsert({
      where: { key: setting.key },
      update: { label: setting.label },
      create: setting,
    });
  }
  console.log(`  PAYE bands (${PAYE_BANDS.length}) and ${FINANCE_SETTINGS.length} finance settings provisioned`);

  const SYSTEM_SETTINGS = [{ key: "backups.autoEnabled", value: "true" }];
  for (const setting of SYSTEM_SETTINGS) {
    await prisma.systemSetting.upsert({
      where: { key: setting.key },
      update: {},
      create: setting,
    });
  }
  console.log(`  ${SYSTEM_SETTINGS.length} system settings provisioned`);

  await prisma.auditLog.create({
    data: {
      actorEmail: "system@kazisaba.co.tz",
      action: "system.bootstrap",
      module: "system",
      description: "Foundation seed executed: departments, roles, permissions and accounts provisioned.",
      newValue: {
        departments: DEPARTMENTS.length,
        roles: ROLES.length,
        permissions: PERMISSION_CATALOGUE.length,
        accounts: ACCOUNTS.length,
      },
    },
  });

  console.log("\nSeed complete. Demo accounts (password: %s):", DEMO_PASSWORD);
  for (const account of ACCOUNTS) {
    console.log(`  ${account.email.padEnd(26)} ${account.role}`);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
