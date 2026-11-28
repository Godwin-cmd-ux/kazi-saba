import {
  BarChart3,
  Bell,
  ClipboardCheck,
  DatabaseBackup,
  FlaskConical,
  Gem,
  Landmark,
  LayoutDashboard,
  ScrollText,
  Settings,
  ShieldCheck,
  ShoppingCart,
  UserCog,
  Users2,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import type { Dictionary } from "@/i18n";
import { hasAnyPermission } from "@/lib/rbac";
import {
  DEPARTMENT_KEYS,
  departmentKeysForRoles,
  hasSuperAdminRole,
  isAssignableRoleKey,
  type DepartmentKey,
} from "@/lib/roles";

export type NavLeaf = {
  label: string;
  href?: string;
  soon?: boolean;
};

export type NavEntry = {
  key: string;
  label: string;
  icon: LucideIcon;
  href?: string;
  soon?: boolean;
  children?: NavLeaf[];
};

export type NavGroup = {
  key: string;
  label: string;
  entries: NavEntry[];
};

const DEPARTMENT_META: Record<
  DepartmentKey,
  { labelKey: keyof Dictionary["nav"]; icon: LucideIcon }
> = {
  management: { labelKey: "management", icon: Users2 },
  engineering: { labelKey: "engineering", icon: Wrench },
  finance: { labelKey: "finance", icon: Landmark },
  chemicals: { labelKey: "chemicals", icon: FlaskConical },
  procurement: { labelKey: "procurement", icon: ShoppingCart },
  gold: { labelKey: "gold", icon: Gem },
};

const DEPARTMENT_PERMISSIONS: Record<DepartmentKey, string[]> = {
  management: ["management.employees.view", "management.performance.view"],
  engineering: ["engineering.production.view", "engineering.elution.view"],
  finance: ["finance.sales.view", "finance.payroll.view", "finance.clearance.view", "finance.tax.view"],
  chemicals: ["chemical.inventory.view"],
  procurement: ["procurement.requisitions.view", "procurement.invoices.view"],
  gold: ["gold.purchases.view", "gold.inventory.view"],
};

const PERMISSION_DEPARTMENT_CHILDREN: Record<
  DepartmentKey,
  { key: string; labelKey: keyof Dictionary["nav"] }[]
> = {
  management: [
    { key: "employees", labelKey: "employees" },
    { key: "casualWorkers", labelKey: "casualWorkers" },
    { key: "contracts", labelKey: "contracts" },
    { key: "dailyPerformance", labelKey: "dailyPerformance" },
  ],
  engineering: [
    { key: "elutionPlant", labelKey: "elutionPlant" },
    { key: "production", labelKey: "production" },
    { key: "safety", labelKey: "safety" },
    { key: "maintenance", labelKey: "maintenance" },
    { key: "machinery", labelKey: "machinery" },
  ],
  finance: [
    { key: "sales", labelKey: "sales" },
    { key: "expenses", labelKey: "expenses" },
    { key: "minerAdvances", labelKey: "minerAdvances" },
    { key: "salaryAdvances", labelKey: "salaryAdvances" },
    { key: "payroll", labelKey: "payroll" },
    { key: "debtCollection", labelKey: "debtCollection" },
    { key: "transactions", labelKey: "transactions" },
    { key: "clearance", labelKey: "clearance" },
    { key: "companyTax", labelKey: "companyTax" },
  ],
  chemicals: [
    { key: "chemicalStock", labelKey: "chemicalStock" },
    { key: "chemicalRegister", labelKey: "chemicalRegister" },
    { key: "receipts", labelKey: "receipts" },
    { key: "issues", labelKey: "issues" },
    { key: "sales", labelKey: "sales" },
    { key: "adjustments", labelKey: "adjustments" },
    { key: "movements", labelKey: "movements" },
  ],
  procurement: [
    { key: "suppliers", labelKey: "suppliers" },
    { key: "requisitions", labelKey: "requisitions" },
    { key: "rfq", labelKey: "rfq" },
    { key: "purchaseOrders", labelKey: "purchaseOrders" },
    { key: "goodsReceipts", labelKey: "goodsReceipts" },
    { key: "invoices", labelKey: "invoices" },
  ],
  gold: [
    { key: "purchases", labelKey: "purchases" },
    { key: "inventory", labelKey: "inventory" },
    { key: "transfers", labelKey: "transfers" },
    { key: "sales", labelKey: "sales" },
    { key: "kyc", labelKey: "kyc" },
    { key: "register", labelKey: "register" },
  ],
};

type DepartmentWorkflowOptions = {
  employeeWorkflows: boolean;
  permissions: string[];
};

function workflowLeaves(t: Dictionary, permissions: string[], employeeWorkflows: boolean): NavLeaf[] {
  return [
    ...(employeeWorkflows ? [
      { label: t.nav.leaveRequests, href: "/workflows/leave" },
      { label: t.nav.dailyPerformance, href: "/workflows/performance" },
    ] : []),
    ...(permissions.includes("workflows.leave.represent") ? [
      { label: t.management.leave.departmentTitle, href: "/workflows/leave/department" },
    ] : []),
  ];
}

function departmentEntry(
  key: DepartmentKey,
  label: string,
  icon: LucideIcon,
  permitted: boolean,
  t: Dictionary,
  workflows?: DepartmentWorkflowOptions,
): NavEntry | null {
  if (!permitted) return null;
  const workflowChildren = workflows
    ? workflowLeaves(t, workflows.permissions, workflows.employeeWorkflows)
    : [];
  if (key === "management") {
    return {
      key,
      label,
      icon,
      href: "/management",
      children: [
        { label: t.nav.overview, href: "/management" },
        { label: t.nav.employees, href: "/management/employees" },
        { label: t.nav.casualWorkers, href: "/management/casual-workers" },
        { label: t.nav.pastWorkers, href: "/management/past-workers" },
        { label: t.nav.contracts, href: "/management/contracts" },
        { label: t.nav.externalContracts, href: "/management/external-contracts" },
        {
          label: t.nav.dailyPerformance,
          href:
            workflows?.employeeWorkflows &&
            !workflows.permissions.includes("management.performance.view")
              ? "/workflows/performance"
              : "/management/performance",
        },
        { label: t.nav.performanceSummary, href: "/management/performance/summary" },
        {
          label: t.nav.leaveRequests,
          href:
            workflows?.employeeWorkflows && !workflows.permissions.includes("management.leave.view")
              ? "/workflows/leave"
              : "/management/leave",
        },
        ...(workflows?.permissions.includes("workflows.leave.represent") ? [
          { label: t.management.leave.departmentTitle, href: "/workflows/leave/department" },
        ] : []),
      ],
    };
  }
  if (key === "engineering") {
    return {
      key,
      label,
      icon,
      href: "/engineering",
      children: [
        { label: t.nav.overview, href: "/engineering" },
        { label: t.nav.elutionPlant, href: "/engineering/elution" },
        { label: t.nav.production, href: "/engineering/production" },
        { label: t.nav.safety, href: "/engineering/safety" },
        { label: t.nav.maintenance, href: "/engineering/maintenance" },
        { label: t.nav.machinery, href: "/engineering/machinery" },
        ...workflowChildren,
      ],
    };
  }
  if (key === "chemicals") {
    return {
      key,
      label,
      icon,
      href: "/chemicals",
      children: [
        { label: t.nav.overview, href: "/chemicals" },
        { label: t.nav.chemicalStock, href: "/chemicals/stock" },
        { label: t.nav.chemicalRegister, href: "/chemicals/register" },
        { label: t.nav.receipts, href: "/chemicals/receipts" },
        { label: t.nav.issues, href: "/chemicals/issues" },
        { label: t.nav.sales, href: "/chemicals/sales" },
        { label: t.nav.adjustments, href: "/chemicals/adjustments" },
        { label: t.nav.movements, href: "/chemicals/movements" },
        ...workflowChildren,
      ],
    };
  }
  if (key === "finance") {
    return {
      key,
      label,
      icon,
      href: "/finance",
      children: [
        { label: t.nav.overview, href: "/finance" },
        { label: t.nav.sales, href: "/finance/sales" },
        { label: t.nav.expenses, href: "/finance/expenses" },
        { label: t.nav.minerAdvances, href: "/finance/miner-advances" },
        { label: t.nav.salaryAdvances, href: "/finance/salary-advances" },
        { label: t.nav.payroll, href: "/finance/payroll" },
        { label: t.nav.debtCollection, href: "/finance/debts" },
        { label: t.nav.transactions, href: "/finance/transactions" },
        { label: t.nav.clearance, href: "/finance/clearance" },
        ...(workflows?.permissions.includes("finance.tax.view") ? [
          { label: t.nav.companyTax, href: "/finance/tax" },
        ] : []),
        ...workflowChildren,
      ],
    };
  }
  if (key === "procurement") {
    return {
      key,
      label,
      icon,
      href: "/procurement",
      children: [
        { label: t.nav.overview, href: "/procurement" },
        { label: t.nav.suppliers, href: "/procurement/suppliers" },
        { label: t.nav.requisitions, href: "/procurement/requisitions" },
        { label: t.nav.rfq, href: "/procurement/rfqs" },
        { label: t.nav.purchaseOrders, href: "/procurement/purchase-orders" },
        { label: t.nav.goodsReceipts, href: "/procurement/receipts" },
        { label: t.nav.invoices, href: "/procurement/invoices" },
        ...workflowChildren,
      ],
    };
  }
  if (key === "gold") {
    return {
      key,
      label,
      icon,
      href: "/gold",
      children: [
        { label: t.nav.overview, href: "/gold" },
        { label: t.nav.kyc, href: "/gold/kyc" },
        { label: t.nav.purchases, href: "/gold/purchases" },
        { label: t.nav.inventory, href: "/gold/inventory" },
        { label: t.nav.transfers, href: "/gold/transfers" },
        { label: t.nav.sales, href: "/gold/sales" },
        { label: t.nav.register, href: "/gold/register" },
        ...workflowChildren,
      ],
    };
  }
  const unreachable: never = key;
  return unreachable;
}

function buildSystemGroup(t: Dictionary, permissions: string[]): NavGroup {
  const can = (keys: string[]) => hasAnyPermission({ permissions }, keys);
  const system: NavEntry[] = [];

  if (can(["reports.view"])) system.push({ key: "reports", label: t.nav.reports, icon: BarChart3, href: "/system/reports" });
  if (can(["approvals.view"])) system.push({ key: "approvals", label: t.nav.approvals, icon: ClipboardCheck, href: "/system/approvals" });
  if (can(["audit.view"])) system.push({ key: "audit", label: t.nav.audit, icon: ScrollText, href: "/system/audit" });
  system.push({ key: "notifications", label: t.nav.notifications, icon: Bell, href: "/system/notifications" });
  if (can(["system.backups.view"])) system.push({ key: "backups", label: t.nav.backups, icon: DatabaseBackup, href: "/system/backups" });
  if (can(["users.manage"])) system.push({ key: "users", label: t.nav.users, icon: UserCog, href: "/system/users" });
  if (can(["roles.manage"])) system.push({ key: "roles", label: t.nav.roles, icon: ShieldCheck, href: "/system/roles" });
  if (can(["settings.manage"])) system.push({ key: "settings", label: t.nav.settings, icon: Settings, href: "/system/settings" });

  return { key: "system", label: t.nav.system, entries: system };
}

function buildPermissionNav(t: Dictionary, permissions: string[]): NavGroup[] {
  const can = (keys: string[]) => hasAnyPermission({ permissions }, keys);
  const main: NavEntry[] = [
    { key: "dashboard", label: t.nav.dashboard, icon: LayoutDashboard, href: "/dashboard" },
  ];

  main.push(
    ...DEPARTMENT_KEYS.map<NavEntry | null>((key) => {
      if (!can(DEPARTMENT_PERMISSIONS[key])) return null;
      return {
        key,
        label: t.nav[DEPARTMENT_META[key].labelKey],
        icon: DEPARTMENT_META[key].icon,
        children: PERMISSION_DEPARTMENT_CHILDREN[key].map((child) => ({
          label: t.nav[child.labelKey],
          soon: true,
        })),
      };
    }).filter((entry): entry is NavEntry => entry !== null),
  );

  return [
    { key: "main", label: t.nav.mainMenu, entries: main },
    buildSystemGroup(t, permissions),
  ];
}

export function buildNav(
  t: Dictionary,
  permissions: string[],
  roleKeys: string[] = [],
  employeeWorkflows = false,
): NavGroup[] {
  if (hasSuperAdminRole(roleKeys)) return buildPermissionNav(t, permissions);

  const assignedDepartments = departmentKeysForRoles(roleKeys);
  if (assignedDepartments.length === 0) return buildPermissionNav(t, permissions);

  const can = (keys: string[]) => hasAnyPermission({ permissions }, keys);
  const hasLegacyRole = roleKeys.some((key) => !isAssignableRoleKey(key));
  const visibleDepartments = hasLegacyRole
    ? DEPARTMENT_KEYS.filter(
        (key) => assignedDepartments.includes(key) || can(DEPARTMENT_PERMISSIONS[key]),
      )
    : assignedDepartments;
  const main: NavEntry[] = [
    { key: "dashboard", label: t.nav.overview, icon: LayoutDashboard, href: "/dashboard" },
    ...visibleDepartments
      .map((key) =>
        departmentEntry(
          key,
          t.nav[DEPARTMENT_META[key].labelKey],
          DEPARTMENT_META[key].icon,
          true,
          t,
          { employeeWorkflows, permissions },
        ),
      )
      .filter((entry): entry is NavEntry => entry !== null),
  ];

  const hasCentralLeave = main.some((entry) =>
    entry.children?.some((child) => child.href === "/management/leave"),
  );
  const hasCentralPerformance = main.some((entry) =>
    entry.children?.some((child) => child.href === "/management/performance"),
  );
  const seenWorkflowHrefs = new Set<string>();
  for (const entry of main) {
    if (!entry.children) continue;
    entry.children = entry.children.filter((child) => {
      if (!child.href?.startsWith("/workflows/")) return true;
      if (child.href === "/workflows/leave" && hasCentralLeave) return false;
      if (child.href === "/workflows/performance" && hasCentralPerformance) return false;
      if (seenWorkflowHrefs.has(child.href)) return false;
      seenWorkflowHrefs.add(child.href);
      return true;
    });
  }

  const groups: NavGroup[] = [{ key: "main", label: t.nav.mainMenu, entries: main }];
  if (hasLegacyRole) groups.push(buildSystemGroup(t, permissions));
  return groups;
}

export function flattenNav(groups: NavGroup[]): { label: string; parent: string; href?: string; soon?: boolean }[] {
  return groups.flatMap((group) =>
    group.entries.flatMap((entry) => {
      const own = entry.href
        ? [{ label: entry.label, parent: group.label, href: entry.href, soon: false }]
        : [];
      const children = (entry.children ?? []).map((child) => ({
        label: `${entry.label} · ${child.label}`,
        parent: group.label,
        href: child.href,
        soon: child.soon,
      }));
      return [...own, ...children];
    }),
  );
}
