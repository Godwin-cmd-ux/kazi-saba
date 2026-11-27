import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { PerformanceForm } from "@/components/hr/performance-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertDepartmentAccess, assertPageAccess } from "@/lib/hr/access";
import { employeeNumber, toDateInput, todayUtc } from "@/lib/hr/format";
import { OTHER_DEPARTMENT_CODE } from "@/lib/hr/departments";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.performance.new };
}

export default async function NewPerformanceReportPage({
  searchParams,
}: {
  searchParams: Promise<{ employeeId?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertDepartmentAccess(user, "management");
  assertPageAccess(user, ["management.performance.submit"]);

  const [department, employees] = await Promise.all([
    prisma.department.findUnique({ where: { code: OTHER_DEPARTMENT_CODE } }),
    prisma.employee.findMany({
      where: { status: "ACTIVE", department: { code: OTHER_DEPARTMENT_CODE } },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true, seq: true },
    }),
  ]);
  if (!department) notFound();
  const defaultEmployeeId = employees.find((employee) => employee.id === params.employeeId)?.id;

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
        departments={[{ id: department.id, label: locale === "sw" ? department.nameSw : department.name }]}
        employees={employees.map((employee) => ({
          id: employee.id,
          label: `${employee.fullName} · ${employeeNumber(employee.seq)}`,
        }))}
        cancelHref="/management/performance"
        defaultValues={{
          employeeId: defaultEmployeeId,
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
