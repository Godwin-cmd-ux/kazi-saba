import type { Metadata } from "next";
import { GoodsReceiptDetailView } from "@/components/procurement/goods-receipt-detail-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canBypassMakerChecker, canDo } from "@/lib/hr/access";
import { purchaseOrderNumber } from "@/lib/procurement/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.procurement.receipts.title };
}

export default async function GoodsReceiptDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const [{ t, locale }, user, { id }, query] = await Promise.all([
    getDictionary(),
    requireUser(),
    params,
    searchParams,
  ]);
  assertPageAccess(user, ["procurement.receipts.view"]);

  const receipt = await prisma.goodsReceipt.findUnique({
    where: { id },
    include: {
      po: { select: { id: true, seq: true, orderDate: true, supplier: { select: { name: true } } } },
      createdBy: { select: { fullName: true } },
      inspectedBy: { select: { fullName: true } },
      lines: {
        include: { poLine: { select: { description: true, quantity: true } } },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  const r = t.procurement.receipts;
  const savedMessage =
    query.saved === "created" ? r.created : query.saved === "posted" ? r.posted : null;
  const isCreator = receipt ? receipt.createdById === user.id : false;
  const canPost =
    Boolean(receipt) &&
    receipt?.status === "PENDING" &&
    (!isCreator || canBypassMakerChecker(user)) &&
    canDo(user, "procurement.receipts.post");

  return (
    <GoodsReceiptDetailView
      t={t}
      locale={locale}
      savedMessage={savedMessage}
      isCreator={isCreator}
      canPost={canPost}
      initialReceipt={
        receipt
          ? {
              id: receipt.id,
              seq: receipt.seq,
              poId: receipt.po.id,
              poLabel: purchaseOrderNumber(receipt.po.seq, receipt.po.orderDate),
              supplierName: receipt.po.supplier.name,
              receivedAt: receipt.receivedAt.toISOString(),
              deliveryNoteRef: receipt.deliveryNoteRef,
              notes: receipt.notes,
              status: receipt.status,
              createdByName: receipt.createdBy.fullName,
              inspectedByName: receipt.inspectedBy?.fullName ?? null,
              inspectedAt: receipt.inspectedAt ? receipt.inspectedAt.toISOString() : null,
              inspectionNote: receipt.inspectionNote,
              lines: receipt.lines.map((line) => ({
                id: line.id,
                description: line.poLine.description,
                ordered: line.poLine.quantity.toString(),
                quantity: line.quantity.toString(),
                createdAt: line.createdAt.toISOString(),
              })),
            }
          : null
      }
    />
  );
}
