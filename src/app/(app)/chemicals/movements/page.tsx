import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import {
  ChemicalMovementsView,
  MOVEMENT_TYPES,
  type MovementRow,
} from "@/components/chemicals/movements-view";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.chemicals.movements.title };
}

const PAGE_SIZE = 20;

export default async function MovementsPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; chemical?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["chemical.movements.view"]);
  const printing = params.print === "1";

  const typeParam = MOVEMENT_TYPES.includes(params.type as (typeof MOVEMENT_TYPES)[number])
    ? (params.type as (typeof MOVEMENT_TYPES)[number])
    : undefined;
  const page = Math.max(1, Number(params.page) || 1);

  const where: Prisma.ChemicalMovementWhereInput = {};
  if (typeParam) where.type = typeParam;
  if (params.chemical) where.chemicalId = params.chemical;

  const [chemicals, movements, total] = await Promise.all([
    prisma.chemical.findMany({ orderBy: { name: "asc" }, select: { id: true, code: true, name: true } }),
    prisma.chemicalMovement.findMany({
      where,
      include: {
        chemical: { select: { code: true, name: true, baseUnit: true } },
        batch: { select: { id: true, batchNumber: true } },
        createdBy: { select: { fullName: true } },
      },
      orderBy: [{ createdAt: "desc" }, { seq: "desc" }],
      skip: printing ? 0 : (page - 1) * PAGE_SIZE,
      take: printing ? undefined : PAGE_SIZE,
    }),
    prisma.chemicalMovement.count({ where }),
  ]);

  const rows: MovementRow[] = movements.map((movement) => ({
    id: movement.id,
    type: movement.type,
    chemicalId: movement.chemicalId,
    chemicalCode: movement.chemical.code,
    chemicalName: movement.chemical.name,
    baseUnit: movement.chemical.baseUnit,
    batchId: movement.batchId,
    batchNumber: movement.batch.batchNumber,
    quantity: movement.quantity.toString(),
    balanceAfter: movement.balanceAfter.toString(),
    sourceType: movement.sourceType,
    sourceId: movement.sourceId,
    createdByName: movement.createdBy?.fullName ?? null,
    createdAt: movement.createdAt.toISOString(),
    seq: movement.seq,
  }));

  return (
    <ChemicalMovementsView
      t={t}
      locale={locale}
      initialRows={rows}
      initialTotal={total}
      initialChemicals={chemicals}
      initialFilters={{ type: typeParam ?? "", chemical: params.chemical ?? "" }}
      initialPage={page}
      printMode={printing}
    />
  );
}
