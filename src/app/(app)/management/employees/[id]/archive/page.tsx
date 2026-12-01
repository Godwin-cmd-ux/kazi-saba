import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { EmployeeArchiveView } from "@/components/hr/employee-archive-view";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.employees.archiveTitle };
}

export default async function ArchiveEmployeePage({ params }: { params: Promise<{ id: string }> }) {
  const [{ t, locale }, user, { id }] = await Promise.all([getDictionary(), requireUser(), params]);
  assertPageAccess(user, ["management.employees.archive"]);

  const employee = await prisma.employee.findUnique({
    where: { id },
    include: { department: true, position: true },
  });
  if (!employee) notFound();
  if (employee.status === "ARCHIVED") redirect(`/management/employees/${employee.id}`);

  return (
    <EmployeeArchiveView
      t={t}
      locale={locale}
      employee={{
        id: employee.id,
        seq: employee.seq,
        fullName: employee.fullName,
        departmentName: employee.department.name,
        departmentNameSw: employee.department.nameSw,
        positionTitle: employee.position?.title ?? null,
        positionTitleSw: employee.position?.titleSw ?? null,
        hiredAt: employee.hiredAt.toISOString(),
        category: employee.category,
      }}
    />
  );
}
