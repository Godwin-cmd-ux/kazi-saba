"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Archive,
  Building2,
  CalendarClock,
  ClipboardCheck,
  FileWarning,
  HardHat,
  History,
  Plus,
  UserCheck,
  Users,
} from "lucide-react";
import type { Dictionary } from "@/i18n";
import { PageHeader } from "@/components/ui/page-header";
import { StatCard } from "@/components/ui/stat-card";
import { BarChart } from "@/components/ui/bar-chart";
import { ColumnChart, DonutChart, type ChartTone } from "@/components/ui/charts";
import { Badge } from "@/components/ui/badge";
import { contractExpiryLabel, daysUntil, formatDay, todayUtc } from "@/lib/hr/format";
import { countByDay, recentDayBuckets } from "@/lib/charts";
import { desktopBridge } from "@/lib/desktop/bridge";

export type ManagementDashboardData = {
  totalEmployees: number;
  activeEmployees: number;
  casualWorkers: number;
  pastWorkers: number;
  expiringCount: number;
  reportsToday: number;
  pendingLeave: number;
  departments: { id: string; name: string; nameSw: string }[];
  employeeByDept: Record<string, number>;
  casualByDept: Record<string, number>;
  reportingDeptIds: string[];
  expiringContracts: { id: string; employeeName: string; endDate: string | null }[];
  recentEvents: {
    id: string;
    employeeId: string;
    employeeName: string;
    summary: string;
    type: string;
    effectiveDate: string;
  }[];
  reportTrend: { label: string; value: number }[];
};

export type ManagementDashboardPermissions = {
  employeesView: boolean;
  employeesCreate: boolean;
  casualCreate: boolean;
  contractCreate: boolean;
  externalCreate: boolean;
  performanceSubmit: boolean;
  leaveRequest: boolean;
};

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function dateString(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString();
  return null;
}

function dayKey(value: unknown): string | null {
  const iso = dateString(value);
  return iso ? new Date(iso).toISOString().slice(0, 10) : null;
}

export function ManagementDashboardView({
  t,
  locale,
  initial,
  can,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initial: ManagementDashboardData;
  can: ManagementDashboardPermissions;
}) {
  const [data, setData] = useState(initial);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    const readLocal = async (): Promise<void> => {
      try {
        const [employees, casualRows, contracts, reports, leaveRows, departmentRows, eventRows] =
          await Promise.all([
            bridge.listRecords({ resource: "Employee", limit: 5000 }),
            bridge.listRecords({ resource: "CasualWorker", limit: 5000 }),
            bridge.listRecords({ resource: "EmploymentContract", limit: 5000 }),
            bridge.listRecords({ resource: "DailyPerformanceReport", limit: 5000 }),
            bridge.listRecords({ resource: "LeaveRequest", limit: 5000 }),
            bridge.listRecords({ resource: "Department", limit: 500 }),
            bridge.listRecords({ resource: "EmploymentEvent", limit: 5000 }),
          ]);
        if (cancelled) return;

        // Before the first snapshot lands the local mirror is empty. Replacing
        // the server-rendered figures with those zeros is what made the
        // overview read 0/0 on a fresh install, so keep the server data and
        // keep checking until the local copy catches up.
        if (employees.length === 0 && initial.totalEmployees > 0 && attempt < 100) {
          attempt += 1;
          retry = setTimeout(() => void readLocal(), 3000);
          return;
        }

        const today = todayUtc();
        const todayKey = today.toISOString().slice(0, 10);
        const soon = today.getTime() + 60 * 86_400_000;
        const employeeById = new Map(employees.map((row) => [asString(row.id), row]));
        const departments = departmentRows
          .map((row) => ({
            id: asString(row.id),
            name: asString(row.name),
            nameSw: asString(row.nameSw) || asString(row.name),
            sortOrder: typeof row.sortOrder === "number" ? row.sortOrder : 0,
          }))
          .sort((a, b) => a.sortOrder - b.sortOrder);
        const employeesByDept: Record<string, number> = {};
        const casualByDept: Record<string, number> = {};

        const activeEmployees = employees.filter((row) => asString(row.status) === "ACTIVE");
        const activeCasual = casualRows.filter((row) => asString(row.status) === "ACTIVE");
        for (const row of activeEmployees) {
          const id = asString(row.departmentId);
          employeesByDept[id] = (employeesByDept[id] ?? 0) + 1;
        }
        for (const row of activeCasual) {
          const id = asString(row.departmentId);
          casualByDept[id] = (casualByDept[id] ?? 0) + 1;
        }

        const expiring = contracts
          .filter((row) => {
            if (asString(row.status) !== "ACTIVE") return false;
            const end = dateString(row.endDate);
            if (!end) return false;
            const time = new Date(end).getTime();
            return time >= today.getTime() && time <= soon;
          })
          .sort((a, b) => (dateString(a.endDate) ?? "").localeCompare(dateString(b.endDate) ?? ""));

        const todayReports = reports.filter(
          (row) => dayKey(row.reportDate) === todayKey && asString(row.status) !== "DRAFT",
        );
        const buckets = recentDayBuckets(7, localeKey);
        const trendRows = reports.filter((row) => asString(row.status) !== "DRAFT");
        const counts = countByDay(
          trendRows,
          (row) => {
            const iso = dateString(row.reportDate);
            return iso ? new Date(iso) : null;
          },
          buckets,
        );

        const events = [...eventRows]
          .sort((a, b) => {
            const effective = (dateString(b.effectiveDate) ?? "").localeCompare(
              dateString(a.effectiveDate) ?? "",
            );
            if (effective !== 0) return effective;
            return (dateString(b.createdAt) ?? "").localeCompare(dateString(a.createdAt) ?? "");
          })
          .slice(0, 6)
          .map((row) => ({
            id: asString(row.id),
            employeeId: asString(row.employeeId),
            employeeName: asString(employeeById.get(asString(row.employeeId))?.fullName) || "—",
            summary: asString(row.summary),
            type: asString(row.type),
            effectiveDate: dateString(row.effectiveDate) ?? "",
          }));

        setData({
          totalEmployees: employees.length,
          activeEmployees: activeEmployees.length,
          casualWorkers: activeCasual.length,
          pastWorkers: employees.filter((row) => asString(row.status) === "ARCHIVED").length,
          expiringCount: expiring.length,
          reportsToday: todayReports.length,
          pendingLeave: leaveRows.filter((row) => asString(row.status) === "PENDING").length,
          departments: departments.map(({ id, name, nameSw }) => ({ id, name, nameSw })),
          employeeByDept: employeesByDept,
          casualByDept: casualByDept,
          reportingDeptIds: Array.from(new Set(todayReports.map((row) => asString(row.departmentId)))),
          expiringContracts: expiring.slice(0, 6).map((row) => ({
            id: asString(row.id),
            employeeName:
              asString(employeeById.get(asString(row.employeeId))?.fullName) || "—",
            endDate: dateString(row.endDate),
          })),
          recentEvents: events,
          reportTrend: buckets.map((bucket, index) => ({
            label: bucket.label,
            value: counts[index],
          })),
        });
      } catch {
        // Keep the server-rendered snapshot if the local profile is closed.
      }
    };

    void readLocal();
    return () => {
      cancelled = true;
      if (retry) clearTimeout(retry);
    };
  }, [localeKey, initial.totalEmployees]);

  const reportingDepts = new Set(data.reportingDeptIds);
  const workforceItems = data.departments.map((department) => ({
    label: locale === "sw" ? department.nameSw : department.name,
    value: data.employeeByDept[department.id] ?? 0,
    secondary: data.casualByDept[department.id] ?? 0,
  }));

  const workforceMix: { label: string; value: number; tone: ChartTone }[] = [
    { label: t.management.kpis.activeEmployees, value: data.activeEmployees, tone: "navy" },
    { label: t.management.kpis.casualWorkers, value: data.casualWorkers, tone: "orange" },
    { label: t.management.charts.archived, value: data.pastWorkers, tone: "steel" },
  ];

  const quickActions = [
    {
      href: "/management/employees/new",
      label: t.management.quick.addEmployee,
      icon: Users,
      allowed: can.employeesCreate,
    },
    {
      href: "/management/casual-workers/new",
      label: t.management.quick.addCasual,
      icon: HardHat,
      allowed: can.casualCreate,
    },
    {
      href: "/management/contracts/new",
      label: t.management.quick.newContract,
      icon: FileWarning,
      allowed: can.contractCreate,
    },
    {
      href: "/management/external-contracts/new",
      label: t.management.quick.newExternalContract,
      icon: FileWarning,
      allowed: can.externalCreate,
    },
    {
      href: "/management/performance/new",
      label: t.management.quick.submitReport,
      icon: ClipboardCheck,
      allowed: can.performanceSubmit,
    },
    {
      href: "/management/leave/new",
      label: t.management.quick.requestLeave,
      icon: CalendarClock,
      allowed: can.leaveRequest,
    },
  ].filter((action) => action.allowed);

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader
        eyebrow={t.management.eyebrow}
        title={t.management.dashboardTitle}
        description={t.management.dashboardBody}
        actions={
          can.employeesView ? (
            <Link
              href="/management/employees"
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-orange-600 px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-orange-700"
            >
              <Users className="h-4 w-4" aria-hidden />
              {t.management.employees.title}
            </Link>
          ) : null
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={Users}
          label={t.management.kpis.totalEmployees}
          value={data.totalEmployees}
          hint={t.management.employees.body}
          href="/management/employees"
        />
        <StatCard
          icon={UserCheck}
          label={t.management.kpis.activeEmployees}
          value={data.activeEmployees}
          tone="success"
          hint={t.management.employees.activeShort}
          href="/management/employees?status=ACTIVE"
        />
        <StatCard
          icon={HardHat}
          label={t.management.kpis.casualWorkers}
          value={data.casualWorkers}
          tone="orange"
          hint={t.management.casual.body}
          href="/management/casual-workers"
        />
        <StatCard
          icon={Archive}
          label={t.management.kpis.pastWorkers}
          value={data.pastWorkers}
          hint={t.management.past.body}
          href="/management/past-workers"
        />
        <StatCard
          icon={FileWarning}
          label={t.management.kpis.expiringContracts}
          value={data.expiringCount}
          tone={data.expiringCount > 0 ? "warning" : "navy"}
          hint={t.management.expiring.body}
          href="/management/contracts?filter=expiring"
        />
        <StatCard
          icon={ClipboardCheck}
          label={t.management.kpis.reportsToday}
          value={data.reportsToday}
          tone="navy"
          hint={t.management.reports.body}
          href="/management/performance/summary"
        />
        <StatCard
          icon={CalendarClock}
          label={t.management.kpis.pendingLeave}
          value={data.pendingLeave}
          tone={data.pendingLeave > 0 ? "warning" : "success"}
          hint={t.management.leave.pending}
          href="/management/leave"
        />
        <StatCard
          icon={Building2}
          label={t.management.kpis.departmentsReporting}
          value={`${reportingDepts.size}/${data.departments.length}`}
          tone="navy"
          hint={t.management.reports.title}
          href="/management/performance/summary"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card">
          <div className="border-b border-line px-5 py-4 sm:px-6">
            <h2 className="section-title">{t.management.charts.workforceTitle}</h2>
            <p className="mt-0.5 text-[12px] leading-5 text-muted">{t.management.charts.workforceBody}</p>
          </div>
          <DonutChart items={workforceMix} emptyLabel={t.management.charts.workforceEmpty} />
        </section>
        <section className="card lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4 sm:px-6">
            <div>
              <h2 className="section-title">{t.management.charts.reportsTitle}</h2>
              <p className="mt-0.5 text-[12px] leading-5 text-muted">{t.management.charts.reportsBody}</p>
            </div>
            <Link
              href="/management/performance/summary"
              className="text-[12.5px] font-semibold text-orange-700 underline-offset-4 hover:underline"
            >
              {t.management.reports.summary}
            </Link>
          </div>
          <ColumnChart items={data.reportTrend} emptyLabel={t.management.charts.reportsEmpty} />
        </section>
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <section className="card">
            <div className="flex flex-col gap-1 border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.management.workforce.title}</h2>
              <p className="text-[12.5px] leading-5 text-muted">{t.management.workforce.body}</p>
              <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-navy" aria-hidden />
                  {t.management.kpis.activeEmployees}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-orange-500/70" aria-hidden />
                  {t.management.kpis.casualWorkers}
                </span>
              </div>
            </div>
            <BarChart items={workforceItems} emptyLabel={t.management.workforce.empty} />
          </section>

          <section className="card">
            <div className="flex flex-col gap-1 border-b border-line px-5 py-4 sm:px-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="section-title">{t.management.reports.title}</h2>
                <Link
                  href="/management/performance/summary"
                  className="text-[12.5px] font-semibold text-orange-700 underline-offset-4 hover:underline"
                >
                  {t.management.reports.summary}
                </Link>
              </div>
              <p className="text-[12.5px] leading-5 text-muted">{t.management.reports.body}</p>
            </div>
            <ul className="divide-y divide-line px-5 sm:px-6">
              {data.departments.map((department) => {
                const submitted = reportingDepts.has(department.id);
                return (
                  <li key={department.id} className="flex items-center justify-between gap-3 py-3">
                    <span className="min-w-0 truncate text-[13px] font-medium text-ink">
                      {locale === "sw" ? department.nameSw : department.name}
                    </span>
                    <Badge tone={submitted ? "success" : "warning"} dot>
                      {submitted ? t.management.reports.submitted : t.management.reports.pending}
                    </Badge>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.management.recent.title}</h2>
              <p className="mt-0.5 text-[12.5px] leading-5 text-muted">{t.management.recent.body}</p>
            </div>
            {data.recentEvents.length === 0 ? (
              <div className="flex flex-col items-center px-5 py-10 text-center">
                <History className="h-6 w-6 text-muted/50" aria-hidden />
                <p className="mt-2 text-[12.5px] text-muted">{t.management.recent.empty}</p>
              </div>
            ) : (
              <ul className="divide-y divide-line px-5 sm:px-6">
                {data.recentEvents.map((event) => (
                  <li key={event.id} className="flex items-start gap-3 py-3">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-orange-600/70" aria-hidden />
                    <div className="min-w-0">
                      <p className="text-[12.5px] font-medium text-ink">
                        <Link
                          href={`/management/employees/${event.employeeId}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {event.employeeName}
                        </Link>
                        <span className="font-normal text-muted"> · {event.summary}</span>
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted">
                        {t.management.history[event.type as keyof typeof t.management.history] ?? event.type} ·{" "}
                        {formatDay(event.effectiveDate, localeKey)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="space-y-5">
          <section className="card">
            <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-4">
              <div>
                <h2 className="section-title">{t.management.expiring.title}</h2>
                <p className="mt-0.5 text-[12px] leading-5 text-muted">{t.management.expiring.body}</p>
              </div>
              <FileWarning className="h-5 w-5 shrink-0 text-orange-600" aria-hidden />
            </div>
            {data.expiringContracts.length === 0 ? (
              <p className="px-5 py-8 text-center text-[12.5px] text-muted">{t.management.expiring.empty}</p>
            ) : (
              <ul className="divide-y divide-line px-5">
                {data.expiringContracts.map((contract) => (
                  <li key={contract.id} className="py-3">
                    <Link
                      href={`/management/contracts/${contract.id}`}
                      className="text-[12.5px] font-semibold text-navy hover:text-orange-700 hover:underline"
                    >
                      {contract.employeeName}
                    </Link>
                    <p className="mt-0.5 flex items-center justify-between gap-2 text-[11.5px] text-muted">
                      <span>{contract.endDate ? formatDay(contract.endDate, localeKey) : "—"}</span>
                      <Badge
                        tone={
                          contract.endDate && daysUntil(new Date(contract.endDate)) <= 14 ? "danger" : "warning"
                        }
                      >
                        {contractExpiryLabel(contract.endDate ? new Date(contract.endDate) : null, {
                          noEnd: t.management.contracts.noEnd,
                          daysLeft: t.management.expiring.daysLeft,
                        })}
                      </Badge>
                    </p>
                  </li>
                ))}
              </ul>
            )}
            <div className="border-t border-line px-5 py-3">
              <Link
                href="/management/contracts?filter=expiring"
                className="text-[12.5px] font-semibold text-orange-700 underline-offset-4 hover:underline"
              >
                {t.management.expiring.viewAll}
              </Link>
            </div>
          </section>

          {quickActions.length > 0 ? (
            <section className="card">
              <div className="border-b border-line px-5 py-4">
                <h2 className="section-title">{t.management.quick.title}</h2>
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
        </aside>
      </div>
    </div>
  );
}
