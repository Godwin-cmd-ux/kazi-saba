import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { EmployeeForm } from "@/components/hr/employee-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { toDateInput, todayUtc } from "@/lib/hr/format";
import { EMPLOYEE_DEPARTMENT_CODES } from "@/lib/hr/departments";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.employees.registerTitle };
}

export default async function NewEmployeePage() {
  const [{ t, locale }, user] = await Promise.all([getDictionary(), requireUser()]);
  assertPageAccess(user, ["management.employees.create"]);

  const [departments, positions, supervisors] = await Promise.all([
    prisma.department.findMany({
      where: { code: { in: [...EMPLOYEE_DEPARTMENT_CODES] } },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.position.findMany({ orderBy: { title: "asc" } }),
    prisma.employee.findMany({
      where: { status: "ACTIVE" },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true },
    }),
  ]);

  return (
    <div className="mx-auto max-w-[1000px] space-y-5">
      <PageHeader
        eyebrow={t.management.eyebrow}
        title={t.management.employees.registerTitle}
        description={t.management.employees.registerBody}
        backHref="/management/employees"
        backLabel={t.management.employees.back}
      />
      <EmployeeForm
        t={t}
        mode="create"
        canSeeSensitive={canDo(user, "management.sensitive.view")}
        departments={departments.map((department) => ({
          id: department.id,
          label: locale === "sw" ? department.nameSw : department.name,
        }))}
        positions={positions.map((position) => ({
          id: position.id,
          label: locale === "sw" && position.titleSw ? position.titleSw : position.title,
        }))}
        supervisors={supervisors.map((employee) => ({ id: employee.id, label: employee.fullName }))}
        defaultValues={{
          fullName: "",
          phone: "",
          email: "",
          dateOfBirth: "",
          nidaNumber: "",
          fromField: "",
          relativeName: "",
          relativePhone: "",
          sponsor1Name: "",
          sponsor1Phone: "",
          sponsor2Name: "",
          sponsor2Phone: "",
          departmentId: user.department?.id ?? "",
          positionId: "",
          supervisorId: "",
          category: "PERMANENT",
          salaryGrade: "",
          basicSalaryTzs: "",
          bankName: "",
          bankAccount: "",
          hiredAt: toDateInput(todayUtc()),
          notes: "",
        }}
        cancelHref="/management/employees"
      />
    </div>
  );
}
