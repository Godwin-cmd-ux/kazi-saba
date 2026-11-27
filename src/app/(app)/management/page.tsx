import type { Metadata } from "next";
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
import { PageHeader } from "@/components/ui/page-header";
import { StatCard } from "@/components/ui/stat-card";
import { BarChart } from "@/components/ui/bar-chart";
import { ColumnChart, DonutChart, type ChartTone } from "@/components/ui/charts";
import { Badge } from "@/components/ui/badge";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { contractExpiryLabel, daysUntil, formatDay, todayUtc } from "@/lib/hr/format";
import { countByDay, recentDayBuckets, seriesStart } from "@/lib/charts";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.dashboardTitle };
}

export default async function ManagementDashboardPage() {
  const [{ t, locale }, user] = await Promise.all([getDictionary(), requireUser()]);
  assertPageAccess(user, ["management.employees.view", "management.performance.view"]);

  const today = todayUtc();
  const soon = new Date(today.getTime() + 60 * 86_400_000);
  const trendBuckets = recentDayBuckets(7, locale === "sw" ? "sw-TZ" : "en-GB");
  const trendStart = seriesStart(trendBuckets);

  const [
    totalEmployees,
    activeEmployees,
    casualWorkers,
    pastWorkers,
    expiringCount,
    reportsToday,
    pendingLeave,
    departments,
    employeeGroups,
    casualGroups,
    expiringContracts,
    todayReports,
    recentEvents,
    reportTrendRows,
  ] = await Promise.all([
    prisma.employee.count(),
    prisma.employee.count({ where: { status: "ACTIVE" } }),
    prisma.casualWorker.count({ where: { status: "ACTIVE" } }),
    prisma.employee.count({ where: { status: "ARCHIVED" } }),
    prisma.employmentContract.count({
      where: { status: "ACTIVE", endDate: { gte: today, lte: soon } },
    }),
    prisma.dailyPerformanceReport.count({
      where: { reportDate: today, status: { not: "DRAFT" } },
    }),
    prisma.leaveRequest.count({ where: { status: "PENDING" } }),
    prisma.department.findMany({ orderBy: { sortOrder: "asc" } }),
    prisma.employee.groupBy({
      by: ["departmentId"],
      where: { status: "ACTIVE" },
      _count: { _all: true },
    }),
    prisma.casualWorker.groupBy({
      by: ["departmentId"],
      where: { status: "ACTIVE" },
      _count: { _all: true },
    }),
    prisma.employmentContract.findMany({
      where: { status: "ACTIVE", endDate: { gte: today, lte: soon } },
      include: { employee: { select: { id: true, fullName: true } } },
      orderBy: { endDate: "asc" },
      take: 6,
    }),
    prisma.dailyPerformanceReport.findMany({
      where: { reportDate: today, status: { not: "DRAFT" } },
      select: { departmentId: true },
    }),
    prisma.employmentEvent.findMany({
      orderBy: [{ effectiveDate: "desc" }, { createdAt: "desc" }],
      take: 6,
      include: {
        employee: { select: { id: true, fullName: true, status: true } },
      },
    }),
    prisma.dailyPerformanceReport.findMany({
      where: { reportDate: { gte: trendStart }, status: { not: "DRAFT" } },
      select: { reportDate: true },
    }),
  ]);

  const employeeByDept = new Map(employeeGroups.map((group) => [group.departmentId, group._count._all]));
  const casualByDept = new Map(casualGroups.map((group) => [group.departmentId, group._count._all]));
  const reportingDepts = new Set(todayReports.map((report) => report.departmentId));

  const workforceItems = departments.map((department) => ({
    label: locale === "sw" ? department.nameSw : department.name,
    value: employeeByDept.get(department.id) ?? 0,
    secondary: casualByDept.get(department.id) ?? 0,
  }));

  const workforceMix: { label: string; value: number; tone: ChartTone }[] = [
    { label: t.management.kpis.activeEmployees, value: activeEmployees, tone: "navy" },
    { label: t.management.kpis.casualWorkers, value: casualWorkers, tone: "orange" },
    { label: t.management.charts.archived, value: pastWorkers, tone: "steel" },
  ];
  const reportCounts = countByDay(reportTrendRows, (row) => row.reportDate, trendBuckets);
  const reportTrend = trendBuckets.map((bucket, index) => ({
    label: bucket.label,
    value: reportCounts[index],
  }));

  const quickActions = [
    {
      href: "/management/employees/new",
      label: t.management.quick.addEmployee,
      icon: Users,
      allowed: canDo(user, "management.employees.create"),
    },
    {
      href: "/management/casual-workers/new",
      label: t.management.quick.addCasual,
      icon: HardHat,
      allowed: canDo(user, "management.casual_workers.create"),
    },
    {
      href: "/management/contracts/new",
      label: t.management.quick.newContract,
      icon: FileWarning,
      allowed: canDo(user, "management.contracts.create"),
    },
    {
      href: "/management/external-contracts/new",
      label: t.management.quick.newExternalContract,
      icon: FileWarning,
      allowed: canDo(user, "management.external_contracts.create"),
    },
    {
      href: "/management/performance/new",
      label: t.management.quick.submitReport,
      icon: ClipboardCheck,
      allowed: canDo(user, "management.performance.submit"),
    },
    {
      href: "/management/leave/new",
      label: t.management.quick.requestLeave,
      icon: CalendarClock,
      allowed: canDo(user, "management.leave.request"),
    },
  ].filter((action) => action.allowed);

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader
        eyebrow={t.management.eyebrow}
        title={t.management.dashboardTitle}
        description={t.management.dashboardBody}
        actions={
          canDo(user, "management.employees.view") ? (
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
          value={totalEmployees}
          hint={t.management.employees.body}
          href="/management/employees"
        />
        <StatCard
          icon={UserCheck}
          label={t.management.kpis.activeEmployees}
          value={activeEmployees}
          tone="success"
          hint={t.management.employees.activeShort}
          href="/management/employees?status=ACTIVE"
        />
        <StatCard
          icon={HardHat}
          label={t.management.kpis.casualWorkers}
          value={casualWorkers}
          tone="orange"
          hint={t.management.casual.body}
          href="/management/casual-workers"
        />
        <StatCard
          icon={Archive}
          label={t.management.kpis.pastWorkers}
          value={pastWorkers}
          hint={t.management.past.body}
          href="/management/past-workers"
        />
        <StatCard
          icon={FileWarning}
          label={t.management.kpis.expiringContracts}
          value={expiringCount}
          tone={expiringCount > 0 ? "warning" : "navy"}
          hint={t.management.expiring.body}
          href="/management/contracts?filter=expiring"
        />
        <StatCard
          icon={ClipboardCheck}
          label={t.management.kpis.reportsToday}
          value={reportsToday}
          tone="navy"
          hint={t.management.reports.body}
          href="/management/performance/summary"
        />
        <StatCard
          icon={CalendarClock}
          label={t.management.kpis.pendingLeave}
          value={pendingLeave}
          tone={pendingLeave > 0 ? "warning" : "success"}
          hint={t.management.leave.pending}
          href="/management/leave"
        />
        <StatCard
          icon={Building2}
          label={t.management.kpis.departmentsReporting}
          value={`${reportingDepts.size}/${departments.length}`}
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
          <ColumnChart items={reportTrend} emptyLabel={t.management.charts.reportsEmpty} />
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
              {departments.map((department) => {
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
            {recentEvents.length === 0 ? (
              <div className="flex flex-col items-center px-5 py-10 text-center">
                <History className="h-6 w-6 text-muted/50" aria-hidden />
                <p className="mt-2 text-[12.5px] text-muted">{t.management.recent.empty}</p>
              </div>
            ) : (
              <ul className="divide-y divide-line px-5 sm:px-6">
                {recentEvents.map((event) => (
                  <li key={event.id} className="flex items-start gap-3 py-3">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-orange-600/70" aria-hidden />
                    <div className="min-w-0">
                      <p className="text-[12.5px] font-medium text-ink">
                        <Link
                          href={`/management/employees/${event.employee.id}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {event.employee.fullName}
                        </Link>
                        <span className="font-normal text-muted"> · {event.summary}</span>
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted">
                        {t.management.history[event.type]} · {formatDay(event.effectiveDate, locale === "sw" ? "sw-TZ" : "en-GB")}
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
            {expiringContracts.length === 0 ? (
              <p className="px-5 py-8 text-center text-[12.5px] text-muted">
                {t.management.expiring.empty}
              </p>
            ) : (
              <ul className="divide-y divide-line px-5">
                {expiringContracts.map((contract) => (
                  <li key={contract.id} className="py-3">
                    <Link
                      href={`/management/contracts/${contract.id}`}
                      className="text-[12.5px] font-semibold text-navy hover:text-orange-700 hover:underline"
                    >
                      {contract.employee.fullName}
                    </Link>
                    <p className="mt-0.5 flex items-center justify-between gap-2 text-[11.5px] text-muted">
                      <span>
                        {contract.endDate ? formatDay(contract.endDate, locale === "sw" ? "sw-TZ" : "en-GB") : "—"}
                      </span>
                      <Badge tone={daysUntil(contract.endDate ?? new Date()) <= 14 ? "danger" : "warning"}>
                        {contractExpiryLabel(contract.endDate, {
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
