import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { ProductionForm } from "@/components/engineering/production-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.engineering.production.newTitle };
}

export default async function NewProductionReportPage() {
  const [{ t }, user] = await Promise.all([getDictionary(), requireUser()]);
  assertPageAccess(user, ["engineering.production.create"]);

  const machines = await prisma.machine.findMany({
    where: { status: { not: "RETIRED" } },
    orderBy: [{ name: "asc" }],
    select: { id: true, name: true, code: true },
  });

  return (
    <div className="mx-auto max-w-[860px] space-y-5">
      <PageHeader
        eyebrow={t.engineering.eyebrow}
        title={t.engineering.production.newTitle}
        description={t.engineering.production.newBody}
        backHref="/engineering/production"
        backLabel={t.engineering.production.backToList}
      />
      <ProductionForm
        t={t}
        machines={machines.map((machine) => ({ id: machine.id, label: `${machine.code} · ${machine.name}` }))}
        cancelHref="/engineering/production"
      />
    </div>
  );
}
