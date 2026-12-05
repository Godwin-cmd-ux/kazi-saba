"use client";

import { useEffect, useState } from "react";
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
import type { Dictionary } from "@/i18n";
import { PageHeader } from "@/components/ui/page-header";
import { StatCard } from "@/components/ui/stat-card";
import { ColumnChart, DonutChart, type ChartTone } from "@/components/ui/charts";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { formatDay } from "@/lib/hr/format";
import { formatQty, quantityWithUnit, type ExpiryState } from "@/lib/chemicals/format";
import { countByDay, recentDayBuckets, seriesStart } from "@/lib/charts";
import { desktopBridge } from "@/lib/desktop/bridge";
import {
  asString,
  computeStockPositions,
  expiryOf,
  toDateString,
  toNumber,
  type LocalRow,
} from "./local-rows";

export type ChemicalAttentionItem = {
  batchId: string;
  chemicalName: string;
  batchNumber: string;
  locationName: string;
  available: number;
  baseUnit: string;
  belowReorder: boolean;
  expiry: ExpiryState;
};

export type ChemicalMovementItem = {
  id: string;
  chemicalCode: string;
  batchNumber: string;
  type: string;
  createdAt: string;
  createdByName: string | null;
  quantity: number;
  baseUnit: string;
  inbound: boolean;
};

export type ChemicalsOverviewData = {
  chemicals: number;
  inStock: number;
  lowStock: number;
  expiring: number;
  pendingReceipts: number;
  pendingIssues: number;
  pendingAdjustments: number;
  stockMix: { healthy: number; low: number; expiring: number };
  movementTrend: Array<{ label: string; value: number }>;
  attention: ChemicalAttentionItem[];
  recentMovements: ChemicalMovementItem[];
};

/** Whether the server-rendered overview carries any figure worth keeping. */
function hasServerFigures(data: ChemicalsOverviewData): boolean {
  return (
    data.chemicals > 0 ||
    data.inStock > 0 ||
    data.lowStock > 0 ||
    data.expiring > 0 ||
    data.pendingReceipts > 0 ||
    data.pendingIssues > 0 ||
    data.pendingAdjustments > 0 ||
    data.attention.length > 0 ||
    data.recentMovements.length > 0
  );
}

/** RECEIPT and ADJUSTMENT_POSITIVE add stock; the overview shows them as inbound. */
function isInbound(type: string): boolean {
  return type === "RECEIPT" || type === "ADJUSTMENT_POSITIVE";
}

function sortDesc(rows: LocalRow[], key: string): LocalRow[] {
  return [...rows].sort((a, b) =>
    (toDateString(b[key]) ?? "").localeCompare(toDateString(a[key]) ?? ""),
  );
}

/**
 * Rebuilds the chemical store overview from the local snapshot with the same
 * rules the page uses: active chemicals, batches with stock on hand, the
 * reorder and expiry warnings, the pending approval queues, the last six
 * movements and a seven-day movement count.
 */
export function buildChemicalsOverview(
  localeKey: string,
  tables: {
    chemicals: LocalRow[];
    batches: LocalRow[];
    locations: LocalRow[];
    movements: LocalRow[];
    receipts: LocalRow[];
    issues: LocalRow[];
    issueLines: LocalRow[];
    adjustments: LocalRow[];
    sales: LocalRow[];
  },
): ChemicalsOverviewData {
  const chemicalsById = new Map(tables.chemicals.map((row) => [asString(row.id), row]));
  const locationsById = new Map(
    tables.locations.map((row) => [asString(row.id), asString(row.name)]),
  );
  const batchesById = new Map(tables.batches.map((row) => [asString(row.id), row]));
  const positions = computeStockPositions({
    movements: tables.movements,
    issueLines: tables.issueLines,
    issues: tables.issues,
    sales: tables.sales,
  });

  // The page reads batches newest first; keeping that order keeps the attention
  // list in the same order once the local mirror replaces it.
  const orderedBatches = sortDesc(tables.batches, "createdAt");
  const inStock = orderedBatches.filter(
    (batch) => (positions.get(asString(batch.id))?.onHand ?? 0) > 0,
  );
  const lowStock = inStock.filter((batch) => {
    const chemical = chemicalsById.get(asString(batch.chemicalId));
    const reorderLevel = chemical?.reorderLevel;
    if (reorderLevel === null || reorderLevel === undefined) return false;
    return (positions.get(asString(batch.id))?.onHand ?? 0) < Number(reorderLevel);
  });
  const expiring = inStock.filter((batch) => {
    const state = expiryOf(toDateString(batch.expiryDate));
    return state === "EXPIRED" || state === "EXPIRING";
  });
  const lowIds = new Set(lowStock.map((batch) => asString(batch.id)));
  const attentionRows = [...lowStock, ...expiring.filter((batch) => !lowIds.has(asString(batch.id)))];

  const attention: ChemicalAttentionItem[] = attentionRows.slice(0, 6).map((batch) => {
    const chemical = chemicalsById.get(asString(batch.chemicalId));
    const chemicalName = asString(chemical?.name);
    const batchNumber = asString(batch.batchNumber);
    return {
      batchId: asString(batch.id),
      chemicalName,
      batchNumber,
      locationName: locationsById.get(asString(batch.locationId)) ?? "",
      available: positions.get(asString(batch.id))?.onHand ?? 0,
      baseUnit: asString(chemical?.baseUnit) || "KG",
      belowReorder: lowIds.has(asString(batch.id)),
      expiry: expiryOf(toDateString(batch.expiryDate)),
    };
  });

  const pendingReceipts = tables.receipts.filter((row) => asString(row.status) === "PENDING").length;
  const pendingIssues = tables.issues.filter((row) => asString(row.status) === "PENDING").length;
  const pendingAdjustments = tables.adjustments.filter(
    (row) => asString(row.status) === "PENDING",
  ).length;

  const recentMovements: ChemicalMovementItem[] = sortDesc(tables.movements, "createdAt")
    .slice(0, 6)
    .map((movement) => {
      const chemical = chemicalsById.get(asString(movement.chemicalId));
      const batch = batchesById.get(asString(movement.batchId));
      const type = asString(movement.type);
      return {
        id: asString(movement.id),
        chemicalCode: asString(chemical?.code),
        batchNumber: asString(batch?.batchNumber),
        type,
        createdAt: toDateString(movement.createdAt) ?? "",
        // User rows are deliberately excluded from the snapshot, so another
        // user's name cannot be resolved offline.
        createdByName: null,
        quantity: toNumber(movement.quantity),
        baseUnit: asString(chemical?.baseUnit) || "KG",
        inbound: isInbound(type),
      };
    });

  const trendBuckets = recentDayBuckets(7, localeKey);
  const trendStart = seriesStart(trendBuckets).getTime();
  const trendRows = tables.movements.filter((row) => {
    const date = toDateString(row.createdAt);
    return date ? new Date(date).getTime() >= trendStart : false;
  });
  const movementByDay = countByDay(
    trendRows,
    (row) => {
      const date = toDateString(row.createdAt);
      return date ? new Date(date) : null;
    },
    trendBuckets,
  );

  return {
    chemicals: tables.chemicals.filter((row) => row.isActive !== false).length,
    inStock: inStock.length,
    lowStock: lowStock.length,
    expiring: expiring.length,
    pendingReceipts,
    pendingIssues,
    pendingAdjustments,
    stockMix: {
      healthy: Math.max(0, inStock.length - lowStock.length - (expiring.length - lowStock.length)),
      low: lowStock.length,
      expiring: Math.max(0, expiring.length - lowStock.length),
    },
    movementTrend: trendBuckets.map((bucket, index) => ({
      label: bucket.label,
      value: movementByDay[index],
    })),
    attention,
    recentMovements,
  };
}

export function ChemicalsOverviewView({
  t,
  localeKey,
  data: serverData,
  can,
}: {
  t: Dictionary;
  localeKey: string;
  data: ChemicalsOverviewData;
  can: {
    newReceipt: boolean;
    newIssue: boolean;
    newSale: boolean;
    newAdjustment: boolean;
    addChemical: boolean;
  };
}) {
  const [data, setData] = useState(serverData);

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    // An empty local mirror (a profile whose snapshot has not arrived yet) must
    // not replace the server's figures with zeros, so the page keeps the server
    // rows and looks again until the mirror fills.
    const keepServerRows = hasServerFigures(serverData);
    let cancelled = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      try {
        const [
          chemicals,
          batches,
          locations,
          movements,
          receipts,
          issues,
          issueLines,
          adjustments,
          sales,
        ] = await Promise.all([
          bridge.listRecords({ resource: "Chemical", limit: 5000 }),
          bridge.listRecords({ resource: "ChemicalBatch", limit: 20000 }),
          bridge.listRecords({ resource: "Location", limit: 500 }).catch(() => []),
          bridge.listRecords({ resource: "ChemicalMovement", limit: 20000 }),
          bridge.listRecords({ resource: "ChemicalReceipt", limit: 5000 }),
          bridge.listRecords({ resource: "ChemicalIssue", limit: 5000 }),
          bridge.listRecords({ resource: "ChemicalIssueLine", limit: 20000 }),
          bridge.listRecords({ resource: "ChemicalAdjustment", limit: 5000 }),
          bridge.listRecords({ resource: "ChemicalSale", limit: 5000 }),
        ]);
        if (cancelled) return;
        const tables = {
          chemicals,
          batches,
          locations,
          movements,
          receipts,
          issues,
          issueLines,
          adjustments,
          sales,
        };
        const localRows = Object.values(tables).reduce((sum, rows) => sum + rows.length, 0);
        if (localRows === 0 && keepServerRows) {
          attempts += 1;
          if (attempts < 100) timer = setTimeout(() => void load(), 3000);
          return;
        }
        setData(buildChemicalsOverview(localeKey, tables));
      } catch {
        // The server-rendered overview stays visible if the local profile is closed.
      }
    };

    void load();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [localeKey, serverData]);

  const stockMix: { label: string; value: number; tone: ChartTone }[] = [
    { label: t.chemicals.overview.stockHealthy, value: data.stockMix.healthy, tone: "success" },
    { label: t.chemicals.overview.lowStock, value: data.stockMix.low, tone: "warning" },
    { label: t.chemicals.overview.expiring, value: data.stockMix.expiring, tone: "danger" },
  ];

  const quickActions = [
    {
      href: "/chemicals/receipts/new",
      label: t.chemicals.newReceipt,
      icon: ClipboardList,
      allowed: can.newReceipt,
    },
    {
      href: "/chemicals/issues/new",
      label: t.chemicals.newIssue,
      icon: ArrowRightLeft,
      allowed: can.newIssue,
    },
    {
      href: "/chemicals/sales/new",
      label: t.chemicals.newSale,
      icon: FlaskConical,
      allowed: can.newSale,
    },
    {
      href: "/chemicals/adjustments/new",
      label: t.chemicals.newAdjustment,
      icon: Layers,
      allowed: can.newAdjustment,
    },
    {
      href: "/chemicals/register/new",
      label: t.chemicals.addChemical,
      icon: Plus,
      allowed: can.addChemical,
    },
  ].filter((action) => action.allowed);

  const unitLabel = (baseUnit: string) =>
    t.chemicals.units[baseUnit as keyof typeof t.chemicals.units] ?? baseUnit;

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader
        eyebrow={t.chemicals.eyebrow}
        title={t.chemicals.title}
        description={t.chemicals.body}
        actions={
          can.newReceipt ? (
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
          value={data.chemicals}
          tone="navy"
          hint={t.chemicals.kpis.chemicalsHint}
          href="/chemicals/register"
        />
        <StatCard
          icon={Layers}
          label={t.chemicals.kpis.batches}
          value={data.inStock}
          tone="success"
          hint={t.chemicals.kpis.batchesHint}
          href="/chemicals/stock"
        />
        <StatCard
          icon={AlertTriangle}
          label={t.chemicals.kpis.lowStock}
          value={data.lowStock}
          tone={data.lowStock > 0 ? "warning" : "success"}
          hint={t.chemicals.kpis.lowStockHint}
          href="/chemicals/stock?status=LOW"
        />
        <StatCard
          icon={CalendarClock}
          label={t.chemicals.kpis.expiring}
          value={data.expiring}
          tone={data.expiring > 0 ? "warning" : "success"}
          hint={t.chemicals.kpis.expiringHint}
          href="/chemicals/stock?status=EXPIRING"
        />
        <StatCard
          icon={ClipboardList}
          label={t.chemicals.kpis.pendingReceipts}
          value={data.pendingReceipts}
          tone={data.pendingReceipts > 0 ? "warning" : "navy"}
          hint={t.chemicals.kpis.pendingReceiptsHint}
          href="/chemicals/receipts?status=PENDING"
        />
        <StatCard
          icon={ArrowRightLeft}
          label={t.chemicals.kpis.pendingIssues}
          value={data.pendingIssues}
          tone={data.pendingIssues > 0 ? "warning" : "navy"}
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
          <ColumnChart
            items={data.movementTrend}
            emptyLabel={t.chemicals.overview.movementTrendEmpty}
          />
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
            {data.attention.length === 0 ? (
              <p className="px-5 py-8 text-center text-[12.5px] text-muted">
                {t.chemicals.overview.attentionEmpty}
              </p>
            ) : (
              <ul className="divide-y divide-line px-5 sm:px-6">
                {data.attention.map((batch) => (
                  <li
                    key={batch.batchId}
                    className="flex flex-wrap items-center justify-between gap-2 py-3"
                  >
                    <div className="min-w-0">
                      <Link
                        href={`/chemicals/batches/${batch.batchId}`}
                        className="truncate text-[13px] font-semibold text-navy hover:text-orange-700 hover:underline"
                      >
                        {batch.chemicalName}
                      </Link>
                      <p className="mt-0.5 text-[11.5px] text-muted">
                        {batch.batchNumber} · {batch.locationName}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {batch.belowReorder ? (
                        <Badge tone="warning">{t.chemicals.stock.belowReorder}</Badge>
                      ) : null}
                      {batch.expiry === "EXPIRED" ? (
                        <Badge tone="danger">{t.chemicals.stock.expired}</Badge>
                      ) : batch.expiry === "EXPIRING" ? (
                        <Badge tone="orange">{t.chemicals.stock.expiringSoon}</Badge>
                      ) : null}
                      <span className="text-[12px] font-semibold tabular-nums text-navy">
                        {quantityWithUnit(batch.available, unitLabel(batch.baseUnit), localeKey)}
                      </span>
                    </div>
                  </li>
                ))}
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
            {data.recentMovements.length === 0 ? (
              <p className="px-5 py-8 text-center text-[12.5px] text-muted">
                {t.chemicals.overview.movementsEmpty}
              </p>
            ) : (
              <ul className="divide-y divide-line px-5 sm:px-6">
                {data.recentMovements.map((movement) => (
                  <li
                    key={movement.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-3"
                  >
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-ink">
                        {movement.chemicalCode} · {movement.batchNumber}
                      </p>
                      <p className="mt-0.5 text-[11.5px] text-muted">
                        {t.chemicals.movements.types[
                          movement.type as keyof typeof t.chemicals.movements.types
                        ] ?? movement.type}{" "}
                        · {movement.createdAt ? formatDay(movement.createdAt, localeKey) : "—"}
                        {movement.createdByName ? ` · ${movement.createdByName}` : ""}
                      </p>
                    </div>
                    <span
                      className={`text-[12.5px] font-bold tabular-nums ${
                        movement.inbound ? "text-success" : "text-danger"
                      }`}
                    >
                      {movement.inbound ? "+" : "−"}
                      {formatQty(movement.quantity)} {unitLabel(movement.baseUnit)}
                    </span>
                  </li>
                ))}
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
                  {data.pendingReceipts}
                </Link>
              </li>
              <li className="flex items-center justify-between gap-3 py-3">
                <span className="text-[12.5px] text-ink">{t.chemicals.overview.pendingIssues}</span>
                <Link
                  href="/chemicals/issues?status=PENDING"
                  className="text-[13px] font-bold tabular-nums text-navy hover:text-orange-700 hover:underline"
                >
                  {data.pendingIssues}
                </Link>
              </li>
              <li className="flex items-center justify-between gap-3 py-3">
                <span className="text-[12.5px] text-ink">
                  {t.chemicals.overview.pendingAdjustments}
                </span>
                <Link
                  href="/chemicals/adjustments?status=PENDING"
                  className="text-[13px] font-bold tabular-nums text-navy hover:text-orange-700 hover:underline"
                >
                  {data.pendingAdjustments}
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

          {data.recentMovements.length > 0 ? (
            <section className="card card-pad">
              <h2 className="section-title">{t.chemicals.movements.title}</h2>
              <p className="mt-1 text-[12px] leading-5 text-muted">{t.chemicals.movements.body}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {Object.entries(t.chemicals.movements.types).map(([key, label]) => (
                  <Badge key={key} tone={isInbound(key) ? "success" : "neutral"}>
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
