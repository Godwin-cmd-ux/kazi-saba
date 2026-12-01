import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { MachineryView, type MachineListRow } from "@/components/engineering/machinery-view";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.engineering.machines.title };
}

const PAGE_SIZE = 12;
const STATUSES = ["OPERATIONAL", "UNDER_MAINTENANCE", "OUT_OF_SERVICE", "RETIRED"] as const;

export default async function MachineryPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertPageAccess(user, ["engineering.machinery.view"]);

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const page = Math.max(1, Number(params.page) || 1);
  const print = params.print === "1";

  const where: Prisma.MachineWhereInput = statusParam ? { status: statusParam } : {};

  const [machines, total] = await Promise.all([
    prisma.machine.findMany({
      where,
      orderBy: [{ name: "asc" }],
      skip: print ? 0 : (page - 1) * PAGE_SIZE,
      take: print ? undefined : PAGE_SIZE,
    }),
    prisma.machine.count({ where }),
  ]);

  const rows: MachineListRow[] = machines.map((machine) => ({
    id: machine.id,
    seq: machine.seq,
    name: machine.name,
    category: machine.category,
    location: machine.location,
    status: machine.status,
    commissionedAt: machine.commissionedAt ? machine.commissionedAt.toISOString() : null,
  }));

  return (
    <MachineryView
      t={t}
      locale={locale}
      initialMachines={rows}
      initialTotal={total}
      initialPage={page}
      initialFilters={{ status: statusParam ?? "", page }}
      canCreate={canDo(user, "engineering.machinery.create")}
      printMode={print}
    />
  );
}
