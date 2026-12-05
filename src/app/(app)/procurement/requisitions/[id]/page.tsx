import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RequisitionDetailView } from "@/components/procurement/requisition-detail-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canBypassMakerChecker, canDo } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.procurement.requisitions.title };
}

export default async function RequisitionDetailPage({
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
  assertPageAccess(user, ["procurement.requisitions.view"]);

  const requisition = await prisma.requisition.findUnique({
    where: { id },
    include: {
      department: { select: { name: true, nameSw: true } },
      createdBy: { select: { fullName: true } },
      decidedBy: { select: { fullName: true } },
      lines: { orderBy: { sortOrder: "asc" } },
      rfq: { select: { id: true, seq: true, issuedAt: true, status: true } },
      purchaseOrder: { select: { id: true, seq: true, orderDate: true, status: true } },
    },
  });
  if (!requisition) notFound();

  const r = t.procurement.requisitions;
  const savedMessage =
    query.saved === "created"
      ? r.created
      : query.saved === "approved"
        ? r.savedApproved
        : query.saved === "rejected"
          ? r.savedRejected
          : null;
  const isPending = requisition.status === "SUBMITTED";
  const isCreator = requisition.createdById === user.id;
  const canDecide =
    isPending && (!isCreator || canBypassMakerChecker(user)) && canDo(user, "procurement.requisitions.approve");

  return (
    <RequisitionDetailView
      t={t}
      locale={locale}
      savedMessage={savedMessage}
      canDecide={canDecide}
      isCreator={isCreator}
      canCreateRfq={canDo(user, "procurement.rfq.create")}
      initialRequisition={{
        id: requisition.id,
        seq: requisition.seq,
        requestDate: requisition.requestDate.toISOString(),
        neededBy: requisition.neededBy ? requisition.neededBy.toISOString() : null,
        purpose: requisition.purpose,
        justification: requisition.justification,
        notes: requisition.notes,
        priority: requisition.priority,
        status: requisition.status,
        estimatedTotal: requisition.estimatedTotal.toString(),
        departmentName: requisition.department
          ? locale === "sw"
            ? requisition.department.nameSw
            : requisition.department.name
          : null,
        createdByName: requisition.createdBy.fullName,
        decidedByName: requisition.decidedBy?.fullName ?? null,
        decidedAt: requisition.decidedAt ? requisition.decidedAt.toISOString() : null,
        decisionNote: requisition.decisionNote,
        lines: requisition.lines.map((line) => ({
          id: line.id,
          description: line.description,
          quantity: line.quantity.toString(),
          unit: line.unit,
          estimatedUnitPrice: line.estimatedUnitPrice.toString(),
          lineTotal: line.lineTotal.toString(),
          sortOrder: line.sortOrder,
        })),
        rfq: requisition.rfq
          ? {
              id: requisition.rfq.id,
              seq: requisition.rfq.seq,
              issuedAt: requisition.rfq.issuedAt.toISOString(),
            }
          : null,
        purchaseOrder: requisition.purchaseOrder
          ? {
              id: requisition.purchaseOrder.id,
              seq: requisition.purchaseOrder.seq,
              orderDate: requisition.purchaseOrder.orderDate.toISOString(),
            }
          : null,
      }}
    />
  );
}
