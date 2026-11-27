import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { LeaveRequestForm } from "@/components/hr/leave-form";
import { requireUser } from "@/lib/auth/session";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, authorizedEmployeeDepartmentCodes } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.leave.register };
}

export default async function NewDepartmentLeaveRequestPage() {
  const [{ t }, user] = await Promise.all([getDictionary(), requireUser()]);
  assertPageAccess(user, ["workflows.leave.represent"]);
  if (authorizedEmployeeDepartmentCodes(user).length === 0) notFound();

  return (
    <div className="mx-auto max-w-[820px] space-y-5">
      <PageHeader
        eyebrow={t.management.eyebrow}
        title={t.management.leave.register}
        description={t.management.leave.departmentBody}
        backHref="/workflows/leave/department"
        backLabel={t.management.leave.back}
      />
      <LeaveRequestForm
        t={t}
        mode="department"
        cancelHref="/workflows/leave/department"
      />
    </div>
  );
}
