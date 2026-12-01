import type { SessionUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/rbac";
import { hasSuperAdminRole } from "@/lib/roles";
import { buildSelect, getDmmfModel } from "./models";

/**
 * Which cloud resources a desktop installation may replicate, and what it may
 * write. This registry is the authorization boundary for the whole
 * synchronization API: anything absent here can never be downloaded or
 * uploaded, whatever the desktop requests.
 */
export type DesktopWriteConfig = {
  /** Permission required for CREATE/UPDATE/DELETE unless overridden below. */
  permission: string;
  /** Per-operation permission overrides (for example HR create vs archive). */
  permissions?: Partial<Record<"CREATE" | "UPDATE" | "DELETE", string>>;
  /** Fields the client may write. Everything else is server-owned. */
  fields: readonly string[];
  /** Server-owned columns stamped on create (for example createdById). */
  derive?: (user: SessionUser) => Record<string, unknown>;
  auditModule: string;
  /** Extra protection against self-approval-style abuse in later phases. */
  allowDelete?: boolean;
};

export type DesktopSyncResource = {
  name: string;
  /** Any of these permissions grants read access. */
  permissions: readonly string[];
  /** Management-level records that only a Super Administrator may replicate. */
  superAdminOnly?: boolean;
  /** Fields that must never leave the server for this resource. */
  denyFields?: readonly string[];
  /** Fields additionally protected by a dedicated permission. */
  sensitiveFields?: { fields: readonly string[]; permission: string };
  /**
   * Row-level restriction merged into every snapshot query. Returning null
   * denies the resource entirely (for example an employee without an employee
   * record requesting their own leave).
   */
  scope?: (user: SessionUser) => Record<string, unknown> | null;
  write?: DesktopWriteConfig;
};

function resource(
  name: string,
  permissions: readonly string[],
  extra: Omit<DesktopSyncResource, "name" | "permissions"> = {},
): DesktopSyncResource {
  return { name, permissions, ...extra };
}

export const DESKTOP_SYNC_RESOURCES: readonly DesktopSyncResource[] = [
  // Reference data every authenticated user needs.
  resource("Department", ["dashboard.view"]),
  resource("Position", ["dashboard.view"]),
  resource("Location", ["dashboard.view"]),

  // Management & HR
  resource("Employee", [
    "management.employees.view",
    "management.contracts.view",
    "management.performance.view",
    "management.leave.view",
  ], {
    sensitiveFields: {
      fields: ["basicSalaryTzs", "salaryGrade", "bankName", "bankAccount", "nidaNumber"],
      permission: "management.sensitive.view",
    },
    write: {
      permission: "management.employees.edit",
      permissions: {
        CREATE: "management.employees.create",
        UPDATE: "management.employees.edit",
        DELETE: "management.employees.archive",
      },
      fields: [
        "fullName",
        "phone",
        "email",
        "dateOfBirth",
        "nidaNumber",
        "fromField",
        "relativeName",
        "relativePhone",
        "sponsor1Name",
        "sponsor1Phone",
        "sponsor2Name",
        "sponsor2Phone",
        "departmentId",
        "positionId",
        "supervisorId",
        "category",
        "salaryGrade",
        "basicSalaryTzs",
        "bankName",
        "bankAccount",
        "status",
        "archivedAt",
        "archiveReason",
        "hiredAt",
        "notes",
      ],
      derive: (user) => ({ createdById: user.id }),
      auditModule: "management",
      allowDelete: false,
    },
  }),
  resource("EmploymentContract", ["management.contracts.view"], {
    write: {
      permission: "management.contracts.create",
      permissions: {
        CREATE: "management.contracts.create",
        UPDATE: "management.contracts.renew",
        DELETE: "management.contracts.renew",
      },
      fields: ["employeeId", "version", "startDate", "endDate", "status", "notes"],
      auditModule: "management",
      allowDelete: false,
    },
  }),
  resource("EmploymentEvent", ["management.employees.view"]),
  resource("ExternalContract", ["management.external_contracts.view"], {
    write: {
      permission: "management.external_contracts.edit",
      permissions: {
        CREATE: "management.external_contracts.create",
        UPDATE: "management.external_contracts.edit",
        DELETE: "management.external_contracts.archive",
      },
      fields: [
        "title",
        "reference",
        "externalParty",
        "contactName",
        "contactPhone",
        "contactEmail",
        "category",
        "contractType",
        "description",
        "startDate",
        "endDate",
        "valueTzs",
        "terms",
        "status",
        "archivedAt",
        "archiveReason",
      ],
      derive: (user) => ({ createdById: user.id }),
      auditModule: "management",
      allowDelete: false,
    },
  }),
  resource("ExternalContractEvent", ["management.external_contracts.view"]),
  resource("CasualWorker", ["management.casual_workers.view"], {
    write: {
      permission: "management.casual_workers.create",
      fields: [
        "fullName",
        "phone",
        "fromField",
        "relativeContacts",
        "departmentId",
        "dailyRate",
        "startDate",
        "endDate",
        "status",
        "notes",
      ],
      auditModule: "management",
      allowDelete: false,
    },
  }),
  resource("CasualAssignment", ["management.casual_workers.view"], {
    write: {
      permission: "management.casual_workers.create",
      fields: ["workerId", "workDate", "description", "days", "departmentId"],
      auditModule: "management",
      allowDelete: false,
    },
  }),
  resource("DailyPerformanceReport", [
    "management.performance.view",
    "workflows.performance.view",
  ], {
    scope: (user) => {
      if (isSuperAdmin(user) || hasPermission(user, "management.performance.view")) return {};
      if (user.employee) return { employeeId: user.employee.id };
      return null;
    },
    write: {
      permission: "management.performance.submit",
      permissions: {
        CREATE: "management.performance.submit",
        UPDATE: "management.performance.submit",
      },
      fields: [
        "employeeId",
        "departmentId",
        "reportDate",
        "workCompleted",
        "activities",
        "achievements",
        "challenges",
        "status",
        "submittedAt",
        "reviewedById",
        "reviewedAt",
        "managementComment",
      ],
      auditModule: "management",
      allowDelete: false,
    },
  }),
  resource("PerformanceReviewEvent", ["management.performance.view"]),
  resource("LeaveRequest", ["management.leave.view", "workflows.leave.view"], {
    scope: (user) => {
      if (isSuperAdmin(user) || hasPermission(user, "management.leave.view")) return {};
      if (user.employee) {
        // Self-service employees see only their own submissions, including
        // requests a representative entered on their behalf.
        return { OR: [{ employeeId: user.employee.id }, { requestedById: user.id }] };
      }
      return null;
    },
    write: {
      permission: "management.leave.request",
      permissions: {
        CREATE: "management.leave.request",
        UPDATE: "management.leave.approve",
      },
      fields: [
        "employeeId",
        "departmentId",
        "type",
        "startDate",
        "endDate",
        "days",
        "reason",
        "status",
        "submittedAt",
        "decidedById",
        "decidedAt",
        "decisionNote",
      ],
      auditModule: "management",
      allowDelete: false,
    },
  }),
  // Storage keys are attachments handled by a dedicated file-sync phase.
  resource("HrDocument", ["management.documents.view"], { denyFields: ["storageKey"] }),

  // Engineering
  resource("Machine", ["engineering.machinery.view"], {
    write: {
      permission: "engineering.machinery.create",
      fields: ["code", "name", "category", "location", "status", "commissionedAt", "notes"],
      derive: (user) => ({ createdById: user.id }),
      auditModule: "engineering.machinery",
      allowDelete: true,
    },
  }),
  resource("ElutionJob", ["engineering.elution.view"], {
    write: {
      permission: "engineering.elution.create",
      permissions: {
        CREATE: "engineering.elution.create",
        UPDATE: "engineering.elution.verify",
        DELETE: "engineering.elution.verify",
      },
      fields: [
        "jobDate",
        "startedAt",
        "endedAt",
        "responsibleEmployeeId",
        "customerName",
        "customerContact",
        "machineId",
        "estimatedProduct",
        "actualVerifiedOutput",
        "status",
        "notes",
        "verificationNote",
      ],
      auditModule: "engineering.elution",
      allowDelete: false,
    },
  }),
  resource("ProductionReport", ["engineering.production.view"], {
    write: {
      permission: "engineering.production.create",
      permissions: {
        CREATE: "engineering.production.create",
        UPDATE: "engineering.production.create",
        DELETE: "engineering.production.create",
      },
      fields: [
        "reportDate",
        "shift",
        "machineId",
        "tonsMilled",
        "headGrade",
        "recoveryPct",
        "goldProduced",
        "tailingsGrade",
        "notes",
      ],
      auditModule: "engineering.production",
      allowDelete: false,
    },
  }),
  resource("SafetyInspection", ["engineering.safety.view"], {
    write: {
      permission: "engineering.safety.create",
      permissions: {
        CREATE: "engineering.safety.create",
        UPDATE: "engineering.safety.close",
        DELETE: "engineering.safety.close",
      },
      fields: [
        "inspectionDate",
        "machineId",
        "area",
        "inspectionType",
        "riskLevel",
        "findings",
        "correctiveAction",
        "status",
      ],
      auditModule: "engineering.safety",
      allowDelete: false,
    },
  }),
  resource("MaintenanceWorkOrder", ["engineering.maintenance.view"], {
    write: {
      permission: "engineering.maintenance.create",
      permissions: {
        CREATE: "engineering.maintenance.create",
        UPDATE: "engineering.maintenance.complete",
        DELETE: "engineering.maintenance.approve",
      },
      fields: ["machineId", "title", "description", "priority", "status", "resolution", "costTzs"],
      auditModule: "engineering.maintenance",
      allowDelete: false,
    },
  }),

  // Chemical store
  resource("Chemical", ["chemical.inventory.view"], {
    write: {
      permission: "chemical.chemicals.manage",
      fields: [
        "code",
        "name",
        "casNumber",
        "hazardClass",
        "baseUnit",
        "reorderLevel",
        "gclaRegistration",
        "gclaPermitExpiry",
        "sdsVersion",
        "defaultLocationId",
        "isActive",
        "notes",
      ],
      derive: (user) => ({ createdById: user.id }),
      auditModule: "chemical.chemicals",
      allowDelete: true,
    },
  }),
  resource("ChemicalBatch", ["chemical.inventory.view"]),
  resource("ChemicalReceipt", ["chemical.receipts.view"]),
  resource("ChemicalReceiptLine", ["chemical.receipts.view"]),
  resource("ChemicalIssue", ["chemical.issues.view"]),
  resource("ChemicalIssueLine", ["chemical.issues.view"]),
  resource("ChemicalSale", ["chemical.sales.view"]),
  resource("ChemicalAdjustment", ["chemical.adjustments.view"]),
  resource("ChemicalMovement", ["chemical.movements.view"]),

  // Finance
  resource("Customer", ["finance.sales.view"], {
    write: {
      permission: "finance.sales.create",
      fields: ["name", "phone", "email", "tin", "address", "isActive"],
      derive: (user) => ({ createdById: user.id }),
      auditModule: "finance.customers",
      allowDelete: true,
    },
  }),
  resource("FinanceSale", ["finance.sales.view"]),
  resource("FinanceSaleLine", ["finance.sales.view"]),
  resource("SalePayment", ["finance.sales.view"]),
  resource("Expense", ["finance.expenses.view"]),
  resource("DebtorAccount", ["finance.debts.view"]),
  resource("DebtTransaction", ["finance.debts.view"]),
  resource("SalaryAdvance", ["finance.salary_advances.view"]),
  resource("SalaryAdvanceRecovery", ["finance.salary_advances.view"]),
  resource("PayrollRun", ["finance.payroll.view"]),
  resource("PayrollItem", ["finance.payroll.view"]),
  resource("PayrollTaxBand", ["finance.payroll.view"]),
  resource("FinanceSetting", [], { superAdminOnly: true }),
  resource("CompanyTaxProfile", ["finance.tax.view"]),
  resource("CompanyTaxRule", ["finance.tax.view"]),
  resource("CompanyTaxCalculation", ["finance.tax.view"]),
  resource("FinanceClearance", ["finance.clearance.view"]),
  resource("FinanceClearanceEvent", ["finance.clearance.view"]),
  // Management-level financial ledger: Super Administrator only.
  resource("FinanceLedgerEntry", [], { superAdminOnly: true }),

  // Procurement
  resource("Supplier", ["procurement.suppliers.view"], {
    write: {
      permission: "procurement.suppliers.manage",
      fields: [
        "name",
        "contactName",
        "phone",
        "email",
        "tin",
        "address",
        "category",
        "isActive",
        "notes",
      ],
      derive: (user) => ({ createdById: user.id }),
      auditModule: "procurement.suppliers",
      allowDelete: false,
    },
  }),
  resource("Requisition", ["procurement.requisitions.view"]),
  resource("RequisitionLine", ["procurement.requisitions.view"]),
  resource("Rfq", ["procurement.rfq.view"]),
  resource("Quotation", ["procurement.quotations.view"]),
  resource("QuotationLine", ["procurement.quotations.view"]),
  resource("PurchaseOrder", ["procurement.purchase_orders.view"]),
  resource("PurchaseOrderLine", ["procurement.purchase_orders.view"]),
  resource("GoodsReceipt", ["procurement.receipts.view"]),
  resource("GoodsReceiptLine", ["procurement.receipts.view"]),
  resource("SupplierInvoice", ["procurement.invoices.view"]),

  // Gold unit
  resource("SellerKyc", ["gold.kyc.view"]),
  resource("GoldPurchase", ["gold.purchases.view"]),
  resource("GoldLot", ["gold.inventory.view"]),
  resource("GoldSale", ["gold.sales.view"]),
  resource("GoldTransfer", ["gold.transfers.view"]),
  resource("GoldMovement", ["gold.register.view"]),
];

const RESOURCE_INDEX = new Map(DESKTOP_SYNC_RESOURCES.map((entry) => [entry.name, entry]));

export function resourceDefinition(name: string): DesktopSyncResource | null {
  return RESOURCE_INDEX.get(name) ?? null;
}

export function prismaDelegateName(modelName: string): string {
  return `${modelName.charAt(0).toLowerCase()}${modelName.slice(1)}`;
}

export function isSuperAdmin(user: Pick<SessionUser, "roles">): boolean {
  return hasSuperAdminRole(user.roles.map((role) => role.key));
}

export function canRead(user: SessionUser, definition: DesktopSyncResource): boolean {
  if (definition.superAdminOnly) return isSuperAdmin(user) && scopeFor(user, definition) !== null;
  const permitted =
    isSuperAdmin(user) ||
    definition.permissions.some((permission) => hasPermission(user, permission));
  if (!permitted) return false;
  return scopeFor(user, definition) !== null;
}

/** Row-level scope for this user (empty object means unrestricted). */
export function scopeFor(
  user: SessionUser,
  definition: DesktopSyncResource,
): Record<string, unknown> | null {
  if (!definition.scope) return {};
  return definition.scope(user);
}

export function canWrite(
  user: SessionUser,
  definition: DesktopSyncResource,
  operation: "CREATE" | "UPDATE" | "DELETE",
): boolean {
  if (!definition.write) return false;
  if (isSuperAdmin(user)) {
    return operation !== "DELETE" || definition.write.allowDelete !== false;
  }
  const allowed = hasPermission(
    user,
    definition.write.permissions?.[operation] ?? definition.write.permission,
  );
  if (!allowed) return false;
  return operation !== "DELETE" || definition.write.allowDelete !== false;
}

/** Readable resources for this user, used by the snapshot manifest. */
export function resourcesForUser(user: SessionUser): DesktopSyncResource[] {
  return DESKTOP_SYNC_RESOURCES.filter((definition) => canRead(user, definition));
}

/**
 * Prisma select for a resource. Sensitive fields are removed from the query
 * itself, so they never appear in the API response or the local snapshot.
 */
export function readableSelectFor(user: SessionUser, definition: DesktopSyncResource): Record<string, true> {
  const select = buildSelect(definition.name, definition.denyFields ?? []);
  if (definition.sensitiveFields) {
    const allowed =
      isSuperAdmin(user) || hasPermission(user, definition.sensitiveFields.permission);
    if (!allowed) {
      for (const field of definition.sensitiveFields.fields) delete select[field];
    }
  }
  // Never replicate fields the model does not actually have.
  const model = getDmmfModel(definition.name);
  const known = new Set(model.fields.map((field) => field.name));
  for (const key of Object.keys(select)) {
    if (!known.has(key)) delete select[key];
  }
  return select;
}

export function writableFieldsFor(definition: DesktopSyncResource): string[] {
  if (!definition.write) return [];
  const model = getDmmfModel(definition.name);
  const known = new Set(model.fields.map((field) => field.name));
  return definition.write.fields.filter((field) => known.has(field));
}
