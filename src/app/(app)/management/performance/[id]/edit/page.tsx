import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { PerformanceForm } from "@/components/hr/performance-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { reportNumber, toDateInput } from "@/lib/hr/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.performance.edit };
}

export default async function EditPerformanceReportPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ t, locale }, user, { id }] = await Promise.all([getDictionary(), requireUser(), params]);
  assertPageAccess(user, ["management.performance.submit"]);

  const report = await prisma.dailyPerformanceReport.findUnique({
    where: { id },
    include: { department: true },
  });
  if (!report) notFound();
  if (report.status !== "DRAFT" || report.submittedById !== user.id) {
    redirect(`/management/performance/${report.id}`);
  }

  const departments = await prisma.department.findMany({ orderBy: { sortOrder: "asc" } });

  return (
    <div className="mx-auto max-w-[900px] space-y-5">
      <PageHeader
        eyebrow={reportNumber(report.seq, report.reportDate)}
        title={t.management.performance.edit}
        description={`${locale === "sw" ? report.department.nameSw : report.department.name} · ${t.management.performance.statuses.DRAFT}`}
        backHref={`/management/performance/${report.id}`}
        backLabel={t.management.performance.back}
      />
      <PerformanceForm
        t={t}
        mode="edit"
        reportId={report.id}
        departments={departments.map((department) => ({
          id: department.id,
          label: locale === "sw" ? department.nameSw : department.name,
        }))}
        defaultValues={{
          departmentId: report.departmentId,
          reportDate: toDateInput(report.reportDate),
          workCompleted: report.workCompleted,
          activities: report.activities ?? "",
          achievements: report.achievements ?? "",
          challenges: report.challenges ?? "",
        }}
      />
    </div>
  );
}
