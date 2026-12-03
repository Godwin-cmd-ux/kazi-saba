import type { Metadata } from "next";
import { RfqDetailView } from "@/components/procurement/rfq-detail-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.procurement.rfqs.title };
}

export default async function RfqDetailPage({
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
  assertPageAccess(user, ["procurement.rfq.view"]);

  const rfq = await prisma.rfq.findUnique({
    where: { id },
    include: {
      requisition: { include: { lines: { orderBy: { sortOrder: "asc" } } } },
      createdBy: { select: { fullName: true } },
      quotations: {
        include: { supplier: { select: { name: true } }, lines: { orderBy: { sortOrder: "asc" } } },
        orderBy: { receivedAt: "asc" },
      },
      purchaseOrder: { select: { id: true, seq: true, orderDate: true, status: true } },
    },
  });

  const isOpen = rfq?.status === "OPEN";
  const canQuote = Boolean(isOpen) && canDo(user, "procurement.quotations.submit");
  const canAward =
    Boolean(isOpen) &&
    canDo(user, "procurement.quotations.evaluate") &&
    canDo(user, "procurement.purchase_orders.create");
  const quotedSupplierIds = rfq?.quotations.map((quotation) => quotation.supplierId) ?? [];
  const suppliers = canQuote
    ? await prisma.supplier.findMany({
        where: { isActive: true, id: { notIn: quotedSupplierIds } },
        orderBy: { name: "asc" },
        select: { id: true, name: true },
      })
    : [];

  const r = t.procurement.rfqs;
  const savedMessage =
    query.saved === "created"
      ? t.procurement.requisitions.savedRfq
      : query.saved === "quotation"
        ? r.quotationSaved
        : null;

  return (
    <RfqDetailView
      t={t}
      locale={locale}
      savedMessage={savedMessage}
      canQuote={canQuote}
      canAward={canAward}
      initialSuppliers={suppliers.map((supplier) => ({ id: supplier.id, label: supplier.name }))}
      initialRfq={
        rfq
          ? {
              id: rfq.id,
              seq: rfq.seq,
              issuedAt: rfq.issuedAt.toISOString(),
              deadline: rfq.deadline ? rfq.deadline.toISOString() : null,
              status: rfq.status,
              notes: rfq.notes,
              createdByName: rfq.createdBy.fullName,
              requisition: {
                id: rfq.requisition.id,
                purpose: rfq.requisition.purpose,
                lines: rfq.requisition.lines.map((line) => ({
                  id: line.id,
                  description: line.description,
                  quantity: line.quantity.toString(),
                  unit: line.unit,
                  estimatedUnitPrice: line.estimatedUnitPrice.toString(),
                })),
              },
              quotations: rfq.quotations.map((quotation) => ({
                id: quotation.id,
                supplierName: quotation.supplier.name,
                receivedAt: quotation.receivedAt.toISOString(),
                total: quotation.total.toString(),
                status: quotation.status,
                notes: quotation.notes,
                lines: quotation.lines.map((line) => ({
                  id: line.id,
                  description: line.description,
                  quantity: line.quantity.toString(),
                  unitPrice: line.unitPrice.toString(),
                  lineTotal: line.lineTotal.toString(),
                })),
              })),
              purchaseOrder: rfq.purchaseOrder
                ? {
                    id: rfq.purchaseOrder.id,
                    seq: rfq.purchaseOrder.seq,
                    orderDate: rfq.purchaseOrder.orderDate.toISOString(),
                    status: rfq.purchaseOrder.status,
                  }
                : null,
            }
          : null
      }
    />
  );
}
