import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import {
  PerformanceReportsView,
  type PerformanceReportListRow,
} from "@/components/hr/performance-reports-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertDepartmentAccess, assertPageAccess, canDo, canUseEmployeeWorkflows } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.performance.title };
}

const PAGE_SIZE = 12;

export default async function PerformancePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; department?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertDepartmentAccess(user, "management");
  assertPageAccess(user, ["management.performance.view"]);

  const q = (params.q ?? "").trim();
  const statusParam = ["DRAFT", "SUBMITTED", "REVIEWED", "APPROVED", "RETURNED"].includes(params.status ?? "")
    ? params.status!
    : "";
  const departmentId = params.department ?? "";
  const page = Math.max(1, Number(params.page) || 1);
  const print = params.print === "1";

  const where: Prisma.DailyPerformanceReportWhereInput = {};
  if (["DRAFT", "SUBMITTED", "REVIEWED", "APPROVED", "RETURNED"].includes(statusParam)) {
    where.status = statusParam as "DRAFT" | "SUBMITTED" | "REVIEWED" | "APPROVED" | "RETURNED";
  }
  if (departmentId) where.departmentId = departmentId;
  if (q) {
    where.OR = [
      { workCompleted: { contains: q, mode: "insensitive" } },
      { department: { name: { contains: q, mode: "insensitive" } } },
      { employee: { fullName: { contains: q, mode: "insensitive" } } },
    ];
  }

  const [reports, total, departments] = await Promise.all([
    prisma.dailyPerformanceReport.findMany({
      where,
      include: {
        department: true,
        employee: { select: { fullName: true } },
        submittedBy: { select: { id: true, fullName: true } },
      },
      orderBy: [{ reportDate: "desc" }, { createdAt: "desc" }],
      skip: print ? 0 : (page - 1) * PAGE_SIZE,
      take: print ? undefined : PAGE_SIZE,
    }),
    prisma.dailyPerformanceReport.count({ where }),
    prisma.department.findMany({ orderBy: { sortOrder: "asc" } }),
  ]);

  const rows: PerformanceReportListRow[] = reports.map((report) => ({
    id: report.id,
    seq: report.seq,
    reportDate: report.reportDate.toISOString(),
    employeeId: report.employeeId,
    employeeName: report.employee?.fullName ?? null,
    departmentId: report.departmentId,
    departmentName: report.department.name,
    departmentNameSw: report.department.nameSw,
    submittedById: report.submittedById,
    submittedByName: report.submittedBy?.fullName ?? null,
    submittedAt: report.submittedAt?.toISOString() ?? null,
    workCompleted: report.workCompleted,
    status: report.status,
    createdAt: report.createdAt.toISOString(),
  }));

  return (
    <PerformanceReportsView
      t={t}
      locale={locale}
      initialReports={rows}
      initialTotal={total}
      initialFilters={{
        q,
        status: statusParam as "" | "DRAFT" | "SUBMITTED" | "REVIEWED" | "APPROVED" | "RETURNED",
        department: departmentId,
        page,
      }}
      initialDepartments={departments.map((department) => ({
        id: department.id,
        name: department.name,
        nameSw: department.nameSw,
      }))}
      initialPage={page}
      print={print}
      canSubmit={canDo(user, "management.performance.submit")}
      canWorkflows={canUseEmployeeWorkflows(user)}
      currentUserId={user.id}
      currentUserName={user.fullName}
    />
  );
}
