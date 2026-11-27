import { prisma } from "@/lib/db";
import { ASSIGNABLE_ROLE_KEYS, assignableRoleRank } from "@/lib/roles";

export type AssignableRoleOption = {
  id: string;
  key: string;
  name: string;
  nameSw: string;
};

/**
 * Returns only the seven roles that may be assigned from User Management,
 * in the canonical order defined by the role catalogue.
 */
export async function assignableRoleOptions(): Promise<AssignableRoleOption[]> {
  const roles = await prisma.role.findMany({
    where: { key: { in: [...ASSIGNABLE_ROLE_KEYS] } },
    select: { id: true, key: true, name: true, nameSw: true },
  });
  return roles.sort((a, b) => assignableRoleRank(a.key) - assignableRoleRank(b.key));
}

export type PermissionGroup = {
  module: string;
  items: { id: string; key: string; label: string }[];
};

const MODULE_ORDER = [
  "dashboard",
  "management",
  "engineering",
  "chemical",
  "finance",
  "procurement",
  "gold",
  "approvals",
  "reports",
  "audit",
  "users",
  "roles",
  "settings",
  "system",
];

export async function permissionGroups(): Promise<PermissionGroup[]> {
  const permissions = await prisma.permission.findMany({
    orderBy: [{ module: "asc" }, { key: "asc" }],
    select: { id: true, key: true, module: true, label: true },
  });
  const groups = new Map<string, PermissionGroup["items"]>();
  for (const permission of permissions) {
    const items = groups.get(permission.module) ?? [];
    items.push({ id: permission.id, key: permission.key, label: permission.label });
    groups.set(permission.module, items);
  }
  const rank = (module: string) => {
    const index = MODULE_ORDER.indexOf(module);
    return index === -1 ? MODULE_ORDER.length : index;
  };
  return [...groups.entries()]
    .map(([module, items]) => ({ module, items }))
    .sort((a, b) => rank(a.module) - rank(b.module) || a.module.localeCompare(b.module));
}
