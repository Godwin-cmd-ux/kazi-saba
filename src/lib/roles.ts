export type DepartmentKey =
  | "management"
  | "engineering"
  | "finance"
  | "chemicals"
  | "procurement"
  | "gold";

/**
 * The only role profiles that may be assigned from User Management.
 * Order is significant: it is the order shown in the Access section.
 */
export const ASSIGNABLE_ROLE_KEYS = [
  "super_admin",
  "management_officer",
  "engineering_officer",
  "finance_officer",
  "chemical_store_officer",
  "procurement_officer",
  "gold_dealing_officer",
] as const;

export type AssignableRoleKey = (typeof ASSIGNABLE_ROLE_KEYS)[number];

export const SUPER_ADMIN_ROLE_KEY: AssignableRoleKey = "super_admin";

export const DEPARTMENT_KEYS: DepartmentKey[] = [
  "management",
  "engineering",
  "finance",
  "chemicals",
  "procurement",
  "gold",
];

const ROLE_DEPARTMENT: Record<AssignableRoleKey, DepartmentKey | null> = {
  super_admin: null,
  management_officer: "management",
  engineering_officer: "engineering",
  finance_officer: "finance",
  chemical_store_officer: "chemicals",
  procurement_officer: "procurement",
  gold_dealing_officer: "gold",
};

const ASSIGNABLE_ROLE_RANK = new Map<string, number>(
  ASSIGNABLE_ROLE_KEYS.map((key, index) => [key, index]),
);

export function isAssignableRoleKey(key: string): key is AssignableRoleKey {
  return ASSIGNABLE_ROLE_RANK.has(key);
}

export function assignableRoleRank(key: string): number {
  return ASSIGNABLE_ROLE_RANK.get(key) ?? Number.MAX_SAFE_INTEGER;
}

export function hasSuperAdminRole(roleKeys: string[]): boolean {
  return roleKeys.includes(SUPER_ADMIN_ROLE_KEY);
}

/**
 * Super Administrator already owns every permission, so it must never be
 * combined with another assignable role.
 */
export function violatesSuperAdminExclusivity(roleKeys: string[]): boolean {
  const unique = [...new Set(roleKeys)];
  return unique.length > 1 && unique.includes(SUPER_ADMIN_ROLE_KEY);
}

/**
 * Returns the departmental navigation keys granted by the assignable roles.
 * Legacy roles are ignored here; callers fall back to permission-based access.
 */
export function departmentKeysForRoles(roleKeys: string[]): DepartmentKey[] {
  const granted = new Set<DepartmentKey>();
  for (const key of roleKeys) {
    if (!isAssignableRoleKey(key)) continue;
    const department = ROLE_DEPARTMENT[key];
    if (department) granted.add(department);
  }
  return DEPARTMENT_KEYS.filter((department) => granted.has(department));
}

export function roleDepartment(key: string): DepartmentKey | null {
  return isAssignableRoleKey(key) ? ROLE_DEPARTMENT[key] : null;
}
