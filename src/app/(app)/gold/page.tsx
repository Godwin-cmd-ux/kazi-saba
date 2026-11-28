import type { Metadata } from "next";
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
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { superAdminOnly } from "@/lib/finance/visibility";
import { totalCustody } from "@/lib/gold/ledger";
import { formatGrams } from "@/lib/gold/format";
import { recentDayBuckets, seriesStart, sumByDay } from "@/lib/charts";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.gold.overview.title };
}

export default async function GoldOverviewPage() {
  const [{ t, locale }, user] = await Promise.all([getDictionary(), requireUser()]);
  assertPageAccess(user, ["gold.purchases.view"]);

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const roleKeys = user.roles.map((role) => role.key);
  const trendBuckets = recentDayBuckets(7, localeKey);
  const trendStart = seriesStart(trendBuckets);

  const [pendingKyc, purchasesToApprove, salesToApprove, inTransit, management] =
    await Promise.all([
      prisma.sellerKyc.count({ where: { status: "PENDING" } }),
      prisma.goldPurchase.count({ where: { status: "SUBMITTED" } }),
      prisma.goldSale.count({ where: { status: "SUBMITTED" } }),
      prisma.goldTransfer.count({ where: { status: "IN_TRANSIT" } }),
      superAdminOnly(roleKeys, async () => {
        const [custody, lots, purchaseTrendRows] = await Promise.all([
          totalCustody(prisma),
          prisma.goldLot.count(),
          prisma.goldPurchase.findMany({
            where: {
              purchaseDate: { gte: trendStart },
              status: { in: ["APPROVED", "RECEIVED"] },
            },
            select: { purchaseDate: true, fineWeight: true },
          }),
        ]);
        const impurities = Math.max(
          0,
          Math.round((custody.gross - custody.fine) * 1000) / 1000,
        );
        const custodyMix: { label: string; value: number; tone: ChartTone }[] = [
          { label: t.gold.overview.custodyFine, value: Math.max(0, custody.fine), tone: "orange" },
          { label: t.gold.overview.custodyImpurities, value: impurities, tone: "steel" },
        ];
        const purchaseByDay = sumByDay(
          purchaseTrendRows,
          (row) => row.purchaseDate,
          (row) => Number(row.fineWeight),
          trendBuckets,
        );

        return {
          custody,
          lots,
          custodyMix,
          purchaseTrend: trendBuckets.map((bucket, index) => ({
            label: bucket.label,
            value: purchaseByDay[index],
          })),
        };
      }),
    ]);

  const quickActions = [
    {
      href: "/gold/kyc/new",
      label: t.gold.kyc.new,
      icon: UserCheck,
      allowed: canDo(user, "gold.kyc.create"),
    },
    {
      href: "/gold/purchases/new",
      label: t.gold.purchases.new,
      icon: Coins,
      allowed: canDo(user, "gold.purchases.create"),
    },
    {
      href: "/gold/transfers/new",
      label: t.gold.transfers.new,
      icon: ArrowRightLeft,
      allowed: canDo(user, "gold.transfers.create"),
    },
    {
      href: "/gold/sales/new",
      label: t.gold.sales.new,
      icon: FileCheck2,
      allowed: canDo(user, "gold.sales.create"),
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
          canDo(user, "gold.purchases.create") ? (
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
          value={pendingKyc}
          tone={pendingKyc > 0 ? "warning" : "navy"}
          hint={t.gold.kyc.body}
          href="/gold/kyc?status=PENDING"
        />
        <StatCard
          icon={Coins}
          label={t.gold.overview.purchasesToApprove}
          value={purchasesToApprove}
          tone={purchasesToApprove > 0 ? "warning" : "navy"}
          hint={t.gold.purchases.body}
          href="/gold/purchases?status=SUBMITTED"
        />
        <StatCard
          icon={FileCheck2}
          label={t.gold.overview.salesToApprove}
          value={salesToApprove}
          tone={salesToApprove > 0 ? "warning" : "navy"}
          hint={t.gold.sales.body}
          href="/gold/sales?status=SUBMITTED"
        />
        <StatCard
          icon={ArrowRightLeft}
          label={t.gold.overview.inTransit}
          value={inTransit}
          tone={inTransit > 0 ? "warning" : "navy"}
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
              items={management.custodyMix}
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
              valueFormatter={(value) => new Intl.NumberFormat(localeKey, { maximumFractionDigits: 1 }).format(value)}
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
