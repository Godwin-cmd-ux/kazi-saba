import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { AdjustmentsView } from "@/components/chemicals/adjustments-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.chemicals.adjustments.title };
}

const PAGE_SIZE = 12;
const STATUSES = ["PENDING", "APPROVED", "REJECTED"] as const;

export default async function AdjustmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["chemical.adjustments.view"]);
  const printing = params.print === "1";

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const page = Math.max(1, Number(params.page) || 1);
  const where: Prisma.ChemicalAdjustmentWhereInput = statusParam ? { status: statusParam } : {};

  const [adjustments, total] = await Promise.all([
    prisma.chemicalAdjustment.findMany({
      where,
      include: {
        requestedBy: { select: { fullName: true } },
        batch: { include: { chemical: { select: { code: true, name: true, baseUnit: true } } } },
      },
      orderBy: [{ adjustmentDate: "desc" }, { createdAt: "desc" }],
      skip: printing ? 0 : (page - 1) * PAGE_SIZE,
      take: printing ? undefined : PAGE_SIZE,
    }),
    prisma.chemicalAdjustment.count({ where }),
  ]);

  return (
    <AdjustmentsView
      t={t}
      locale={locale}
      initialTotal={total}
      initialPage={page}
      initialStatus={statusParam ?? ""}
      printMode={printing}
      canCreate={canDo(user, "chemical.adjustments.create")}
      initialRows={adjustments.map((adjustment) => ({
        id: adjustment.id,
        seq: adjustment.seq,
        adjustmentDate: adjustment.adjustmentDate.toISOString(),
        chemicalName: adjustment.batch.chemical.name,
        batchNumber: adjustment.batch.batchNumber,
        requestedByName: adjustment.requestedBy.fullName,
        type: adjustment.type,
        quantity: String(adjustment.quantity),
        baseUnit: adjustment.batch.chemical.baseUnit,
        status: adjustment.status,
        createdAt: adjustment.createdAt.toISOString(),
      }))}
    />
  );
}
