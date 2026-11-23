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

const departmentChildren: Record<string, { key: string; labelKey: keyof Dictionary["nav"] }[]> = {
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

function departmentEntry(
  key: keyof typeof departmentChildren,
  label: string,
  icon: LucideIcon,
  permitted: boolean,
  t: Dictionary,
): NavEntry | null {
  if (!permitted) return null;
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
        { label: t.nav.dailyPerformance, href: "/management/performance" },
        { label: t.nav.performanceSummary, href: "/management/performance/summary" },
        { label: t.nav.leaveRequests, href: "/management/leave" },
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
      ],
    };
  }
  return {
    key,
    label,
    icon,
    children: departmentChildren[key].map((child) => ({
      label: t.nav[child.labelKey],
      soon: true,
    })),
  };
}

export function buildNav(t: Dictionary, permissions: string[]): NavGroup[] {
  const can = (keys: string[]) => hasAnyPermission({ permissions }, keys);

  const main: NavEntry[] = [
    { key: "dashboard", label: t.nav.dashboard, icon: LayoutDashboard, href: "/dashboard" },
  ];

  const departments = [
    departmentEntry(
      "management",
      t.nav.management,
      Users2,
      can(["management.employees.view", "management.performance.view"]),
      t,
    ),
    departmentEntry(
      "engineering",
      t.nav.engineering,
      Wrench,
      can(["engineering.production.view", "engineering.elution.view"]),
      t,
    ),
    departmentEntry(
      "finance",
      t.nav.finance,
      Landmark,
      can(["finance.sales.view", "finance.payroll.view"]),
      t,
    ),
    departmentEntry(
      "chemicals",
      t.nav.chemicals,
      FlaskConical,
      can(["chemical.inventory.view"]),
      t,
    ),
    departmentEntry(
      "procurement",
      t.nav.procurement,
      ShoppingCart,
      can(["procurement.requisitions.view", "procurement.invoices.view"]),
      t,
    ),
    departmentEntry("gold", t.nav.gold, Gem, can(["gold.purchases.view", "gold.inventory.view"]), t),
  ].filter((entry): entry is NavEntry => entry !== null);

  main.push(...departments);

  const system: NavEntry[] = [];
  if (can(["reports.view"])) system.push({ key: "reports", label: t.nav.reports, icon: BarChart3, href: "/system/reports" });
  if (can(["approvals.view"])) system.push({ key: "approvals", label: t.nav.approvals, icon: ClipboardCheck, href: "/system/approvals" });
  if (can(["audit.view"])) system.push({ key: "audit", label: t.nav.audit, icon: ScrollText, href: "/system/audit" });
  system.push({ key: "notifications", label: t.nav.notifications, icon: Bell, href: "/system/notifications" });
  if (can(["system.backups.view"])) system.push({ key: "backups", label: t.nav.backups, icon: DatabaseBackup, href: "/system/backups" });
  if (can(["users.manage"])) system.push({ key: "users", label: t.nav.users, icon: UserCog, href: "/system/users" });
  if (can(["roles.manage"])) system.push({ key: "roles", label: t.nav.roles, icon: ShieldCheck, href: "/system/roles" });
  if (can(["settings.manage"])) system.push({ key: "settings", label: t.nav.settings, icon: Settings, href: "/system/settings" });

  return [
    { key: "main", label: t.nav.mainMenu, entries: main },
    { key: "system", label: t.nav.system, entries: system },
  ];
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
