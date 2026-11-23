import { prisma } from "@/lib/db";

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
