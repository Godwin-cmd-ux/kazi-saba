import type { Metadata } from "next";
import { SupplierInvoiceDetailView } from "@/components/procurement/supplier-invoice-detail-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { poMatchSnapshot } from "@/lib/procurement/match";
import { purchaseOrderNumber } from "@/lib/procurement/format";
import { sourceClearance } from "@/lib/finance/clearance";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.procurement.invoices.title };
}

export default async function SupplierInvoiceDetailPage({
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
  assertPageAccess(user, ["procurement.invoices.view"]);

  const invoice = await prisma.supplierInvoice.findUnique({
    where: { id },
    include: {
      po: { select: { id: true, seq: true, orderDate: true } },
      supplier: { select: { name: true } },
      submittedBy: { select: { fullName: true } },
      approvedBy: { select: { fullName: true } },
      paidBy: { select: { fullName: true } },
    },
  });

  const snapshot = invoice ? await poMatchSnapshot(prisma, invoice.poId) : null;
  const clearance = invoice ? await sourceClearance(prisma, "supplier_invoice", invoice.id) : null;
  const n = t.procurement.invoices;
  const savedMessage =
    query.saved === "created"
      ? n.created
      : query.saved === "approved"
        ? n.savedApproved
        : query.saved === "rejected"
          ? n.savedRejected
          : query.saved === "paid"
            ? n.savedPaid
            : null;

  return (
    <SupplierInvoiceDetailView
      t={t}
      locale={locale}
      savedMessage={savedMessage}
      canPay={canDo(user, "procurement.invoices.pay")}
      canOpenClearance={canDo(user, "finance.clearance.view")}
      initialMatch={
        snapshot
          ? {
              poTotal: snapshot.poTotal,
              receivedValue: snapshot.receivedValue,
              invoicedSoFar: snapshot.invoicedSoFar,
              available: snapshot.available,
              hasPostedReceipt: snapshot.hasPostedReceipt,
            }
          : null
      }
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
      initialInvoice={
        invoice
          ? {
              id: invoice.id,
              seq: invoice.seq,
              poId: invoice.po.id,
              poLabel: purchaseOrderNumber(invoice.po.seq, invoice.po.orderDate),
              supplierName: invoice.supplier.name,
              invoiceNumber: invoice.invoiceNumber,
              invoiceDate: invoice.invoiceDate.toISOString(),
              amount: invoice.amount.toString(),
              notes: invoice.notes,
              status: invoice.status,
              submittedByName: invoice.submittedBy.fullName,
              approvedByName: invoice.approvedBy?.fullName ?? null,
              approvedAt: invoice.approvedAt ? invoice.approvedAt.toISOString() : null,
              rejectionNote: invoice.rejectionNote,
              paymentMethod: invoice.paymentMethod,
              paymentReference: invoice.paymentReference,
              paidByName: invoice.paidBy?.fullName ?? null,
              paidAt: invoice.paidAt ? invoice.paidAt.toISOString() : null,
            }
          : null
      }
    />
  );
}
