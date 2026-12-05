"use client";

import { useEffect, useState } from "react";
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
import type { Dictionary } from "@/i18n";
import { PageHeader } from "@/components/ui/page-header";
import { StatCard } from "@/components/ui/stat-card";
import { ColumnChart, DonutChart, type ChartTone } from "@/components/ui/charts";
import { Badge, StatusBadge, type BadgeTone } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { formatDay, todayUtc } from "@/lib/hr/format";
import {
  engineeringStatusKey,
  formatGrams,
  monthStartUtc,
} from "@/lib/engineering/format";
import { recentDayBuckets, sumByDay } from "@/lib/charts";
import { desktopBridge } from "@/lib/desktop/bridge";

type Row = Record<string, unknown>;

export type EngineeringOverviewData = {
  machines: {
    total: number;
    operational: number;
    mix: Array<{ label: string; value: number; tone: ChartTone }>;
  };
  openWorkOrders: number;
  openSafety: number;
  goldThisMonth: number;
  elutionPending: number;
  reportsToday: number;
  workOrders: Array<{
    id: string;
    title: string;
    machineCode: string;
    machineName: string;
    priority: string;
    status: string;
  }>;
  safetyItems: Array<{
    id: string;
    area: string;
    date: string;
    machineCode: string | null;
    riskLevel: string;
    status: string;
  }>;
  production: Array<{
    id: string;
    date: string;
    shift: string;
    machineCode: string | null;
    gold: number;
  }>;
  elution: Array<{
    id: string;
    customerName: string;
    machineCode: string;
    date: string;
    amount: number;
    status: string;
  }>;
  goldTrend: Array<{ label: string; value: number }>;
};

const priorityTones: Record<string, BadgeTone> = {
  LOW: "neutral",
  MEDIUM: "info",
  HIGH: "warning",
  CRITICAL: "danger",
};

const machineTones: Record<string, ChartTone> = {
  OPERATIONAL: "success",
  UNDER_MAINTENANCE: "orange",
  OUT_OF_SERVICE: "danger",
  RETIRED: "steel",
};

const MACHINE_STATUS_ORDER = [
  "OPERATIONAL",
  "UNDER_MAINTENANCE",
  "OUT_OF_SERVICE",
  "RETIRED",
] as const;

const OPEN_STATUSES = ["REQUESTED", "APPROVED", "IN_PROGRESS"];

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asNumber(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function dayKey(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return asString(value).slice(0, 10);
}

function sortDesc(rows: Row[], dateKey: string, take: number): Row[] {
  return [...rows]
    .sort((a, b) => {
      const aDate = dayKey(a[dateKey]);
      const bDate = dayKey(b[dateKey]);
      if (aDate === bDate) return asString(b.createdAt).localeCompare(asString(a.createdAt));
      return aDate < bDate ? 1 : -1;
    })
    .slice(0, take);
}

/** Whether the server-rendered overview carries any figure worth keeping. */
function hasServerFigures(data: EngineeringOverviewData): boolean {
  return (
    data.machines.total > 0 ||
    data.openWorkOrders > 0 ||
    data.openSafety > 0 ||
    data.goldThisMonth > 0.0005 ||
    data.elutionPending > 0 ||
    data.reportsToday > 0 ||
    data.workOrders.length > 0 ||
    data.safetyItems.length > 0 ||
    data.production.length > 0 ||
    data.elution.length > 0
  );
}

/**
 * Rebuilds the engineering overview from the local snapshot with the same rules
 * the page uses: machines counted by status, work orders and inspections open
 * until they close, production gold summed for the current month and the last
 * seven days, and elution jobs pending while still estimated.
 */
export function buildEngineeringOverview(
  t: Dictionary,
  localeKey: string,
  tables: {
    machines: Row[];
    workOrders: Row[];
    safety: Row[];
    production: Row[];
    elution: Row[];
  },
): EngineeringOverviewData {
  const machineById = new Map<string, { code: string; name: string }>();
  for (const machine of tables.machines) {
    const id = asString(machine.id);
    if (!id) continue;
    machineById.set(id, {
      code: asString(machine.code),
      name: asString(machine.name),
    });
  }

  const statusCounts = new Map<string, number>();
  for (const machine of tables.machines) {
    const status = asString(machine.status) || "OPERATIONAL";
    statusCounts.set(status, (statusCounts.get(status) ?? 0) + 1);
  }
  const mix: Array<{ label: string; value: number; tone: ChartTone }> = [];
  for (const status of MACHINE_STATUS_ORDER) {
    const value = statusCounts.get(status) ?? 0;
    if (value === 0) continue;
    mix.push({
      label: t.engineering.machines.statuses[status],
      value,
      tone: machineTones[status] ?? "steel",
    });
  }
  // A status outside the known set still counts so the total stays honest.
  let extra = 0;
  for (const [status, value] of statusCounts) {
    if (!MACHINE_STATUS_ORDER.includes(status as (typeof MACHINE_STATUS_ORDER)[number])) {
      extra += value;
    }
  }
  if (extra > 0) mix.push({ label: "—", value: extra, tone: "steel" });

  const openWorkOrderRows = tables.workOrders.filter((row) =>
    OPEN_STATUSES.includes(asString(row.status)),
  );
  const openSafetyRows = tables.safety.filter((row) => asString(row.status) !== "CLOSED");
  const elutionPending = tables.elution.filter((row) => asString(row.status) === "ESTIMATED").length;

  const monthStart = monthStartUtc().toISOString().slice(0, 10);
  const today = todayUtc().toISOString().slice(0, 10);
  let goldThisMonth = 0;
  let reportsToday = 0;
  for (const report of tables.production) {
    const date = dayKey(report.reportDate);
    if (date >= monthStart) goldThisMonth += asNumber(report.goldProduced);
    if (date === today) reportsToday += 1;
  }

  const buckets = recentDayBuckets(7, localeKey);
  const goldByDay = sumByDay(
    tables.production,
    (row) => {
      const date = dayKey(row.reportDate);
      return date ? new Date(`${date}T00:00:00.000Z`) : null;
    },
    (row) => asNumber(row.goldProduced),
    buckets,
  );

  return {
    machines: {
      total: tables.machines.length,
      operational: statusCounts.get("OPERATIONAL") ?? 0,
      mix,
    },
    openWorkOrders: openWorkOrderRows.length,
    openSafety: openSafetyRows.length,
    goldThisMonth,
    elutionPending,
    reportsToday,
    workOrders: sortDesc(openWorkOrderRows, "createdAt", 5).map((order) => {
      const machineId = asString(order.machineId);
      return {
        id: asString(order.id),
        title: asString(order.title),
        machineCode: machineById.get(machineId)?.code ?? "—",
        machineName: machineById.get(machineId)?.name ?? "",
        priority: asString(order.priority) || "MEDIUM",
        status: asString(order.status) || "REQUESTED",
      };
    }),
    safetyItems: sortDesc(openSafetyRows, "inspectionDate", 5).map((inspection) => ({
      id: asString(inspection.id),
      area: asString(inspection.area),
      date: dayKey(inspection.inspectionDate),
      machineCode: machineById.get(asString(inspection.machineId))?.code ?? null,
      riskLevel: asString(inspection.riskLevel) || "LOW",
      status: asString(inspection.status) || "OPEN",
    })),
    production: sortDesc(tables.production, "reportDate", 5).map((report) => ({
      id: asString(report.id),
      date: dayKey(report.reportDate),
      shift: asString(report.shift) || "DAY",
      machineCode: machineById.get(asString(report.machineId))?.code ?? null,
      gold: asNumber(report.goldProduced),
    })),
    elution: sortDesc(tables.elution, "jobDate", 5).map((job) => ({
      id: asString(job.id),
      customerName: asString(job.customerName),
      machineCode: machineById.get(asString(job.machineId))?.code ?? "—",
      date: dayKey(job.jobDate),
      amount:
        asString(job.status) === "VERIFIED" && job.actualVerifiedOutput !== null
          ? asNumber(job.actualVerifiedOutput)
          : asNumber(job.estimatedProduct),
      status: asString(job.status) || "ESTIMATED",
    })),
    goldTrend: buckets.map((bucket, index) => ({ label: bucket.label, value: goldByDay[index] })),
  };
}

export function EngineeringOverviewView({
  t,
  localeKey,
  data: serverData,
  can,
}: {
  t: Dictionary;
  localeKey: string;
  data: EngineeringOverviewData;
  can: {
    addMachine: boolean;
    recordElution: boolean;
    submitProduction: boolean;
    logSafety: boolean;
    raiseMaintenance: boolean;
    viewMachinery: boolean;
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
        const [machines, workOrders, safety, production, elution] = await Promise.all([
          bridge.listRecords({ resource: "Machine", limit: 5000 }),
          bridge.listRecords({ resource: "MaintenanceWorkOrder", limit: 20000 }),
          bridge.listRecords({ resource: "SafetyInspection", limit: 20000 }),
          bridge.listRecords({ resource: "ProductionReport", limit: 20000 }),
          bridge.listRecords({ resource: "ElutionJob", limit: 20000 }),
        ]);
        if (cancelled) return;
        const tables = { machines, workOrders, safety, production, elution };
        const localRows = Object.values(tables).reduce((sum, rows) => sum + rows.length, 0);
        if (localRows === 0 && keepServerRows) {
          attempts += 1;
          if (attempts < 100) timer = setTimeout(() => void load(), 3000);
          return;
        }
        setData(buildEngineeringOverview(t, localeKey, tables));
      } catch {
        // The server-rendered overview stays visible if the local profile is closed.
      }
    };

    void load();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [t, localeKey, serverData]);

  const quickActions = [
    {
      href: "/engineering/machinery/new",
      label: t.engineering.addMachine,
      icon: Wrench,
      allowed: can.addMachine,
    },
    {
      href: "/engineering/elution/new",
      label: t.engineering.recordElution,
      icon: FlaskConical,
      allowed: can.recordElution,
    },
    {
      href: "/engineering/production/new",
      label: t.engineering.submitProduction,
      icon: ClipboardCheck,
      allowed: can.submitProduction,
    },
    {
      href: "/engineering/safety/new",
      label: t.engineering.logSafety,
      icon: ShieldAlert,
      allowed: can.logSafety,
    },
    {
      href: "/engineering/maintenance/new",
      label: t.engineering.raiseMaintenance,
      icon: ClipboardList,
      allowed: can.raiseMaintenance,
    },
  ].filter((action) => action.allowed);

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader
        eyebrow={t.engineering.eyebrow}
        title={t.engineering.title}
        description={t.engineering.body}
        actions={
          can.viewMachinery ? (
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
          value={`${data.machines.operational}/${data.machines.total}`}
          tone="success"
          hint={t.engineering.kpis.operationalHint}
          href="/engineering/machinery?status=OPERATIONAL"
        />
        <StatCard
          icon={ClipboardList}
          label={t.engineering.kpis.maintenanceOpen}
          value={data.openWorkOrders}
          tone={data.openWorkOrders > 0 ? "warning" : "navy"}
          hint={t.engineering.kpis.maintenanceOpenHint}
          href="/engineering/maintenance"
        />
        <StatCard
          icon={ShieldAlert}
          label={t.engineering.kpis.safetyOpen}
          value={data.openSafety}
          tone={data.openSafety > 0 ? "warning" : "success"}
          hint={t.engineering.kpis.safetyOpenHint}
          href="/engineering/safety"
        />
        <StatCard
          icon={Gem}
          label={t.engineering.kpis.goldMonth}
          value={formatGrams(data.goldThisMonth, localeKey)}
          tone="navy"
          hint={t.engineering.kpis.goldMonthHint}
          href="/engineering/production"
        />
        <StatCard
          icon={FlaskConical}
          label={t.engineering.kpis.elutionPending}
          value={data.elutionPending}
          tone={data.elutionPending > 0 ? "warning" : "success"}
          hint={t.engineering.kpis.elutionPendingHint}
          href="/engineering/elution?status=ESTIMATED"
        />
        <StatCard
          icon={ClipboardCheck}
          label={t.engineering.kpis.productionToday}
          value={data.reportsToday}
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
          <DonutChart items={data.machines.mix} emptyLabel={t.engineering.overview.machineMixEmpty} />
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
            items={data.goldTrend}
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
            {data.workOrders.length === 0 ? (
              <p className="px-5 py-8 text-center text-[12.5px] text-muted">
                {t.engineering.overview.workOrdersEmpty}
              </p>
            ) : (
              <ul className="divide-y divide-line px-5 sm:px-6">
                {data.workOrders.map((order) => (
                  <li key={order.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div className="min-w-0">
                      <Link
                        href={`/engineering/maintenance/${order.id}`}
                        className="truncate text-[13px] font-semibold text-navy hover:text-orange-700 hover:underline"
                      >
                        {order.title}
                      </Link>
                      <p className="mt-0.5 text-[11.5px] text-muted">
                        {order.machineCode} · {order.machineName}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={priorityTones[order.priority] ?? "neutral"}>
                        {t.engineering.maintenance.priorities[
                          order.priority as keyof typeof t.engineering.maintenance.priorities
                        ] ?? order.priority}
                      </Badge>
                      <StatusBadge
                        status={engineeringStatusKey(order.status)}
                        label={
                          t.engineering.maintenance.statuses[
                            order.status as keyof typeof t.engineering.maintenance.statuses
                          ] ?? order.status
                        }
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
            {data.safetyItems.length === 0 ? (
              <p className="px-5 py-8 text-center text-[12.5px] text-muted">
                {t.engineering.overview.safetyEmpty}
              </p>
            ) : (
              <ul className="divide-y divide-line px-5 sm:px-6">
                {data.safetyItems.map((inspection) => (
                  <li key={inspection.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div className="min-w-0">
                      <Link
                        href={`/engineering/safety/${inspection.id}`}
                        className="truncate text-[13px] font-semibold text-navy hover:text-orange-700 hover:underline"
                      >
                        {inspection.area}
                      </Link>
                      <p className="mt-0.5 text-[11.5px] text-muted">
                        {inspection.date ? formatDay(inspection.date, localeKey) : "—"}
                        {inspection.machineCode ? ` · ${inspection.machineCode}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={priorityTones[inspection.riskLevel] ?? "neutral"}>
                        {t.engineering.safety.risks[
                          inspection.riskLevel as keyof typeof t.engineering.safety.risks
                        ] ?? inspection.riskLevel}
                      </Badge>
                      <StatusBadge
                        status={engineeringStatusKey(inspection.status)}
                        label={
                          t.engineering.safety.statuses[
                            inspection.status as keyof typeof t.engineering.safety.statuses
                          ] ?? inspection.status
                        }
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
            {data.production.length === 0 ? (
              <p className="px-5 py-8 text-center text-[12.5px] text-muted">
                {t.engineering.overview.productionEmpty}
              </p>
            ) : (
              <ul className="divide-y divide-line px-5 sm:px-6">
                {data.production.map((report) => (
                  <li key={report.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-ink">
                        {report.date ? formatDay(report.date, localeKey) : "—"} ·{" "}
                        {t.engineering.production.shifts[
                          report.shift as keyof typeof t.engineering.production.shifts
                        ] ?? report.shift}
                      </p>
                      <p className="mt-0.5 text-[11.5px] text-muted">
                        {report.machineCode ?? t.engineering.production.noMachine}
                      </p>
                    </div>
                    <span className="text-[12.5px] font-semibold tabular-nums text-navy">
                      {formatGrams(report.gold, localeKey)}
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
            {data.elution.length === 0 ? (
              <p className="px-5 py-8 text-center text-[12.5px] text-muted">
                {t.engineering.overview.elutionEmpty}
              </p>
            ) : (
              <ul className="divide-y divide-line px-5">
                {data.elution.map((job) => (
                  <li key={job.id} className="py-3">
                    <Link
                      href={`/engineering/elution/${job.id}`}
                      className="text-[12.5px] font-semibold text-navy hover:text-orange-700 hover:underline"
                    >
                      {job.customerName}
                    </Link>
                    <p className="mt-0.5 text-[11.5px] text-muted">
                      {job.machineCode} · {job.date ? formatDay(job.date, localeKey) : "—"}
                    </p>
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <span className="text-[11.5px] tabular-nums text-muted">
                        {formatGrams(job.amount, localeKey)}
                      </span>
                      <StatusBadge
                        status={engineeringStatusKey(job.status)}
                        label={
                          t.engineering.elution.statuses[
                            job.status as keyof typeof t.engineering.elution.statuses
                          ] ?? job.status
                        }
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
            {can.viewMachinery ? (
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
