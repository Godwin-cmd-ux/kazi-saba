import { notFound } from "next/navigation";
import type { SessionUser } from "@/lib/auth/session";
import { canAccessDepartment, hasAnyPermission, hasPermission } from "@/lib/rbac";
import {
  DEPARTMENT_KEYS,
  departmentKeysForRoles,
  hasSuperAdminRole,
  isAssignableRoleKey,
  type DepartmentKey,
} from "@/lib/roles";
import { isDepartmentalEmployee } from "@/lib/hr/departments";

export function assertPageAccess(user: SessionUser, keys: string[]): void {
  if (!hasAnyPermission(user, keys)) notFound();
}

export function canDo(user: SessionUser, key: string): boolean {
  return hasPermission(user, key);
}

export function canBypassMakerChecker(user: SessionUser): boolean {
  return hasSuperAdminRole(user.roles.map((role) => role.key));
}

const DEPARTMENT_GATE_CODES: Record<
  DepartmentKey,
  "MGMT" | "ENG" | "FIN" | "CHEM" | "PMU" | "GOLD"
> = {
  management: "MGMT",
  engineering: "ENG",
  finance: "FIN",
  chemicals: "CHEM",
  procurement: "PMU",
  gold: "GOLD",
};

export function hasDepartmentAccess(user: SessionUser, department: DepartmentKey): boolean {
  const roleKeys = user.roles.map((role) => role.key);
  if (hasSuperAdminRole(roleKeys)) return true;

  const assignedDepartments = departmentKeysForRoles(roleKeys);
  if (assignedDepartments.includes(department)) return true;

  const hasLegacyRole = roleKeys.some((key) => !isAssignableRoleKey(key));
  return hasLegacyRole && canAccessDepartment(user, DEPARTMENT_GATE_CODES[department]);
}

export function assertDepartmentAccess(user: SessionUser, department: DepartmentKey): void {
  if (!hasDepartmentAccess(user, department)) notFound();
}

export function authorizedEmployeeDepartmentCodes(user: SessionUser): string[] {
  return DEPARTMENT_KEYS.filter((department) => hasDepartmentAccess(user, department)).map(
    (department) => DEPARTMENT_GATE_CODES[department],
  );
}

/**
 * Department codes whose employees this user may record management leave or
 * daily performance for: the departments they administer, plus "Other" for any
 * HR officer. Management entry used to be limited to "Other", which holds no
 * employees, so those forms could never be submitted.
 */
export function recordableDepartmentCodes(user: SessionUser): string[] {
  const codes = authorizedEmployeeDepartmentCodes(user);
  const mayRecord =
    hasPermission(user, "management.leave.request") ||
    hasPermission(user, "management.performance.submit") ||
    hasSuperAdminRole(user.roles.map((role) => role.key));
  if (mayRecord) codes.push("OTHER");
  return codes;
}

/** Whether management may record an entry for an employee of that department. */
export function canRecordForEmployee(user: SessionUser, departmentCode: string): boolean {
  return recordableDepartmentCodes(user).includes(departmentCode);
}

export function canUseEmployeeWorkflows(user: SessionUser): boolean {
  return Boolean(
    user.employee?.status === "ACTIVE" &&
      isDepartmentalEmployee(user.employee.department.code),
  );
}

export function assertEmployeeWorkflowAccess(user: SessionUser, permission: string): void {
  if (!hasPermission(user, permission) || !canUseEmployeeWorkflows(user)) notFound();
}

export function canViewOwnLeave(user: SessionUser, employeeId: string): boolean {
  return canUseEmployeeWorkflows(user) && user.employee?.id === employeeId;
}

export function canViewOwnPerformance(user: SessionUser, employeeId: string | null): boolean {
  return Boolean(
    employeeId &&
      canUseEmployeeWorkflows(user) &&
      user.employee?.id === employeeId &&
      hasPermission(user, "workflows.performance.view"),
  );
}

export function canViewHrDocument(
  user: SessionUser,
  document: {
    employeeId: string | null;
    externalContractId: string | null;
    performanceReport: { employeeId: string | null } | null;
  },
): boolean {
  if (document.externalContractId) {
    return hasPermission(user, "management.external_contracts.view") && hasDepartmentAccess(user, "management");
  }
  if (
    hasPermission(user, "management.documents.view") &&
    hasDepartmentAccess(user, "management")
  ) {
    return true;
  }
  return canViewOwnPerformance(user, document.performanceReport?.employeeId ?? null);
}
