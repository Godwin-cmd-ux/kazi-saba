import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  FlaskConical,
  Gem,
  Landmark,
  ScrollText,
  ShoppingCart,
  Users2,
  type LucideIcon,
} from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { StatCard } from "@/components/ui/stat-card";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatTzs } from "@/lib/hr/format";
import { gramsWithUnit } from "@/lib/gold/format";
import { totalCustody } from "@/lib/gold/ledger";
import { getApprovalSections, totalPending } from "@/lib/system/approvals";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.system.reports.title };
}

type ReportCard = {
  key: "management" | "finance" | "chemicals" | "procurement" | "gold" | "audit";
  href: string;
  icon: LucideIcon;
  tone: "navy" | "orange" | "success" | "warning";
};

export default async function ReportsPage() {
  const [{ t, locale }, user] = await Promise.all([getDictionary(), requireUser()]);
  assertPageAccess(user, ["reports.view"]);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const r = t.system.reports;

  const canManagement =
    canDo(user, "management.performance.view") || canDo(user, "management.employees.view");
  const canFinance = canDo(user, "finance.sales.view") || canDo(user, "finance.payroll.view");
  const canChemicals = canDo(user, "chemical.inventory.view");
  const canProcurement = canDo(user, "procurement.purchase_orders.view");
  const canGold = canDo(user, "gold.inventory.view") || canDo(user, "gold.register.view");
  const canAudit = canDo(user, "audit.view");
  const canApprovals = canDo(user, "approvals.view");

  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));

  const [employees, custody, batches, openOrders, ledger, sections] = await Promise.all([
    canManagement ? prisma.employee.count({ where: { status: "ACTIVE" } }) : Promise.resolve(null),
    canGold ? totalCustody(prisma) : Promise.resolve(null),
    canChemicals ? prisma.chemicalBatch.count() : Promise.resolve(null),
    canProcurement
      ? prisma.purchaseOrder.count({ where: { status: "APPROVED" } })
      : Promise.resolve(null),
    canFinance
      ? prisma.financeLedgerEntry.groupBy({
          by: ["direction"],
          where: { entryDate: { gte: monthStart, lt: nextMonth } },
          _sum: { amount: true },
        })
      : Promise.resolve(null),
    canApprovals ? getApprovalSections(user, localeKey) : Promise.resolve(null),
  ]);

  let ledgerNet: number | null = null;
  if (ledger) {
    ledgerNet = 0;
    for (const group of ledger) {
      const amount = Number(group._sum.amount ?? 0);
      ledgerNet += group.direction === "INFLOW" ? amount : -amount;
    }
  }
  const pending = sections ? totalPending(sections) : null;

  const cards: ReportCard[] = [
    { key: "management", href: "/management/performance/summary", icon: Users2, tone: "navy" },
    { key: "finance", href: "/finance/transactions", icon: Landmark, tone: "success" },
    { key: "chemicals", href: "/chemicals/register", icon: FlaskConical, tone: "warning" },
    { key: "procurement", href: "/procurement/purchase-orders", icon: ShoppingCart, tone: "orange" },
    { key: "gold", href: "/gold/register", icon: Gem, tone: "warning" },
    { key: "audit", href: "/system/audit", icon: ScrollText, tone: "navy" },
  ];
  const visibleCards = cards.filter((card) => {
    switch (card.key) {
      case "management":
        return canManagement;
      case "finance":
        return canFinance;
      case "chemicals":
        return canChemicals;
      case "procurement":
        return canProcurement;
      case "gold":
        return canGold;
      case "audit":
        return canAudit;
      default:
        return false;
    }
  });

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <ReportPageHeader
        eyebrow={t.system.eyebrow}
        title={r.title}
        printTitle={r.title}
        printLabel={t.common.print}
        printPeriod={new Intl.DateTimeFormat(localeKey, { month: "long", year: "numeric", timeZone: "Africa/Dar_es_Salaam" }).format(now)}
        description={r.body}
        backHref="/dashboard"
        backLabel={t.system.back}
      />

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {employees !== null ? <StatCard icon={Users2} label={r.kpis.activeEmployees} value={employees} /> : null}
        {custody ? (
          <StatCard
            icon={Gem}
            label={r.kpis.goldCustody}
            value={gramsWithUnit(custody.fine, localeKey)}
            hint={gramsWithUnit(custody.gross, localeKey)}
            tone="warning"
          />
        ) : null}
        {batches !== null ? (
          <StatCard icon={FlaskConical} label={r.kpis.chemicalBatches} value={batches} tone="orange" />
        ) : null}
        {openOrders !== null ? (
          <StatCard icon={ShoppingCart} label={r.kpis.openOrders} value={openOrders} tone="navy" />
        ) : null}
        {ledgerNet !== null ? (
          <StatCard
            icon={Landmark}
            label={r.kpis.ledgerNet}
            value={formatTzs(ledgerNet)}
            tone={ledgerNet >= 0 ? "success" : "warning"}
          />
        ) : null}
        {pending !== null ? (
          <StatCard icon={BarChart3} label={r.kpis.pendingApprovals} value={pending} tone="warning" />
        ) : null}
      </section>

      <section className="print-hidden space-y-3">
        <div>
          <h2 className="text-[15px] font-semibold text-navy">{r.cardsTitle}</h2>
          <p className="mt-1 text-[12.5px] text-muted">{r.cardsBody}</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {visibleCards.map((card) => {
            const copy = r.cards[card.key];
            const Icon = card.icon;
            return (
              <Link
                key={card.key}
                href={card.href}
                className="card group flex items-start gap-3 p-4 transition-colors hover:border-navy-200 sm:p-5"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-navy-100/70 text-navy">
                  <Icon className="h-[18px] w-[18px]" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13.5px] font-semibold text-navy">{copy.title}</span>
                  <span className="mt-1 block text-[12px] leading-5 text-muted">{copy.body}</span>
                  <span className="mt-2 inline-flex items-center gap-1 text-[12px] font-semibold text-orange-700">
                    {r.open}
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
                  </span>
                </span>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
