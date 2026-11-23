import type { SessionUser } from "@/lib/auth/session";

export function hasPermission(user: Pick<SessionUser, "permissions">, key: string): boolean {
  return user.permissions.includes(key);
}

export function hasAnyPermission(
  user: Pick<SessionUser, "permissions">,
  keys: string[],
): boolean {
  return keys.some((key) => user.permissions.includes(key));
}

export type DepartmentGate = {
  code: "MGMT" | "ENG" | "FIN" | "CHEM" | "PMU" | "GOLD";
  permissions: string[];
};

export const DEPARTMENT_GATES: DepartmentGate[] = [
  { code: "MGMT", permissions: ["management.employees.view", "management.performance.view"] },
  { code: "ENG", permissions: ["engineering.production.view", "engineering.elution.view"] },
  { code: "FIN", permissions: ["finance.sales.view", "finance.payroll.view"] },
  { code: "CHEM", permissions: ["chemical.inventory.view"] },
  { code: "PMU", permissions: ["procurement.requisitions.view", "procurement.invoices.view"] },
  { code: "GOLD", permissions: ["gold.purchases.view", "gold.inventory.view"] },
];

export function canAccessDepartment(
  user: Pick<SessionUser, "permissions">,
  code: DepartmentGate["code"],
): boolean {
  const gate = DEPARTMENT_GATES.find((entry) => entry.code === code);
  return gate ? hasAnyPermission(user, gate.permissions) : false;
}
