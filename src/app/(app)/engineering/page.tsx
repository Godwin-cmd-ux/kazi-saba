import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  ClipboardCheck,
  ClipboardList,
  FlaskConical,
  Gem,
  Plus,
  ShieldAlert,
  Wrench,
} from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { StatCard } from "@/components/ui/stat-card";
import { ColumnChart, DonutChart, type ChartTone } from "@/components/ui/charts";
import { Badge, StatusBadge, type BadgeTone } from "@/components/ui/badge";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatDay, todayUtc } from "@/lib/hr/format";
import {
  engineeringStatusKey,
  formatGrams,
  machineNumber,
  monthStartUtc,
} from "@/lib/engineering/format";
import { recentDayBuckets, seriesStart, sumByDay } from "@/lib/charts";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.engineering.title };
}

const priorityTones: Record<string, BadgeTone> = {
  LOW: "neutral",
  MEDIUM: "info",
  HIGH: "warning",
  CRITICAL: "danger",
};

export default async function EngineeringOverviewPage() {
  const [{ t, locale }, user] = await Promise.all([getDictionary(), requireUser()]);
  assertPageAccess(user, [
    "engineering.machinery.view",
    "engineering.elution.view",
    "engineering.production.view",
    "engineering.safety.view",
    "engineering.maintenance.view",
  ]);

  const today = todayUtc();
  const monthStart = monthStartUtc();
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const trendBuckets = recentDayBuckets(7, localeKey);
  const trendStart = seriesStart(trendBuckets);
  const openStatuses = ["REQUESTED", "APPROVED", "IN_PROGRESS"] as const;

  const [
    machineGroups,
    openWorkOrderCount,
    openSafetyCount,
    goldThisMonth,
    elutionPending,
    reportsToday,
    openWorkOrders,
    openSafety,
    recentElution,
    recentProduction,
    goldTrendRows,
  ] = await Promise.all([
    prisma.machine.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.maintenanceWorkOrder.count({ where: { status: { in: [...openStatuses] } } }),
    prisma.safetyInspection.count({ where: { status: { not: "CLOSED" } } }),
    prisma.productionReport.aggregate({
      _sum: { goldProduced: true },
      where: { reportDate: { gte: monthStart } },
    }),
    prisma.elutionJob.count({ where: { status: "ESTIMATED" } }),
    prisma.productionReport.count({ where: { reportDate: today } }),
    prisma.maintenanceWorkOrder.findMany({
      where: { status: { in: [...openStatuses] } },
      include: { machine: { select: { code: true, name: true } } },
      orderBy: [{ createdAt: "desc" }],
      take: 5,
    }),
    prisma.safetyInspection.findMany({
      where: { status: { not: "CLOSED" } },
      include: { machine: { select: { code: true } } },
      orderBy: [{ inspectionDate: "desc" }, { createdAt: "desc" }],
      take: 5,
    }),
    prisma.elutionJob.findMany({
      include: { machine: { select: { code: true } } },
      orderBy: [{ jobDate: "desc" }, { createdAt: "desc" }],
      take: 5,
    }),
    prisma.productionReport.findMany({
      include: { machine: { select: { code: true } } },
      orderBy: [{ reportDate: "desc" }, { createdAt: "desc" }],
      take: 5,
    }),
    prisma.productionReport.findMany({
      where: { reportDate: { gte: trendStart } },
      select: { reportDate: true, goldProduced: true },
    }),
  ]);

  const machineCount = machineGroups.reduce((sum, group) => sum + group._count._all, 0);
  const operationalCount =
    machineGroups.find((group) => group.status === "OPERATIONAL")?._count._all ?? 0;

  const machineTones: Record<string, ChartTone> = {
    OPERATIONAL: "success",
    UNDER_MAINTENANCE: "orange",
    OUT_OF_SERVICE: "danger",
    RETIRED: "steel",
  };
  const machineMix: { label: string; value: number; tone: ChartTone }[] = machineGroups.map((group) => ({
    label: t.engineering.machines.statuses[group.status],
    value: group._count._all,
    tone: machineTones[group.status] ?? "steel",
  }));
  const goldByDay = sumByDay(
    goldTrendRows,
    (row) => row.reportDate,
    (row) => Number(row.goldProduced),
    trendBuckets,
  );
  const goldTrend = trendBuckets.map((bucket, index) => ({
    label: bucket.label,
    value: goldByDay[index],
  }));

  const quickActions = [
    {
      href: "/engineering/machinery/new",
      label: t.engineering.addMachine,
      icon: Wrench,
      allowed: canDo(user, "engineering.machinery.create"),
    },
    {
      href: "/engineering/elution/new",
      label: t.engineering.recordElution,
      icon: FlaskConical,
      allowed: canDo(user, "engineering.elution.create"),
    },
    {
      href: "/engineering/production/new",
      label: t.engineering.submitProduction,
      icon: ClipboardCheck,
      allowed: canDo(user, "engineering.production.create"),
    },
    {
      href: "/engineering/safety/new",
      label: t.engineering.logSafety,
      icon: ShieldAlert,
      allowed: canDo(user, "engineering.safety.create"),
    },
    {
      href: "/engineering/maintenance/new",
      label: t.engineering.raiseMaintenance,
      icon: ClipboardList,
      allowed: canDo(user, "engineering.maintenance.create"),
    },
  ].filter((action) => action.allowed);

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader
        eyebrow={t.engineering.eyebrow}
        title={t.engineering.title}
        description={t.engineering.body}
        actions={
          canDo(user, "engineering.machinery.view") ? (
            <Link href="/engineering/machinery" className={buttonClasses({ variant: "navy" })}>
              <Wrench className="h-4 w-4" aria-hidden />
              {t.engineering.machines.title}
            </Link>
          ) : null
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard
          icon={Wrench}
          label={t.engineering.kpis.operational}
          value={`${operationalCount}/${machineCount}`}
          tone="success"
          hint={t.engineering.kpis.operationalHint}
          href="/engineering/machinery?status=OPERATIONAL"
        />
        <StatCard
          icon={ClipboardList}
          label={t.engineering.kpis.maintenanceOpen}
          value={openWorkOrderCount}
          tone={openWorkOrderCount > 0 ? "warning" : "navy"}
          hint={t.engineering.kpis.maintenanceOpenHint}
          href="/engineering/maintenance"
        />
        <StatCard
          icon={ShieldAlert}
          label={t.engineering.kpis.safetyOpen}
          value={openSafetyCount}
          tone={openSafetyCount > 0 ? "warning" : "success"}
          hint={t.engineering.kpis.safetyOpenHint}
          href="/engineering/safety"
        />
        <StatCard
          icon={Gem}
          label={t.engineering.kpis.goldMonth}
          value={formatGrams(goldThisMonth._sum.goldProduced ?? 0, localeKey)}
          tone="navy"
          hint={t.engineering.kpis.goldMonthHint}
          href="/engineering/production"
        />
        <StatCard
          icon={FlaskConical}
          label={t.engineering.kpis.elutionPending}
          value={elutionPending}
          tone={elutionPending > 0 ? "warning" : "success"}
          hint={t.engineering.kpis.elutionPendingHint}
          href="/engineering/elution?status=ESTIMATED"
        />
        <StatCard
          icon={ClipboardCheck}
          label={t.engineering.kpis.productionToday}
          value={reportsToday}
          tone="navy"
          hint={t.engineering.kpis.productionTodayHint}
          href="/engineering/production"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card">
          <div className="border-b border-line px-5 py-4 sm:px-6">
            <h2 className="section-title">{t.engineering.overview.machineMixTitle}</h2>
            <p className="mt-0.5 text-[12px] leading-5 text-muted">{t.engineering.overview.machineMixBody}</p>
          </div>
          <DonutChart items={machineMix} emptyLabel={t.engineering.overview.machineMixEmpty} />
        </section>
        <section className="card lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4 sm:px-6">
            <div>
              <h2 className="section-title">{t.engineering.overview.goldTrendTitle}</h2>
              <p className="mt-0.5 text-[12px] leading-5 text-muted">{t.engineering.overview.goldTrendBody}</p>
            </div>
            <Link
              href="/engineering/production"
              className="text-[12.5px] font-semibold text-orange-700 underline-offset-4 hover:underline"
            >
              {t.common.viewAll}
            </Link>
          </div>
          <ColumnChart
            items={goldTrend}
            emptyLabel={t.engineering.overview.goldTrendEmpty}
            valueFormatter={(value) => new Intl.NumberFormat(localeKey, { maximumFractionDigits: 1 }).format(value)}
          />
        </section>
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="section-title">{t.engineering.overview.workOrders}</h2>
                <p className="mt-0.5 text-[12px] text-muted">{t.engineering.kpis.maintenanceOpenHint}</p>
              </div>
              <Link
                href="/engineering/maintenance"
                className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-orange-700 underline-offset-4 hover:underline"
              >
                {t.common.viewAll}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </div>
            {openWorkOrders.length === 0 ? (
              <p className="px-5 py-8 text-center text-[12.5px] text-muted">
                {t.engineering.overview.workOrdersEmpty}
              </p>
            ) : (
              <ul className="divide-y divide-line px-5 sm:px-6">
                {openWorkOrders.map((order) => (
                  <li key={order.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div className="min-w-0">
                      <Link
                        href={`/engineering/maintenance/${order.id}`}
                        className="truncate text-[13px] font-semibold text-navy hover:text-orange-700 hover:underline"
                      >
                        {order.title}
                      </Link>
                      <p className="mt-0.5 text-[11.5px] text-muted">
                        {order.machine.code} · {order.machine.name}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={priorityTones[order.priority] ?? "neutral"}>
                        {t.engineering.maintenance.priorities[order.priority]}
                      </Badge>
                      <StatusBadge
                        status={engineeringStatusKey(order.status)}
                        label={t.engineering.maintenance.statuses[order.status]}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="section-title">{t.engineering.overview.safety}</h2>
                <p className="mt-0.5 text-[12px] text-muted">{t.engineering.kpis.safetyOpenHint}</p>
              </div>
              <Link
                href="/engineering/safety"
                className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-orange-700 underline-offset-4 hover:underline"
              >
                {t.common.viewAll}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </div>
            {openSafety.length === 0 ? (
              <p className="px-5 py-8 text-center text-[12.5px] text-muted">
                {t.engineering.overview.safetyEmpty}
              </p>
            ) : (
              <ul className="divide-y divide-line px-5 sm:px-6">
                {openSafety.map((inspection) => (
                  <li key={inspection.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div className="min-w-0">
                      <Link
                        href={`/engineering/safety/${inspection.id}`}
                        className="truncate text-[13px] font-semibold text-navy hover:text-orange-700 hover:underline"
                      >
                        {inspection.area}
                      </Link>
                      <p className="mt-0.5 text-[11.5px] text-muted">
                        {formatDay(inspection.inspectionDate, localeKey)}
                        {inspection.machine ? ` · ${inspection.machine.code}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={priorityTones[inspection.riskLevel] ?? "neutral"}>
                        {t.engineering.safety.risks[inspection.riskLevel]}
                      </Badge>
                      <StatusBadge
                        status={engineeringStatusKey(inspection.status)}
                        label={t.engineering.safety.statuses[inspection.status]}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.engineering.overview.production}</h2>
              <Link
                href="/engineering/production"
                className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-orange-700 underline-offset-4 hover:underline"
              >
                {t.common.viewAll}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </div>
            {recentProduction.length === 0 ? (
              <p className="px-5 py-8 text-center text-[12.5px] text-muted">
                {t.engineering.overview.productionEmpty}
              </p>
            ) : (
              <ul className="divide-y divide-line px-5 sm:px-6">
                {recentProduction.map((report) => (
                  <li key={report.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-ink">
                        {formatDay(report.reportDate, localeKey)} ·{" "}
                        {t.engineering.production.shifts[report.shift]}
                      </p>
                      <p className="mt-0.5 text-[11.5px] text-muted">
                        {report.machine?.code ?? t.engineering.production.noMachine}
                      </p>
                    </div>
                    <span className="text-[12.5px] font-semibold tabular-nums text-navy">
                      {formatGrams(report.goldProduced, localeKey)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="space-y-5">
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
              <h2 className="section-title">{t.engineering.overview.elution}</h2>
              <Link
                href="/engineering/elution"
                className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-orange-700 underline-offset-4 hover:underline"
              >
                {t.common.viewAll}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </div>
            {recentElution.length === 0 ? (
              <p className="px-5 py-8 text-center text-[12.5px] text-muted">
                {t.engineering.overview.elutionEmpty}
              </p>
            ) : (
              <ul className="divide-y divide-line px-5">
                {recentElution.map((job) => (
                  <li key={job.id} className="py-3">
                    <Link
                      href={`/engineering/elution/${job.id}`}
                      className="text-[12.5px] font-semibold text-navy hover:text-orange-700 hover:underline"
                    >
                      {job.customerName}
                    </Link>
                    <p className="mt-0.5 text-[11.5px] text-muted">
                      {job.machine.code} · {formatDay(job.jobDate, localeKey)}
                    </p>
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <span className="text-[11.5px] tabular-nums text-muted">
                        {formatGrams(
                          job.status === "VERIFIED" && job.actualVerifiedOutput
                            ? job.actualVerifiedOutput
                            : job.estimatedProduct,
                          localeKey,
                        )}
                      </span>
                      <StatusBadge
                        status={engineeringStatusKey(job.status)}
                        label={t.engineering.elution.statuses[job.status]}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {quickActions.length > 0 ? (
            <section className="card">
              <div className="border-b border-line px-5 py-4">
                <h2 className="section-title">{t.engineering.quickActions}</h2>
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

          <section className="card card-pad">
            <h2 className="section-title">{t.engineering.machines.history}</h2>
            <p className="mt-1 text-[12px] leading-5 text-muted">{t.engineering.machines.historyBody}</p>
            {canDo(user, "engineering.machinery.view") ? (
              <Link
                href="/engineering/machinery"
                className="mt-3 inline-flex items-center gap-1 text-[12.5px] font-semibold text-orange-700 underline-offset-4 hover:underline"
              >
                {t.engineering.machines.totalMachines}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            ) : null}
          </section>
        </aside>
      </div>
    </div>
  );
}
