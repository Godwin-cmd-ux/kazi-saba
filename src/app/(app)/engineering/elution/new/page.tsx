import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { ElutionForm } from "@/components/engineering/elution-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { machineNumber, toDateTimeInput } from "@/lib/engineering/format";
import { employeeNumber } from "@/lib/hr/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.engineering.elution.newTitle };
}

export default async function NewElutionJobPage({
  searchParams,
}: {
  searchParams: Promise<{ machineId?: string }>;
}) {
  const [{ t }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertPageAccess(user, ["engineering.elution.create"]);

  const machines = await prisma.machine.findMany({
    where: { status: { not: "RETIRED" } },
    orderBy: [{ name: "asc" }],
    select: { id: true, seq: true, name: true, code: true },
  });

  const employees = await prisma.employee.findMany({
    where: { status: "ACTIVE" },
    orderBy: { fullName: "asc" },
    select: { id: true, seq: true, fullName: true },
  });
  const defaultMachineId = machines.some((machine) => machine.id === params.machineId)
    ? params.machineId
    : undefined;
  const now = Date.now();

  return (
    <div className="mx-auto max-w-[860px] space-y-5">
      <PageHeader
        eyebrow={t.engineering.eyebrow}
        title={t.engineering.elution.newTitle}
        description={t.engineering.elution.newBody}
        backHref="/engineering/elution"
        backLabel={t.engineering.elution.backToList}
      />
      <ElutionForm
        t={t}
        machines={machines.map((machine) => ({
          id: machine.id,
          label: `${machine.code} · ${machine.name} (${machineNumber(machine.seq)})`,
        }))}
        employees={employees.map((employee) => ({
          id: employee.id,
          label: `${employee.fullName} · ${employeeNumber(employee.seq)}`,
        }))}
        defaultMachineId={defaultMachineId}
        defaultStartedAt={toDateTimeInput(new Date(now - 3_600_000))}
        defaultEndedAt={toDateTimeInput(new Date(now))}
        cancelHref="/engineering/elution"
      />
    </div>
  );
}
