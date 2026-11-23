import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  ClipboardCheck,
  ClipboardList,
  FileText,
  Receipt,
  ShoppingCart,
  Truck,
  Users2,
  Workflow,
} from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { ColumnChart, DonutChart, type ChartTone } from "@/components/ui/charts";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { countByDay, recentDayBuckets, seriesStart } from "@/lib/charts";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.procurement.overview.title };
}

export default async function ProcurementOverviewPage() {
  const [{ t, locale }, user] = await Promise.all([getDictionary(), requireUser()]);
  assertPageAccess(user, ["procurement.requisitions.view", "procurement.invoices.view"]);

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const trendBuckets = recentDayBuckets(7, localeKey);
  const trendStart = seriesStart(trendBuckets);

  const [
    openRequisitions,
    openRfqs,
    ordersToApprove,
    invoicesToPay,
    activeSuppliers,
    requisitionGroups,
    requisitionTrendRows,
  ] = await Promise.all([
    prisma.requisition.count({ where: { status: "SUBMITTED" } }),
    prisma.rfq.count({ where: { status: "OPEN" } }),
    prisma.purchaseOrder.count({ where: { status: "SUBMITTED" } }),
    prisma.supplierInvoice.count({ where: { status: "APPROVED" } }),
    prisma.supplier.count({ where: { isActive: true } }),
    prisma.requisition.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.requisition.findMany({
      where: { requestDate: { gte: trendStart } },
      select: { requestDate: true },
    }),
  ]);

  const statusTones: Record<string, ChartTone> = {
    SUBMITTED: "warning",
    APPROVED: "success",
    REJECTED: "danger",
  };
  const statusMix: { label: string; value: number; tone: ChartTone }[] = requisitionGroups.map(
    (group) => ({
      label: t.procurement.requisitions.statuses[group.status],
      value: group._count._all,
      tone: statusTones[group.status] ?? "steel",
    }),
  );
  const requisitionByDay = countByDay(requisitionTrendRows, (row) => row.requestDate, trendBuckets);
  const requisitionTrend = trendBuckets.map((bucket, index) => ({
    label: bucket.label,
    value: requisitionByDay[index],
  }));

  const stats = [
    { label: t.procurement.overview.openRequisitions, value: openRequisitions, href: "/procurement/requisitions?status=SUBMITTED", icon: ClipboardList },
    { label: t.procurement.overview.openRfqs, value: openRfqs, href: "/procurement/rfqs?status=OPEN", icon: FileText },
    { label: t.procurement.overview.ordersToApprove, value: ordersToApprove, href: "/procurement/purchase-orders?status=SUBMITTED", icon: ClipboardCheck },
    { label: t.procurement.overview.invoicesToPay, value: invoicesToPay, href: "/procurement/invoices?status=APPROVED", icon: Receipt },
    { label: t.procurement.overview.activeSuppliers, value: activeSuppliers, href: "/procurement/suppliers", icon: Users2 },
  ];

  const steps = Object.values(t.procurement.overview.steps);

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <PageHeader
        eyebrow={t.procurement.eyebrow}
        title={t.procurement.title}
        description={t.procurement.body}
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <Link key={stat.label} href={stat.href} className="card block p-4 transition hover:border-orange-200">
              <div className="flex items-start justify-between gap-2">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-canvas text-navy">
                  <Icon className="h-4 w-4" aria-hidden />
                </span>
                <span className="text-[22px] font-semibold leading-none text-navy">{stat.value}</span>
              </div>
              <p className="mt-3 text-[12px] leading-5 text-muted">{stat.label}</p>
            </Link>
          );
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card">
          <div className="border-b border-line px-5 py-4 sm:px-6">
            <h2 className="section-title">{t.procurement.overview.statusMixTitle}</h2>
            <p className="mt-0.5 text-[12px] leading-5 text-muted">
              {t.procurement.overview.statusMixBody}
            </p>
          </div>
          <DonutChart items={statusMix} emptyLabel={t.procurement.overview.statusMixEmpty} />
        </section>
        <section className="card lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4 sm:px-6">
            <div>
              <h2 className="section-title">{t.procurement.overview.trendTitle}</h2>
              <p className="mt-0.5 text-[12px] leading-5 text-muted">{t.procurement.overview.trendBody}</p>
            </div>
            <Link
              href="/procurement/requisitions"
              className="text-[12.5px] font-semibold text-orange-700 underline-offset-4 hover:underline"
            >
              {t.common.viewAll}
            </Link>
          </div>
          <ColumnChart items={requisitionTrend} emptyLabel={t.procurement.overview.trendEmpty} />
        </section>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <section className="card lg:col-span-2">
          <div className="border-b border-line px-5 py-4 sm:px-6">
            <div className="flex items-center gap-2">
              <Workflow className="h-4 w-4 text-orange-600" aria-hidden />
              <h2 className="section-title">{t.procurement.overview.pipelineTitle}</h2>
            </div>
            <p className="mt-1 text-[12.5px] leading-5 text-muted">{t.procurement.overview.pipelineBody}</p>
          </div>
          <ol className="grid gap-x-6 gap-y-3 p-5 sm:grid-cols-2 sm:p-6">
            {steps.map((step, index) => (
              <li key={step} className="flex items-start gap-3">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-navy text-[11px] font-bold text-white">
                  {index + 1}
                </span>
                <span className="pt-0.5 text-[12.5px] leading-5 text-ink">{step}</span>
              </li>
            ))}
          </ol>
        </section>

        <aside className="space-y-5">
          <section className="card">
            <div className="border-b border-line px-5 py-4">
              <div className="flex items-center gap-2">
                <ShoppingCart className="h-4 w-4 text-orange-600" aria-hidden />
                <h2 className="section-title">{t.procurement.overview.quickTitle}</h2>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-muted">{t.procurement.overview.quickBody}</p>
            </div>
            <ul className="divide-y divide-line">
              {[
                { label: t.procurement.requisitions.new, href: "/procurement/requisitions/new" },
                { label: t.procurement.suppliers.new, href: "/procurement/suppliers/new" },
                { label: t.procurement.receipts.new, href: "/procurement/receipts/new" },
                { label: t.procurement.invoices.new, href: "/procurement/invoices/new" },
              ].map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="flex items-center justify-between gap-3 px-5 py-3 text-[12.5px] font-medium text-navy hover:bg-canvas"
                  >
                    {item.label}
                    <ArrowRight className="h-3.5 w-3.5 text-muted" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <section className="card card-pad">
            <div className="flex items-center gap-2">
              <Truck className="h-4 w-4 text-success" aria-hidden />
              <h2 className="text-[13px] font-semibold text-navy">{t.procurement.receipts.title}</h2>
            </div>
            <p className="mt-1.5 text-[12px] leading-5 text-muted">{t.procurement.receipts.body}</p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <Badge tone="navy">{t.procurement.receipts.statuses.PENDING}</Badge>
              <Badge tone="success">{t.procurement.receipts.statuses.POSTED}</Badge>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
