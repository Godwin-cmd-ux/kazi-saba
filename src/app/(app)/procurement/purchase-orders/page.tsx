import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { PurchaseOrdersView } from "@/components/procurement/purchase-orders-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.procurement.purchaseOrders.title };
}

const PAGE_SIZE = 12;
const STATUSES = ["SUBMITTED", "APPROVED", "REJECTED"] as const;

export default async function PurchaseOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["procurement.purchase_orders.view"]);

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const printing = params.print === "1";
  const page = printing ? 1 : Math.max(1, Number(params.page) || 1);
  const where: Prisma.PurchaseOrderWhereInput = statusParam ? { status: statusParam } : {};

  const [orders, total] = await Promise.all([
    prisma.purchaseOrder.findMany({
      where,
      include: {
        supplier: { select: { name: true } },
        _count: { select: { receipts: true, invoices: true } },
      },
      orderBy: [{ orderDate: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: printing ? undefined : PAGE_SIZE,
    }),
    prisma.purchaseOrder.count({ where }),
  ]);

  return (
    <PurchaseOrdersView
      t={t}
      locale={locale}
      initialTotal={total}
      initialPage={page}
      initialStatus={statusParam ?? ""}
      printMode={printing}
      initialRows={orders.map((order) => ({
        id: order.id,
        seq: order.seq,
        supplierName: order.supplier.name,
        orderDate: order.orderDate.toISOString(),
        total: Number(order.total.toString()),
        receiptCount: order._count.receipts,
        invoiceCount: order._count.invoices,
        status: order.status,
        createdAt: order.createdAt.toISOString(),
      }))}
    />
  );
}
