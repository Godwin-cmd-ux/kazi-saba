import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { PerformanceForm } from "@/components/hr/performance-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertEmployeeWorkflowAccess } from "@/lib/hr/access";
import { toDateInput, todayUtc } from "@/lib/hr/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.performance.new };
}

export default async function NewPerformanceReportPage() {
  const [{ t, locale }, user] = await Promise.all([getDictionary(), requireUser()]);
  assertEmployeeWorkflowAccess(user, "workflows.performance.submit");

  const department = await prisma.department.findUnique({ where: { id: user.employee!.departmentId } });
  if (!department) notFound();

  return (
    <div className="mx-auto max-w-[900px] space-y-5">
      <PageHeader
        eyebrow={t.management.eyebrow}
        title={t.management.performance.new}
        description={t.management.performance.body}
        backHref="/workflows/performance"
        backLabel={t.management.performance.back}
      />
      <PerformanceForm
        t={t}
        mode="create"
        departments={[{ id: department.id, label: locale === "sw" ? department.nameSw : department.name }]}
        cancelHref="/workflows/performance"
        defaultValues={{
          departmentId: department.id,
          reportDate: toDateInput(todayUtc()),
          workCompleted: "",
          activities: "",
          achievements: "",
          challenges: "",
        }}
      />
    </div>
  );
}
