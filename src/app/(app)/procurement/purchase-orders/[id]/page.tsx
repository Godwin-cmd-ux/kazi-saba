import type { Metadata } from "next";
import { PurchaseOrderDetailView } from "@/components/procurement/purchase-order-detail-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { sourceClearance } from "@/lib/finance/clearance";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.procurement.purchaseOrders.title };
}

export default async function PurchaseOrderDetailPage({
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
  assertPageAccess(user, ["procurement.purchase_orders.view"]);

  const po = await prisma.purchaseOrder.findUnique({
    where: { id },
    include: {
      supplier: { select: { name: true } },
      requisition: { select: { id: true, purpose: true } },
      createdBy: { select: { fullName: true } },
      approvedBy: { select: { fullName: true } },
      lines: { orderBy: { sortOrder: "asc" } },
      receipts: { orderBy: { receivedAt: "desc" } },
      invoices: { orderBy: { invoiceDate: "desc" } },
    },
  });

  const p = t.procurement.purchaseOrders;
  const savedMessage =
    query.saved === "created"
      ? p.savedCreated
      : query.saved === "approved"
        ? p.savedApproved
        : query.saved === "rejected"
          ? p.savedRejected
          : null;
  const clearance = po ? await sourceClearance(prisma, "purchase_order", po.id) : null;

  return (
    <PurchaseOrderDetailView
      t={t}
      locale={locale}
      savedMessage={savedMessage}
      canOpenClearance={canDo(user, "finance.clearance.view")}
      canCreateReceipt={canDo(user, "procurement.receipts.create")}
      canCreateInvoice={canDo(user, "procurement.invoices.create")}
      initialClearance={
        clearance
          ? {
              id: clearance.id,
              seq: clearance.seq,
              status: clearance.status,
              requestedAt: clearance.requestedAt.toISOString(),
              requestedByName: clearance.requestedBy.fullName,
              decidedAt: clearance.decidedAt ? clearance.decidedAt.toISOString() : null,
              decidedByName: clearance.decidedBy?.fullName ?? null,
              decisionNote: clearance.decisionNote,
              events: clearance.events.map((event) => ({
                id: event.id,
                action: event.action,
                note: event.note,
                createdAt: event.createdAt.toISOString(),
                actorName: event.actor.fullName,
              })),
            }
          : null
      }
      initialOrder={
        po
          ? {
              id: po.id,
              seq: po.seq,
              supplierName: po.supplier.name,
              requisitionId: po.requisition.id,
              requisitionPurpose: po.requisition.purpose,
              createdByName: po.createdBy.fullName,
              approvedByName: po.approvedBy?.fullName ?? null,
              orderDate: po.orderDate.toISOString(),
              expectedDate: po.expectedDate ? po.expectedDate.toISOString() : null,
              status: po.status,
              notes: po.notes,
              approvedAt: po.approvedAt ? po.approvedAt.toISOString() : null,
              rejectionNote: po.rejectionNote,
              total: po.total.toString(),
              lines: po.lines.map((line) => ({
                id: line.id,
                description: line.description,
                quantity: line.quantity.toString(),
                unitPrice: line.unitPrice.toString(),
                lineTotal: line.lineTotal.toString(),
                sortOrder: line.sortOrder,
              })),
              receipts: po.receipts.map((receipt) => ({
                id: receipt.id,
                seq: receipt.seq,
                receivedAt: receipt.receivedAt.toISOString(),
                status: receipt.status,
              })),
              invoices: po.invoices.map((invoice) => ({
                id: invoice.id,
                seq: invoice.seq,
                invoiceNumber: invoice.invoiceNumber,
                invoiceDate: invoice.invoiceDate.toISOString(),
                amount: invoice.amount.toString(),
                status: invoice.status,
              })),
            }
          : null
      }
    />
  );
}
