import type { Metadata } from "next";
import {
  ManagementDashboardView,
  type ManagementDashboardData,
} from "@/components/hr/management-dashboard-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { todayUtc } from "@/lib/hr/format";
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
        employee: { select: { id: true, fullName: true } },
      },
    }),
    prisma.dailyPerformanceReport.findMany({
      where: { reportDate: { gte: trendStart }, status: { not: "DRAFT" } },
      select: { reportDate: true },
    }),
  ]);

  const employeeByDept: Record<string, number> = {};
  for (const group of employeeGroups) employeeByDept[group.departmentId] = group._count._all;
  const casualByDept: Record<string, number> = {};
  for (const group of casualGroups) casualByDept[group.departmentId] = group._count._all;
  const reportingDeptIds = Array.from(new Set(todayReports.map((report) => report.departmentId)));
  const reportCounts = countByDay(reportTrendRows, (row) => row.reportDate, trendBuckets);

  const initial: ManagementDashboardData = {
    totalEmployees,
    activeEmployees,
    casualWorkers,
    pastWorkers,
    expiringCount,
    reportsToday,
    pendingLeave,
    departments: departments.map((department) => ({
      id: department.id,
      name: department.name,
      nameSw: department.nameSw,
    })),
    employeeByDept,
    casualByDept,
    reportingDeptIds,
    expiringContracts: expiringContracts.map((contract) => ({
      id: contract.id,
      employeeName: contract.employee.fullName,
      endDate: contract.endDate?.toISOString() ?? null,
    })),
    recentEvents: recentEvents.map((event) => ({
      id: event.id,
      employeeId: event.employee.id,
      employeeName: event.employee.fullName,
      summary: event.summary,
      type: event.type,
      effectiveDate: event.effectiveDate.toISOString(),
    })),
    reportTrend: trendBuckets.map((bucket, index) => ({
      label: bucket.label,
      value: reportCounts[index],
    })),
  };

  return (
    <ManagementDashboardView
      t={t}
      locale={locale}
      initial={initial}
      can={{
        employeesView: canDo(user, "management.employees.view"),
        employeesCreate: canDo(user, "management.employees.create"),
        casualCreate: canDo(user, "management.casual_workers.create"),
        contractCreate: canDo(user, "management.contracts.create"),
        externalCreate: canDo(user, "management.external_contracts.create"),
        performanceSubmit: canDo(user, "management.performance.submit"),
        leaveRequest: canDo(user, "management.leave.request"),
      }}
    />
  );
}
