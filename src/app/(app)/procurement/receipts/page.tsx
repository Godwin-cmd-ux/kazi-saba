import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { ReceiptsView } from "@/components/procurement/receipts-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { purchaseOrderNumber } from "@/lib/procurement/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.procurement.receipts.title };
}

const PAGE_SIZE = 12;
const STATUSES = ["PENDING", "POSTED"] as const;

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
  assertPageAccess(user, ["procurement.receipts.view"]);

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const page = Math.max(1, Number(params.page) || 1);
  const print = params.print === "1";
  const where: Prisma.GoodsReceiptWhereInput = statusParam ? { status: statusParam } : {};

  const [receipts, total] = await Promise.all([
    prisma.goodsReceipt.findMany({
      where,
      include: {
        po: { select: { seq: true, orderDate: true, supplier: { select: { name: true } } } },
        _count: { select: { lines: true } },
      },
      orderBy: [{ receivedAt: "desc" }, { createdAt: "desc" }],
      skip: print ? 0 : (page - 1) * PAGE_SIZE,
      take: print ? undefined : PAGE_SIZE,
    }),
    prisma.goodsReceipt.count({ where }),
  ]);

  return (
    <ReceiptsView
      t={t}
      locale={locale}
      initialTotal={total}
      initialPage={page}
      initialStatus={statusParam ?? ""}
      canCreate={canDo(user, "procurement.receipts.create")}
      printMode={print}
      initialRows={receipts.map((receipt) => ({
        id: receipt.id,
        seq: receipt.seq,
        supplierName: receipt.po.supplier.name,
        poLabel: purchaseOrderNumber(receipt.po.seq, receipt.po.orderDate),
        receivedAt: receipt.receivedAt.toISOString(),
        deliveryNoteRef: receipt.deliveryNoteRef,
        lineCount: receipt._count.lines,
        status: receipt.status,
        createdAt: receipt.createdAt.toISOString(),
      }))}
    />
  );
}
