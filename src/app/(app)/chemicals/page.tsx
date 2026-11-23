import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  ArrowRightLeft,
  CalendarClock,
  ClipboardList,
  FlaskConical,
  Layers,
  Plus,
} from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { StatCard } from "@/components/ui/stat-card";
import { ColumnChart, DonutChart, type ChartTone } from "@/components/ui/charts";
import { Badge } from "@/components/ui/badge";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatDay } from "@/lib/hr/format";
import { stockSnapshot } from "@/lib/chemicals/ledger";
import { expiryState, formatQty, quantityWithUnit } from "@/lib/chemicals/format";
import { countByDay, recentDayBuckets, seriesStart } from "@/lib/charts";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.chemicals.title };
}

export default async function ChemicalsOverviewPage() {
  const [{ t, locale }, user] = await Promise.all([getDictionary(), requireUser()]);
  assertPageAccess(user, ["chemical.inventory.view"]);

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const trendBuckets = recentDayBuckets(7, localeKey);
  const trendStart = seriesStart(trendBuckets);

  const [chemicals, batches, pendingReceipts, pendingIssues, pendingAdjustments, recentMovements, movementTrendRows] =
    await Promise.all([
      prisma.chemical.count({ where: { isActive: true } }),
      prisma.chemicalBatch.findMany({
        include: { chemical: true, location: true },
        orderBy: [{ createdAt: "desc" }],
      }),
      prisma.chemicalReceipt.count({ where: { status: "PENDING" } }),
      prisma.chemicalIssue.count({ where: { status: "PENDING" } }),
      prisma.chemicalAdjustment.count({ where: { status: "PENDING" } }),
      prisma.chemicalMovement.findMany({
        include: {
          chemical: { select: { name: true, code: true, baseUnit: true } },
          batch: { select: { batchNumber: true } },
          createdBy: { select: { fullName: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 6,
      }),
      prisma.chemicalMovement.findMany({
        where: { createdAt: { gte: trendStart } },
        select: { createdAt: true },
      }),
    ]);

  const { balances } = await stockSnapshot(
    prisma,
    batches.map((batch) => batch.id),
  );

  const inStock = batches.filter((batch) => (balances.get(batch.id) ?? 0) > 0);
  const lowStock = inStock.filter((batch) => {
    const available = balances.get(batch.id) ?? 0;
    return batch.chemical.reorderLevel !== null && available < Number(batch.chemical.reorderLevel);
  });
  const expiring = inStock.filter((batch) => {
    const state = expiryState(batch.expiryDate);
    return state === "EXPIRED" || state === "EXPIRING";
  });
  const attention = [...lowStock, ...expiring.filter((batch) => !lowStock.includes(batch))].slice(0, 6);

  const lowIds = new Set(lowStock.map((batch) => batch.id));
  const expiringOnly = expiring.filter((batch) => !lowIds.has(batch.id)).length;
  const stockMix: { label: string; value: number; tone: ChartTone }[] = [
    {
      label: t.chemicals.overview.stockHealthy,
      value: Math.max(0, inStock.length - lowStock.length - expiringOnly),
      tone: "success",
    },
    { label: t.chemicals.overview.lowStock, value: lowStock.length, tone: "warning" },
    { label: t.chemicals.overview.expiring, value: expiringOnly, tone: "danger" },
  ];
  const movementByDay = countByDay(movementTrendRows, (row) => row.createdAt, trendBuckets);
  const movementTrend = trendBuckets.map((bucket, index) => ({
    label: bucket.label,
    value: movementByDay[index],
  }));

  const quickActions = [
    {
      href: "/chemicals/receipts/new",
      label: t.chemicals.newReceipt,
      icon: ClipboardList,
      allowed: canDo(user, "chemical.receipts.create"),
    },
    {
      href: "/chemicals/issues/new",
      label: t.chemicals.newIssue,
      icon: ArrowRightLeft,
      allowed: canDo(user, "chemical.issues.create"),
    },
    {
      href: "/chemicals/sales/new",
      label: t.chemicals.newSale,
      icon: FlaskConical,
      allowed: canDo(user, "chemical.sales.create"),
    },
    {
      href: "/chemicals/adjustments/new",
      label: t.chemicals.newAdjustment,
      icon: Layers,
      allowed: canDo(user, "chemical.adjustments.create"),
    },
    {
      href: "/chemicals/register/new",
      label: t.chemicals.addChemical,
      icon: Plus,
      allowed: canDo(user, "chemical.chemicals.manage"),
    },
  ].filter((action) => action.allowed);

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader
        eyebrow={t.chemicals.eyebrow}
        title={t.chemicals.title}
        description={t.chemicals.body}
        actions={
          canDo(user, "chemical.receipts.create") ? (
            <Link href="/chemicals/receipts/new" className={buttonClasses({ variant: "navy" })}>
              <ClipboardList className="h-4 w-4" aria-hidden />
              {t.chemicals.newReceipt}
            </Link>
          ) : null
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard
          icon={FlaskConical}
          label={t.chemicals.kpis.chemicals}
          value={chemicals}
          tone="navy"
          hint={t.chemicals.kpis.chemicalsHint}
          href="/chemicals/register"
        />
        <StatCard
          icon={Layers}
          label={t.chemicals.kpis.batches}
          value={inStock.length}
          tone="success"
          hint={t.chemicals.kpis.batchesHint}
          href="/chemicals/stock"
        />
        <StatCard
          icon={AlertTriangle}
          label={t.chemicals.kpis.lowStock}
          value={lowStock.length}
          tone={lowStock.length > 0 ? "warning" : "success"}
          hint={t.chemicals.kpis.lowStockHint}
          href="/chemicals/stock?status=LOW"
        />
        <StatCard
          icon={CalendarClock}
          label={t.chemicals.kpis.expiring}
          value={expiring.length}
          tone={expiring.length > 0 ? "warning" : "success"}
          hint={t.chemicals.kpis.expiringHint}
          href="/chemicals/stock?status=EXPIRING"
        />
        <StatCard
          icon={ClipboardList}
          label={t.chemicals.kpis.pendingReceipts}
          value={pendingReceipts}
          tone={pendingReceipts > 0 ? "warning" : "navy"}
          hint={t.chemicals.kpis.pendingReceiptsHint}
          href="/chemicals/receipts?status=PENDING"
        />
        <StatCard
          icon={ArrowRightLeft}
          label={t.chemicals.kpis.pendingIssues}
          value={pendingIssues}
          tone={pendingIssues > 0 ? "warning" : "navy"}
          hint={t.chemicals.kpis.pendingIssuesHint}
          href="/chemicals/issues?status=PENDING"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card">
          <div className="border-b border-line px-5 py-4 sm:px-6">
            <h2 className="section-title">{t.chemicals.overview.stockHealthTitle}</h2>
            <p className="mt-0.5 text-[12px] leading-5 text-muted">
              {t.chemicals.overview.stockHealthBody}
            </p>
          </div>
          <DonutChart items={stockMix} emptyLabel={t.chemicals.overview.stockHealthEmpty} />
        </section>
        <section className="card lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4 sm:px-6">
            <div>
              <h2 className="section-title">{t.chemicals.overview.movementTrendTitle}</h2>
              <p className="mt-0.5 text-[12px] leading-5 text-muted">
                {t.chemicals.overview.movementTrendBody}
              </p>
            </div>
            <Link
              href="/chemicals/movements"
              className="text-[12.5px] font-semibold text-orange-700 underline-offset-4 hover:underline"
            >
              {t.common.viewAll}
            </Link>
          </div>
          <ColumnChart items={movementTrend} emptyLabel={t.chemicals.overview.movementTrendEmpty} />
        </section>
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="section-title">{t.chemicals.overview.attention}</h2>
                <p className="mt-0.5 text-[12px] text-muted">
                  {t.chemicals.overview.lowStock} · {t.chemicals.overview.expiring}
                </p>
              </div>
              <Link
                href="/chemicals/stock"
                className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-orange-700 underline-offset-4 hover:underline"
              >
                {t.common.viewAll}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </div>
            {attention.length === 0 ? (
              <p className="px-5 py-8 text-center text-[12.5px] text-muted">
                {t.chemicals.overview.attentionEmpty}
              </p>
            ) : (
              <ul className="divide-y divide-line px-5 sm:px-6">
                {attention.map((batch) => {
                  const available = balances.get(batch.id) ?? 0;
                  const unit = t.chemicals.units[batch.chemical.baseUnit];
                  const state = expiryState(batch.expiryDate);
                  const belowReorder =
                    batch.chemical.reorderLevel !== null &&
                    available < Number(batch.chemical.reorderLevel);
                  return (
                    <li key={batch.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                      <div className="min-w-0">
                        <Link
                          href={`/chemicals/batches/${batch.id}`}
                          className="truncate text-[13px] font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {batch.chemical.name}
                        </Link>
                        <p className="mt-0.5 text-[11.5px] text-muted">
                          {batch.batchNumber} · {batch.location.name}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {belowReorder ? <Badge tone="warning">{t.chemicals.stock.belowReorder}</Badge> : null}
                        {state === "EXPIRED" ? (
                          <Badge tone="danger">{t.chemicals.stock.expired}</Badge>
                        ) : state === "EXPIRING" ? (
                          <Badge tone="orange">{t.chemicals.stock.expiringSoon}</Badge>
                        ) : null}
                        <span className="text-[12px] font-semibold tabular-nums text-navy">
                          {quantityWithUnit(available, unit, localeKey)}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.chemicals.overview.recentMovements}</h2>
              <Link
                href="/chemicals/movements"
                className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-orange-700 underline-offset-4 hover:underline"
              >
                {t.common.viewAll}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </div>
            {recentMovements.length === 0 ? (
              <p className="px-5 py-8 text-center text-[12.5px] text-muted">
                {t.chemicals.overview.movementsEmpty}
              </p>
            ) : (
              <ul className="divide-y divide-line px-5 sm:px-6">
                {recentMovements.map((movement) => {
                  const inbound =
                    movement.type === "RECEIPT" || movement.type === "ADJUSTMENT_POSITIVE";
                  return (
                    <li key={movement.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold text-ink">
                          {movement.chemical.code} · {movement.batch.batchNumber}
                        </p>
                        <p className="mt-0.5 text-[11.5px] text-muted">
                          {t.chemicals.movements.types[movement.type as keyof typeof t.chemicals.movements.types]} ·{" "}
                          {formatDay(movement.createdAt, localeKey)}
                          {movement.createdBy ? ` · ${movement.createdBy.fullName}` : ""}
                        </p>
                      </div>
                      <span
                        className={`text-[12.5px] font-bold tabular-nums ${
                          inbound ? "text-success" : "text-danger"
                        }`}
                      >
                        {inbound ? "+" : "−"}
                        {formatQty(movement.quantity)} {t.chemicals.units[movement.chemical.baseUnit]}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        <aside className="space-y-5">
          {quickActions.length > 0 ? (
            <section className="card">
              <div className="border-b border-line px-5 py-4">
                <h2 className="section-title">{t.chemicals.quickActions}</h2>
              </div>
              <ul className="divide-y divide-line px-2 py-1">
                {quickActions.map((action) => {
                  const Icon = action.icon;
                  return (
                    <li key={action.href}>
                      <Link
                        href={action.href}
                        className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-[12.5px] font-medium text-ink transition-colors hover:bg-canvas hover:text-navy"
                      >
                        <span className="grid h-7 w-7 place-items-center rounded-md bg-canvas text-navy">
                          <Icon className="h-3.5 w-3.5" aria-hidden />
                        </span>
                        {action.label}
                        <Plus className="ml-auto h-3.5 w-3.5 text-muted/60" aria-hidden />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          <section className="card">
            <div className="border-b border-line px-5 py-4">
              <h2 className="section-title">{t.chemicals.overview.pendingReceipts}</h2>
            </div>
            <ul className="divide-y divide-line px-5">
              <li className="flex items-center justify-between gap-3 py-3">
                <span className="text-[12.5px] text-ink">{t.chemicals.overview.pendingReceipts}</span>
                <Link
                  href="/chemicals/receipts?status=PENDING"
                  className="text-[13px] font-bold tabular-nums text-navy hover:text-orange-700 hover:underline"
                >
                  {pendingReceipts}
                </Link>
              </li>
              <li className="flex items-center justify-between gap-3 py-3">
                <span className="text-[12.5px] text-ink">{t.chemicals.overview.pendingIssues}</span>
                <Link
                  href="/chemicals/issues?status=PENDING"
                  className="text-[13px] font-bold tabular-nums text-navy hover:text-orange-700 hover:underline"
                >
                  {pendingIssues}
                </Link>
              </li>
              <li className="flex items-center justify-between gap-3 py-3">
                <span className="text-[12.5px] text-ink">{t.chemicals.overview.pendingAdjustments}</span>
                <Link
                  href="/chemicals/adjustments?status=PENDING"
                  className="text-[13px] font-bold tabular-nums text-navy hover:text-orange-700 hover:underline"
                >
                  {pendingAdjustments}
                </Link>
              </li>
            </ul>
          </section>

          <section className="card card-pad">
            <div className="flex items-start gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-navy-100/70 text-navy">
                <Layers className="h-[18px] w-[18px]" aria-hidden />
              </span>
              <div>
                <h2 className="text-[13.5px] font-semibold text-navy">{t.chemicals.stock.title}</h2>
                <p className="mt-1 text-[12px] leading-5 text-muted">{t.chemicals.stock.body}</p>
              </div>
            </div>
          </section>

          {recentMovements.length > 0 ? (
            <section className="card card-pad">
              <h2 className="section-title">{t.chemicals.movements.title}</h2>
              <p className="mt-1 text-[12px] leading-5 text-muted">{t.chemicals.movements.body}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {Object.entries(t.chemicals.movements.types).map(([key, label]) => (
                  <Badge key={key} tone={key === "RECEIPT" || key === "ADJUSTMENT_POSITIVE" ? "success" : "neutral"}>
                    {label}
                  </Badge>
                ))}
              </div>
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
