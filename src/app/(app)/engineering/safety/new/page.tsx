import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { SafetyForm } from "@/components/engineering/safety-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.engineering.safety.newTitle };
}

export default async function NewSafetyInspectionPage() {
  const [{ t }, user] = await Promise.all([getDictionary(), requireUser()]);
  assertPageAccess(user, ["engineering.safety.create"]);

  const machines = await prisma.machine.findMany({
    where: { status: { not: "RETIRED" } },
    orderBy: [{ name: "asc" }],
    select: { id: true, name: true, code: true },
  });

  return (
    <div className="mx-auto max-w-[860px] space-y-5">
      <PageHeader
        eyebrow={t.engineering.eyebrow}
        title={t.engineering.safety.newTitle}
        description={t.engineering.safety.newBody}
        backHref="/engineering/safety"
        backLabel={t.engineering.safety.backToList}
      />
      <SafetyForm
        t={t}
        machines={machines.map((machine) => ({ id: machine.id, label: `${machine.code} · ${machine.name}` }))}
        cancelHref="/engineering/safety"
      />
    </div>
  );
}
