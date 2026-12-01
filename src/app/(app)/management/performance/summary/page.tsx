import type { Metadata } from "next";
import {
  PerformanceSummaryView,
  type PerformanceSummaryReportRow,
} from "@/components/hr/performance-summary-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertDepartmentAccess, assertPageAccess } from "@/lib/hr/access";
import { parseDateInput, todayUtc } from "@/lib/hr/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.performance.summaryTitle };
}

export default async function PerformanceSummaryPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertDepartmentAccess(user, "management");
  assertPageAccess(user, ["management.performance.view"]);

  const selectedDate = parseDateInput(params.date ?? null) ?? todayUtc();
  const dateInput = selectedDate.toISOString().slice(0, 10);

  const [departments, reports] = await Promise.all([
    prisma.department.findMany({ orderBy: { sortOrder: "asc" } }),
    prisma.dailyPerformanceReport.findMany({
      where: { reportDate: selectedDate },
      include: {
        submittedBy: { select: { id: true, fullName: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  const rows: PerformanceSummaryReportRow[] = reports.map((report) => ({
    id: report.id,
    seq: report.seq,
    reportDate: report.reportDate.toISOString(),
    departmentId: report.departmentId,
    status: report.status,
    submittedById: report.submittedById,
    submittedByName: report.submittedBy?.fullName ?? null,
    createdAt: report.createdAt.toISOString(),
  }));

  return (
    <PerformanceSummaryView
      t={t}
      locale={locale}
      initialDate={dateInput}
      initialDepartments={departments.map((department) => ({
        id: department.id,
        name: department.name,
        nameSw: department.nameSw,
      }))}
      initialReports={rows}
      currentUserId={user.id}
      currentUserName={user.fullName}
    />
  );
}
