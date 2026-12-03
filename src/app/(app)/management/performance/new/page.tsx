import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { PerformanceForm } from "@/components/hr/performance-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import {
  assertDepartmentAccess,
  assertPageAccess,
  recordableDepartmentCodes,
} from "@/lib/hr/access";
import { employeeNumber, toDateInput, todayUtc } from "@/lib/hr/format";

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

  // A management performance report is filed for a real employee, and the
  // report belongs to that employee's department. It used to be pinned to the
  // "Other" department, which has no employees, so the form could never be
  // submitted on the website or the desktop.
  const employees = await prisma.employee.findMany({
    where: {
      status: "ACTIVE",
      department: { code: { in: recordableDepartmentCodes(user) } },
    },
    orderBy: { fullName: "asc" },
    select: {
      id: true,
      fullName: true,
      seq: true,
      departmentId: true,
      department: { select: { name: true, nameSw: true } },
    },
  });
  if (employees.length === 0) notFound();
  const departments = new Map<string, { id: string; label: string }>();
  for (const employee of employees) {
    if (departments.has(employee.departmentId)) continue;
    departments.set(employee.departmentId, {
      id: employee.departmentId,
      label: locale === "sw" ? employee.department.nameSw : employee.department.name,
    });
  }
  const defaultEmployee =
    employees.find((employee) => employee.id === params.employeeId) ?? employees[0];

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
        departments={[...departments.values()]}
        employees={employees.map((employee) => ({
          id: employee.id,
          label: `${employee.fullName} · ${employeeNumber(employee.seq)}`,
          departmentId: employee.departmentId,
        }))}
        cancelHref="/management/performance"
        defaultValues={{
          employeeId: defaultEmployee?.id,
          departmentId: defaultEmployee.departmentId,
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
