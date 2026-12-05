import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { toDateInput } from "@/lib/hr/format";
import { EMPLOYEE_DEPARTMENT_CODES } from "@/lib/hr/departments";
import { EmployeeEditView } from "@/components/hr/employee-edit-view";
import type { EmployeeFormValues } from "@/components/hr/employee-form";

/** The employee editor, with the page header only when it is not in a dialog. */
export async function EmployeeEditPanel({
  id,
  embedded = false,
}: {
  id: string;
  embedded?: boolean;
}) {
  const [{ t, locale }, user] = await Promise.all([getDictionary(), requireUser()]);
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
  const values: EmployeeFormValues = {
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
      canSeeSensitive && employee.basicSalaryTzs !== null ? String(employee.basicSalaryTzs) : "",
    bankName: canSeeSensitive ? employee.bankName ?? "" : "",
    bankAccount: canSeeSensitive ? employee.bankAccount ?? "" : "",
    hiredAt: toDateInput(employee.hiredAt),
    notes: employee.notes ?? "",
  };

  return (
    <EmployeeEditView
      t={t}
      locale={locale}
      embedded={embedded}
      employeeId={employee.id}
      initialValues={values}
      canSeeSensitive={canSeeSensitive}
      initialDepartments={departments.map((department) => ({
        id: department.id,
        label: locale === "sw" ? department.nameSw : department.name,
      }))}
      initialPositions={positions.map((position) => ({
        id: position.id,
        label: locale === "sw" && position.titleSw ? position.titleSw : position.title,
      }))}
      initialSupervisors={supervisors.map((item) => ({ id: item.id, label: item.fullName }))}
    />
  );
}
