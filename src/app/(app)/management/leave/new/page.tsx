import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { LeaveRequestForm } from "@/components/hr/leave-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertDepartmentAccess, assertPageAccess, recordableDepartmentCodes } from "@/lib/hr/access";
import { employeeNumber } from "@/lib/hr/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.leave.requestTitle };
}

export default async function NewLeaveRequestPage({
  searchParams,
}: {
  searchParams: Promise<{ employeeId?: string }>;
}) {
  const [{ t }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertDepartmentAccess(user, "management");
  assertPageAccess(user, ["management.leave.request"]);

  // A request entered by management is for any active employee; pinning the
  // list to the "Other" department (which has no employees) left the picker
  // empty, so no leave request could ever be submitted.
  const employees = await prisma.employee.findMany({
    where: {
      status: "ACTIVE",
      department: { code: { in: recordableDepartmentCodes(user) } },
    },
    orderBy: { fullName: "asc" },
    select: { id: true, seq: true, fullName: true, departmentId: true },
  });

  const defaultEmployeeId = employees.some((employee) => employee.id === params.employeeId)
    ? params.employeeId
    : undefined;

  return (
    <div className="mx-auto max-w-[820px] space-y-5">
      <PageHeader
        eyebrow={t.management.eyebrow}
        title={t.management.leave.requestTitle}
        description={t.management.leave.requestBody}
        backHref="/management/leave"
        backLabel={t.management.leave.back}
      />
      <LeaveRequestForm
        t={t}
        mode="management"
        employees={employees.map((employee) => ({
          id: employee.id,
          label: `${employee.fullName} · ${employeeNumber(employee.seq)}`,
        }))}
        defaultEmployeeId={defaultEmployeeId}
        cancelHref="/management/leave"
      />
    </div>
  );
}
