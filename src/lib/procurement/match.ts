import type { Prisma } from "@prisma/client";
import { roundMoney, toAmount } from "@/lib/finance/format";

export type ProcurementDb = Prisma.TransactionClient;

export async function poOutstanding(db: ProcurementDb, poId: string) {
  const po = await db.purchaseOrder.findUnique({
    where: { id: poId },
    select: {
      lines: {
        select: { id: true, description: true, quantity: true, unitPrice: true, sortOrder: true },
        orderBy: { sortOrder: "asc" },
      },
    },
  });
  if (!po) return null;

  const posted = await db.goodsReceiptLine.groupBy({
    by: ["poLineId"],
    where: { poLineId: { in: po.lines.map((line) => line.id) }, receipt: { status: "POSTED" } },
    _sum: { quantity: true },
  });
  const receivedByLine = new Map(posted.map((row) => [row.poLineId, toAmount(row._sum.quantity ?? 0)]));

  return po.lines.map((line) => {
    const ordered = toAmount(line.quantity);
    const received = receivedByLine.get(line.id) ?? 0;
    return {
      id: line.id,
      description: line.description,
      unitPrice: toAmount(line.unitPrice),
      ordered,
      received,
      remaining: roundMoney(ordered - received),
    };
  });
}

export async function poMatchSnapshot(db: ProcurementDb, poId: string) {
  const po = await db.purchaseOrder.findUnique({
    where: { id: poId },
    select: {
      status: true,
      total: true,
      invoices: { select: { amount: true, status: true } },
    },
  });
  if (!po) return null;

  const receiptLines = await db.goodsReceiptLine.findMany({
    where: { receipt: { poId, status: "POSTED" } },
    select: { quantity: true, poLine: { select: { unitPrice: true } } },
  });
  const receivedValue = roundMoney(
    receiptLines.reduce(
      (sum, line) => sum + toAmount(line.quantity) * toAmount(line.poLine.unitPrice),
      0,
    ),
  );
  const invoicedSoFar = roundMoney(
    po.invoices
      .filter((invoice) => invoice.status !== "REJECTED")
      .reduce((sum, invoice) => sum + toAmount(invoice.amount), 0),
  );

  return {
    status: po.status,
    poTotal: toAmount(po.total),
    receivedValue,
    invoicedSoFar,
    available: roundMoney(receivedValue - invoicedSoFar),
    hasPostedReceipt: receiptLines.length > 0,
  };
}
