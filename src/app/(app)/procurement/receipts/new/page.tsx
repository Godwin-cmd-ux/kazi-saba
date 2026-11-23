import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { FormAlert } from "@/components/ui/alert";
import { GoodsReceiptForm } from "@/components/procurement/goods-receipt-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { roundMoney, toAmount } from "@/lib/finance/format";
import { purchaseOrderNumber } from "@/lib/procurement/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.procurement.receipts.createTitle };
}

export default async function NewGoodsReceiptPage({
  searchParams,
}: {
  searchParams: Promise<{ po?: string }>;
}) {
  const [{ t }, user, query] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["procurement.receipts.create"]);

  const orders = await prisma.purchaseOrder.findMany({
    where: { status: "APPROVED" },
    include: {
      supplier: { select: { name: true } },
      lines: { orderBy: { sortOrder: "asc" } },
      receipts: {
        where: { status: "POSTED" },
        select: { lines: { select: { poLineId: true, quantity: true } } },
      },
    },
    orderBy: [{ orderDate: "asc" }],
  });

  const purchaseOrders = orders
    .map((order) => {
      const receivedByLine = new Map<string, number>();
      for (const receipt of order.receipts) {
        for (const line of receipt.lines) {
          receivedByLine.set(line.poLineId, (receivedByLine.get(line.poLineId) ?? 0) + toAmount(line.quantity));
        }
      }
      const lines = order.lines
        .map((line) => {
          const ordered = toAmount(line.quantity);
          const received = receivedByLine.get(line.id) ?? 0;
          return {
            id: line.id,
            description: line.description,
            ordered,
            remaining: roundMoney(ordered - received),
          };
        })
        .filter((line) => line.remaining > 0);
      return {
        id: order.id,
        label: `${purchaseOrderNumber(order.seq, order.orderDate)} · ${order.supplier.name}`,
        lines,
      };
    })
    .filter((order) => order.lines.length > 0);

  const ordered = [...purchaseOrders].sort((a, b) => {
    if (a.id === query.po) return -1;
    if (b.id === query.po) return 1;
    return 0;
  });

  return (
    <div className="mx-auto max-w-[1000px] space-y-5">
      <PageHeader
        eyebrow={t.procurement.eyebrow}
        title={t.procurement.receipts.createTitle}
        description={t.procurement.receipts.createBody}
        backHref="/procurement/receipts"
        backLabel={t.procurement.receipts.backToList}
      />
      {ordered.length === 0 ? (
        <FormAlert tone="error">{t.procurement.receipts.noPoAvailable}</FormAlert>
      ) : (
        <GoodsReceiptForm t={t} purchaseOrders={ordered} />
      )}
    </div>
  );
}
