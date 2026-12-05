"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowRightLeft,
  ClipboardList,
  Coins,
  FileCheck2,
  PackageCheck,
  Scale,
  UserCheck,
  Vault,
} from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { StatCard } from "@/components/ui/stat-card";
import { ColumnChart, DonutChart, type ChartTone } from "@/components/ui/charts";
import { buttonClasses } from "@/components/ui/button";
import type { Dictionary } from "@/i18n";
import { formatGrams } from "@/lib/gold/format";
import { recentDayBuckets, seriesStart, sumByDay } from "@/lib/charts";
import { desktopBridge } from "@/lib/desktop/bridge";

type LocalRow = Record<string, unknown>;
type TrendPoint = { label: string; value: number };

export type GoldCustody = { fine: number; gross: number };

export type GoldOverviewData = {
  pendingKyc: number;
  purchasesToApprove: number;
  salesToApprove: number;
  inTransit: number;
  management: {
    custody: GoldCustody;
    lots: number;
    purchaseTrend: TrendPoint[];
  } | null;
};

/** RECEIPT and TRANSFER_IN add metal; SALE and TRANSFER_OUT remove it. */
const MOVEMENT_SIGN: Record<string, 1 | -1> = {
  RECEIPT: 1,
  TRANSFER_IN: 1,
  SALE: -1,
  TRANSFER_OUT: -1,
};

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function toNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function roundGrams(value: number): number {
  return Math.round((value + Number.EPSILON) * 1_000) / 1_000;
}

function dateOf(value: unknown): Date | null {
  const text = asString(value);
  if (!text) return null;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Whether the server-rendered overview carries any figure worth keeping. */
function hasServerFigures(data: GoldOverviewData): boolean {
  return (
    data.pendingKyc > 0 ||
    data.purchasesToApprove > 0 ||
    data.salesToApprove > 0 ||
    data.inTransit > 0 ||
    (data.management?.lots ?? 0) > 0 ||
    (data.management?.custody.fine ?? 0) !== 0 ||
    (data.management?.custody.gross ?? 0) !== 0 ||
    (data.management?.purchaseTrend.some((point) => point.value > 0) ?? false)
  );
}

/**
 * Rebuilds the gold overview from the local snapshot with the page's rules:
 * the pending queues, the custody totals from the movement ledger, the lot
 * count and the seven-day approved/received purchase trend.
 */
export function buildGoldOverview(
  localeKey: string,
  tables: {
    purchases: LocalRow[];
    sales: LocalRow[];
    transfers: LocalRow[];
    kycs: LocalRow[];
    lots: LocalRow[];
    movements: LocalRow[];
  },
  showManagement: boolean,
): GoldOverviewData {
  let fine = 0;
  let gross = 0;
  for (const movement of tables.movements) {
    const sign = MOVEMENT_SIGN[asString(movement.type)] ?? 0;
    fine += sign * toNumber(movement.fineWeight);
    gross += sign * toNumber(movement.grossWeight);
  }

  let management: GoldOverviewData["management"] = null;
  if (showManagement) {
    const trendBuckets = recentDayBuckets(7, localeKey);
    const trendStart = seriesStart(trendBuckets).getTime();
    const trendRows = tables.purchases.filter((row) => {
      const status = asString(row.status);
      if (status !== "APPROVED" && status !== "RECEIVED") return false;
      const date = dateOf(row.purchaseDate);
      return date ? date.getTime() >= trendStart : false;
    });
    const purchaseByDay = sumByDay(
      trendRows,
      (row) => dateOf(row.purchaseDate),
      (row) => toNumber(row.fineWeight),
      trendBuckets,
    );
    management = {
      custody: { fine: roundGrams(fine), gross: roundGrams(gross) },
      lots: tables.lots.length,
      purchaseTrend: trendBuckets.map((bucket, index) => ({
        label: bucket.label,
        value: purchaseByDay[index],
      })),
    };
  }

  return {
    pendingKyc: tables.kycs.filter((row) => asString(row.status) === "PENDING").length,
    purchasesToApprove: tables.purchases.filter((row) => asString(row.status) === "SUBMITTED").length,
    salesToApprove: tables.sales.filter((row) => asString(row.status) === "SUBMITTED").length,
    inTransit: tables.transfers.filter((row) => asString(row.status) === "IN_TRANSIT").length,
    management,
  };
}

export function GoldOverviewView({
  t,
  localeKey,
  data: serverData,
  showManagement,
  can,
}: {
  t: Dictionary;
  localeKey: string;
  data: GoldOverviewData;
  showManagement: boolean;
  can: {
    newKyc: boolean;
    newPurchase: boolean;
    newTransfer: boolean;
    newSale: boolean;
  };
}) {
  const [data, setData] = useState(serverData);

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    // An empty local mirror (a profile whose snapshot has not arrived yet) must
    // not replace the server's figures with zeros, so the page keeps the server
    // figures and looks again until the mirror fills.
    const keepServerRows = hasServerFigures(serverData);
    let cancelled = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      try {
        const [purchases, sales, transfers, kycs, lots, movements] = await Promise.all([
          bridge.listRecords({ resource: "GoldPurchase", limit: 20_000 }),
          bridge.listRecords({ resource: "GoldSale", limit: 20_000 }),
          bridge.listRecords({ resource: "GoldTransfer", limit: 20_000 }),
          bridge.listRecords({ resource: "SellerKyc", limit: 5_000 }),
          bridge.listRecords({ resource: "GoldLot", limit: 20_000 }),
          bridge.listRecords({ resource: "GoldMovement", limit: 20_000 }),
        ]);
        if (cancelled) return;
        const tables = { purchases, sales, transfers, kycs, lots, movements };
        const localRows = Object.values(tables).reduce((sum, rows) => sum + rows.length, 0);
        if (localRows === 0 && keepServerRows) {
          attempts += 1;
          if (attempts < 100) timer = setTimeout(() => void load(), 3000);
          return;
        }
        setData(buildGoldOverview(localeKey, tables, showManagement));
      } catch {
        // The server-rendered overview stays visible if the local profile is closed.
      }
    };

    void load();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [localeKey, serverData, showManagement]);

  const management = data.management;
  const impurities = management
    ? Math.max(0, Math.round((management.custody.gross - management.custody.fine) * 1000) / 1000)
    : 0;
  const custodyMix: { label: string; value: number; tone: ChartTone }[] = [
    { label: t.gold.overview.custodyFine, value: Math.max(0, management?.custody.fine ?? 0), tone: "orange" },
    { label: t.gold.overview.custodyImpurities, value: impurities, tone: "steel" },
  ];

  const quickActions = [
    {
      href: "/gold/kyc/new",
      label: t.gold.kyc.new,
      icon: UserCheck,
      allowed: can.newKyc,
    },
    {
      href: "/gold/purchases/new",
      label: t.gold.purchases.new,
      icon: Coins,
      allowed: can.newPurchase,
    },
    {
      href: "/gold/transfers/new",
      label: t.gold.transfers.new,
      icon: ArrowRightLeft,
      allowed: can.newTransfer,
    },
    {
      href: "/gold/sales/new",
      label: t.gold.sales.new,
      icon: FileCheck2,
      allowed: can.newSale,
    },
  ].filter((action) => action.allowed);

  const pipeline = [
    { label: t.gold.overview.steps.kyc, icon: UserCheck, href: "/gold/kyc" },
    { label: t.gold.overview.steps.purchase, icon: ClipboardList, href: "/gold/purchases" },
    { label: t.gold.overview.steps.approval, icon: FileCheck2, href: "/gold/purchases" },
    { label: t.gold.overview.steps.custody, icon: PackageCheck, href: "/gold/purchases" },
    { label: t.gold.overview.steps.stock, icon: Vault, href: "/gold/inventory" },
    { label: t.gold.overview.steps.sale, icon: Scale, href: "/gold/sales" },
    { label: t.gold.overview.steps.saleApproval, icon: FileCheck2, href: "/gold/sales" },
    { label: t.gold.overview.steps.ledger, icon: Coins, href: "/gold/register" },
    { label: t.gold.overview.steps.register, icon: ClipboardList, href: "/gold/register" },
  ];

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader
        eyebrow={t.gold.eyebrow}
        title={t.gold.overview.title}
        description={t.gold.overview.body}
        actions={
          can.newPurchase ? (
            <Link href="/gold/purchases/new" className={buttonClasses({ variant: "navy" })}>
              <Coins className="h-4 w-4" aria-hidden />
              {t.gold.purchases.new}
            </Link>
          ) : null
        }
      />

      <div className={`grid gap-4 sm:grid-cols-2 ${management ? "xl:grid-cols-3" : "xl:grid-cols-4"}`}>
        {management ? (
          <>
            <StatCard
              icon={Vault}
              label={t.gold.overview.fineInCustody}
              value={`${formatGrams(management.custody.fine, localeKey)} g`}
              tone="navy"
              hint={t.gold.inventory.body}
              href="/gold/inventory"
            />
            <StatCard
              icon={Scale}
              label={t.gold.overview.grossInCustody}
              value={`${formatGrams(management.custody.gross, localeKey)} g`}
              tone="success"
              hint={`${management.lots} ${t.gold.inventory.totalLots}`}
              href="/gold/inventory"
            />
          </>
        ) : null}
        <StatCard
          icon={UserCheck}
          label={t.gold.overview.pendingKyc}
          value={data.pendingKyc}
          tone={data.pendingKyc > 0 ? "warning" : "navy"}
          hint={t.gold.kyc.body}
          href="/gold/kyc?status=PENDING"
        />
        <StatCard
          icon={Coins}
          label={t.gold.overview.purchasesToApprove}
          value={data.purchasesToApprove}
          tone={data.purchasesToApprove > 0 ? "warning" : "navy"}
          hint={t.gold.purchases.body}
          href="/gold/purchases?status=SUBMITTED"
        />
        <StatCard
          icon={FileCheck2}
          label={t.gold.overview.salesToApprove}
          value={data.salesToApprove}
          tone={data.salesToApprove > 0 ? "warning" : "navy"}
          hint={t.gold.sales.body}
          href="/gold/sales?status=SUBMITTED"
        />
        <StatCard
          icon={ArrowRightLeft}
          label={t.gold.overview.inTransit}
          value={data.inTransit}
          tone={data.inTransit > 0 ? "warning" : "navy"}
          hint={t.gold.transfers.body}
          href="/gold/transfers?status=IN_TRANSIT"
        />
      </div>

      {management ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.gold.overview.custodyMixTitle}</h2>
              <p className="mt-0.5 text-[12px] leading-5 text-muted">{t.gold.overview.custodyMixBody}</p>
            </div>
            <DonutChart
              items={custodyMix}
              emptyLabel={t.gold.overview.custodyMixEmpty}
              valueFormatter={(value) => formatGrams(value, localeKey)}
            />
          </section>
          <section className="card lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="section-title">{t.gold.overview.purchasesTrendTitle}</h2>
                <p className="mt-0.5 text-[12px] leading-5 text-muted">
                  {t.gold.overview.purchasesTrendBody}
                </p>
              </div>
              <Link
                href="/gold/purchases"
                className="text-[12.5px] font-semibold text-orange-700 underline-offset-4 hover:underline"
              >
                {t.common.viewAll}
              </Link>
            </div>
            <ColumnChart
              items={management.purchaseTrend}
              emptyLabel={t.gold.overview.purchasesTrendEmpty}
              valueFormatter={(value) =>
                new Intl.NumberFormat(localeKey, { maximumFractionDigits: 1 }).format(value)
              }
            />
          </section>
        </div>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-3">
        <section className="card xl:col-span-2">
          <div className="border-b border-line px-5 py-4 sm:px-6">
            <h2 className="section-title">{t.gold.overview.pipelineTitle}</h2>
            <p className="mt-0.5 text-[12px] text-muted">{t.gold.overview.pipelineBody}</p>
          </div>
          <ol className="grid gap-0 p-4 sm:grid-cols-2 sm:p-5">
            {pipeline.map((step, index) => {
              const Icon = step.icon;
              return (
                <li key={step.label}>
                  <Link
                    href={step.href}
                    className="flex items-center gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-canvas"
                  >
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-navy-100/70 text-[12px] font-bold text-navy">
                      {index + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 truncate text-[12.5px] font-medium text-ink">
                        <Icon className="h-3.5 w-3.5 text-orange-600" aria-hidden />
                        {step.label}
                      </span>
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-muted/60" aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ol>
        </section>

        <aside className="space-y-5">
          {quickActions.length > 0 ? (
            <section className="card">
              <div className="border-b border-line px-5 py-4">
                <h2 className="section-title">{t.gold.overview.quickTitle}</h2>
                <p className="mt-0.5 text-[11.5px] text-muted">{t.gold.overview.quickBody}</p>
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
                        <ArrowRight className="ml-auto h-3.5 w-3.5 text-muted/60" aria-hidden />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          <section className="card card-pad">
            <h2 className="section-title">{t.gold.register.title}</h2>
            <p className="mt-1 text-[12px] leading-5 text-muted">{t.gold.register.body}</p>
            <Link
              href="/gold/register"
              className="mt-3 inline-flex items-center gap-1 text-[12.5px] font-semibold text-orange-700 underline-offset-4 hover:underline"
            >
              {t.common.viewAll}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          </section>
        </aside>
      </div>
    </div>
  );
}
