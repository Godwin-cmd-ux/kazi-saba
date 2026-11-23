import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { WorkOrderForm } from "@/components/engineering/work-order-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.engineering.maintenance.newTitle };
}

export default async function NewWorkOrderPage({
  searchParams,
}: {
  searchParams: Promise<{ machineId?: string }>;
}) {
  const [{ t }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertPageAccess(user, ["engineering.maintenance.create"]);

  const machines = await prisma.machine.findMany({
    where: { status: { not: "RETIRED" } },
    orderBy: [{ name: "asc" }],
    select: { id: true, name: true, code: true },
  });

  const defaultMachineId = machines.some((machine) => machine.id === params.machineId)
    ? params.machineId
    : undefined;

  return (
    <div className="mx-auto max-w-[860px] space-y-5">
      <PageHeader
        eyebrow={t.engineering.eyebrow}
        title={t.engineering.maintenance.newTitle}
        description={t.engineering.maintenance.newBody}
        backHref="/engineering/maintenance"
        backLabel={t.engineering.maintenance.backToList}
      />
      <WorkOrderForm
        t={t}
        machines={machines.map((machine) => ({ id: machine.id, label: `${machine.code} · ${machine.name}` }))}
        defaultMachineId={defaultMachineId}
        cancelHref="/engineering/maintenance"
      />
    </div>
  );
}
