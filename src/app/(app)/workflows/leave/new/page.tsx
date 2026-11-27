import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { LeaveRequestForm } from "@/components/hr/leave-form";
import { requireUser } from "@/lib/auth/session";
import { getDictionary } from "@/lib/locale";
import { assertEmployeeWorkflowAccess } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.leave.new };
}

export default async function NewLeaveRequestPage() {
  const [{ t }, user] = await Promise.all([getDictionary(), requireUser()]);
  assertEmployeeWorkflowAccess(user, "workflows.leave.create");

  return (
    <div className="mx-auto max-w-[900px] space-y-5">
      <PageHeader
        eyebrow={t.management.eyebrow}
        title={t.management.leave.new}
        description={t.management.leave.body}
        backHref="/workflows/leave"
        backLabel={t.management.leave.back}
      />
      <LeaveRequestForm
        t={t}
        defaultEmployeeId={user.employee!.id}
        cancelHref="/workflows/leave"
      />
    </div>
  );
}
