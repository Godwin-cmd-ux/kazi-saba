import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { CasualWorkerForm } from "@/components/hr/casual-worker-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.casual.registerTitle };
}

export default async function NewCasualWorkerPage({
  searchParams,
}: {
  searchParams: Promise<{ departmentId?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertPageAccess(user, ["management.casual_workers.create"]);

  const departments = await prisma.department.findMany({ orderBy: { sortOrder: "asc" } });
  const requested = params.departmentId;
  const defaultDepartmentId = departments.some((department) => department.id === requested)
    ? requested!
    : user.department?.id ?? "";

  return (
    <div className="mx-auto max-w-[900px] space-y-5">
      <PageHeader
        eyebrow={t.management.eyebrow}
        title={t.management.casual.registerTitle}
        description={t.management.casual.registerBody}
        backHref="/management/casual-workers"
        backLabel={t.management.casual.back}
      />
      <CasualWorkerForm
        t={t}
        departments={departments.map((department) => ({
          id: department.id,
          label: locale === "sw" ? department.nameSw : department.name,
        }))}
        defaultDepartmentId={defaultDepartmentId}
        cancelHref="/management/casual-workers"
      />
    </div>
  );
}
