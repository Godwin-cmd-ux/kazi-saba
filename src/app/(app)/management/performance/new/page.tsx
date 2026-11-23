import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { PerformanceForm } from "@/components/hr/performance-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { toDateInput, todayUtc } from "@/lib/hr/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.performance.new };
}

export default async function NewPerformanceReportPage({
  searchParams,
}: {
  searchParams: Promise<{ departmentId?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertPageAccess(user, ["management.performance.submit"]);

  const departments = await prisma.department.findMany({ orderBy: { sortOrder: "asc" } });
  const requested = params.departmentId;
  const defaultDepartmentId = departments.some((department) => department.id === requested)
    ? requested!
    : user.department?.id ?? "";

  return (
    <div className="mx-auto max-w-[900px] space-y-5">
      <PageHeader
        eyebrow={t.management.eyebrow}
        title={t.management.performance.new}
        description={t.management.performance.body}
        backHref="/management/performance"
        backLabel={t.management.performance.back}
      />
      <PerformanceForm
        t={t}
        mode="create"
        departments={departments.map((department) => ({
          id: department.id,
          label: locale === "sw" ? department.nameSw : department.name,
        }))}
        defaultValues={{
          departmentId: defaultDepartmentId,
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
