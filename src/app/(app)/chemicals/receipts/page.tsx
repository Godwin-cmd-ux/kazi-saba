import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { ReceiptsView } from "@/components/chemicals/receipts-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.chemicals.receipts.title };
}

const PAGE_SIZE = 12;
const STATUSES = ["PENDING", "POSTED", "CANCELLED"] as const;

export default async function ReceiptsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["chemical.receipts.view"]);
  const printing = params.print === "1";

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const page = Math.max(1, Number(params.page) || 1);
  const where: Prisma.ChemicalReceiptWhereInput = statusParam ? { status: statusParam } : {};

  const [receipts, total] = await Promise.all([
    prisma.chemicalReceipt.findMany({
      where,
      include: {
        createdBy: { select: { fullName: true } },
        _count: { select: { lines: true } },
      },
      orderBy: [{ receivedDate: "desc" }, { createdAt: "desc" }],
      skip: printing ? 0 : (page - 1) * PAGE_SIZE,
      take: printing ? undefined : PAGE_SIZE,
    }),
    prisma.chemicalReceipt.count({ where }),
  ]);

  return (
    <ReceiptsView
      t={t}
      locale={locale}
      initialTotal={total}
      initialPage={page}
      initialStatus={statusParam ?? ""}
      printMode={printing}
      canCreate={canDo(user, "chemical.receipts.create")}
      initialRows={receipts.map((receipt) => ({
        id: receipt.id,
        seq: receipt.seq,
        receivedDate: receipt.receivedDate.toISOString(),
        supplierName: receipt.supplierName,
        createdByName: receipt.createdBy.fullName,
        deliveryNoteRef: receipt.deliveryNoteRef,
        lineCount: receipt._count.lines,
        status: receipt.status,
        createdAt: receipt.createdAt.toISOString(),
      }))}
    />
  );
}
