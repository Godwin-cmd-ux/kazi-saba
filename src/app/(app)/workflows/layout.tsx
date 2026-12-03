import type { ReactNode } from "react";
import Link from "next/link";
import { CalendarRange, ClipboardCheck } from "lucide-react";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { getDictionary } from "@/lib/locale";
import { canUseEmployeeWorkflows } from "@/lib/hr/access";
import { hasPermission } from "@/lib/rbac";
import { hasAnyPermission } from "@/lib/rbac";

export default async function WorkflowsLayout({ children }: { children: ReactNode }) {
  const [{ t }, user] = await Promise.all([getDictionary(), requireUser()]);
  // Department leave/performance representation is a management function. A
  // representative (an HR officer or the Super Administrator) is not
  // necessarily an employee of a department, so "can use employee workflows"
  // must not close these pages to them — that hid the department leave page
  // behind a 404 on both the website and the desktop.
  const canRepresentDepartments = hasPermission(user, "workflows.leave.represent");
  if (
    (!canUseEmployeeWorkflows(user) && !canRepresentDepartments) ||
    !hasAnyPermission(user, [
      "workflows.leave.view",
      "workflows.leave.create",
      "workflows.performance.view",
      "workflows.performance.submit",
    ])
  ) {
    notFound();
  }

  return (
    <div className="space-y-5">
      <nav className="flex flex-wrap gap-2 border-b border-line pb-3" aria-label={t.management.eyebrow}>
        <Link
          href="/workflows/leave"
          className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-[12.5px] font-semibold text-muted transition hover:bg-canvas hover:text-navy"
        >
          <CalendarRange className="h-4 w-4" aria-hidden />
          {t.management.leave.title}
        </Link>
        <Link
          href="/workflows/performance"
          className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-[12.5px] font-semibold text-muted transition hover:bg-canvas hover:text-navy"
        >
          <ClipboardCheck className="h-4 w-4" aria-hidden />
          {t.management.performance.title}
        </Link>
      </nav>
      {children}
    </div>
  );
}
