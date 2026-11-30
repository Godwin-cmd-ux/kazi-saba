import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { EmployeeForm } from "@/components/hr/employee-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { employeeNumber, toDateInput } from "@/lib/hr/format";
import { EMPLOYEE_DEPARTMENT_CODES } from "@/lib/hr/departments";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.employees.editTitle };
}

export default async function EditEmployeePage({ params }: { params: Promise<{ id: string }> }) {
  const [{ t, locale }, user, { id }] = await Promise.all([getDictionary(), requireUser(), params]);
  assertPageAccess(user, ["management.employees.edit"]);

  const employee = await prisma.employee.findUnique({ where: { id } });
  if (!employee) notFound();
  if (employee.status === "ARCHIVED") redirect(`/management/employees/${employee.id}`);

  const [departments, positions, supervisors] = await Promise.all([
    prisma.department.findMany({
      where: { code: { in: [...EMPLOYEE_DEPARTMENT_CODES] } },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.position.findMany({ orderBy: { title: "asc" } }),
    prisma.employee.findMany({
      where: { status: "ACTIVE", id: { not: employee.id } },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true },
    }),
  ]);

  const canSeeSensitive = canDo(user, "management.sensitive.view");

  return (
    <div className="mx-auto max-w-[1000px] space-y-5">
      <PageHeader
        eyebrow={`${employeeNumber(employee.seq)} · ${employee.fullName}`}
        title={t.management.employees.editTitle}
        description={t.management.employees.editBody}
        backHref={`/management/employees/${employee.id}`}
        backLabel={t.management.employees.viewProfile}
      />
      <EmployeeForm
        t={t}
        mode="edit"
        canSeeSensitive={canSeeSensitive}
        departments={departments.map((department) => ({
          id: department.id,
          label: locale === "sw" ? department.nameSw : department.name,
        }))}
        positions={positions.map((position) => ({
          id: position.id,
          label: locale === "sw" && position.titleSw ? position.titleSw : position.title,
        }))}
        supervisors={supervisors.map((item) => ({ id: item.id, label: item.fullName }))}
        defaultValues={{
          id: employee.id,
          fullName: employee.fullName,
          phone: employee.phone,
          email: employee.email ?? "",
          dateOfBirth: toDateInput(employee.dateOfBirth),
          nidaNumber: canSeeSensitive ? employee.nidaNumber ?? "" : "",
          fromField: employee.fromField ?? "",
          relativeName: employee.relativeName ?? "",
          relativePhone: employee.relativePhone ?? "",
          sponsor1Name: employee.sponsor1Name ?? "",
          sponsor1Phone: employee.sponsor1Phone ?? "",
          sponsor2Name: employee.sponsor2Name ?? "",
          sponsor2Phone: employee.sponsor2Phone ?? "",
          departmentId: employee.departmentId,
          positionId: employee.positionId ?? "",
          supervisorId: employee.supervisorId ?? "",
          category: employee.category,
          salaryGrade: canSeeSensitive ? employee.salaryGrade ?? "" : "",
          basicSalaryTzs:
            canSeeSensitive && employee.basicSalaryTzs !== null
              ? String(employee.basicSalaryTzs)
              : "",
          bankName: canSeeSensitive ? employee.bankName ?? "" : "",
          bankAccount: canSeeSensitive ? employee.bankAccount ?? "" : "",
          hiredAt: toDateInput(employee.hiredAt),
          notes: employee.notes ?? "",
        }}
        cancelHref={`/management/employees/${employee.id}`}
      />
    </div>
  );
}
