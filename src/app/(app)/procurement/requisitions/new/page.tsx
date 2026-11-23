import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { RequisitionForm } from "@/components/procurement/requisition-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.procurement.requisitions.createTitle };
}

export default async function NewRequisitionPage() {
  const [{ t, locale }, user] = await Promise.all([getDictionary(), requireUser()]);
  assertPageAccess(user, ["procurement.requisitions.create"]);

  const departments = await prisma.department.findMany({ orderBy: { sortOrder: "asc" } });

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <PageHeader
        eyebrow={t.procurement.eyebrow}
        title={t.procurement.requisitions.createTitle}
        description={t.procurement.requisitions.createBody}
        backHref="/procurement/requisitions"
        backLabel={t.procurement.requisitions.backToList}
      />
      <RequisitionForm
        t={t}
        departments={departments.map((department) => ({
          id: department.id,
          label: locale === "sw" ? department.nameSw : department.name,
        }))}
        cancelHref="/procurement/requisitions"
      />
    </div>
  );
}
