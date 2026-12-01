import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertDepartmentAccess, assertPageAccess, canDo } from "@/lib/hr/access";
import { sourceClearance } from "@/lib/finance/clearance";
import { expenseNumber, financeStatusKey } from "@/lib/finance/format";
import { ExternalContractProfileView } from "@/components/hr/external-contract-profile-view";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.externalContracts.detailTitle };
}

export default async function ExternalContractDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; edit?: string }>;
}) {
  const [{ t, locale }, user, { id }, query] = await Promise.all([
    getDictionary(),
    requireUser(),
    params,
    searchParams,
  ]);
  assertDepartmentAccess(user, "management");
  assertPageAccess(user, ["management.external_contracts.view"]);
  const x = t.management.externalContracts;

  const contract = await prisma.externalContract.findUnique({
    where: { id },
    include: {
      documents: { orderBy: { createdAt: "desc" } },
      events: {
        orderBy: { createdAt: "desc" },
        include: { actor: { select: { fullName: true } } },
      },
      createdBy: { select: { fullName: true } },
    },
  });
  if (!contract) notFound();

  const clearance = await sourceClearance(prisma, "external_contract", contract.id);
  const contractExpenses = await prisma.expense.findMany({
    where: { supportingRef: contract.reference, category: "PROFESSIONAL" },
    orderBy: [{ expenseDate: "desc" }, { createdAt: "desc" }],
    select: { id: true, seq: true, expenseDate: true, amount: true, status: true, paidAt: true },
  });
  const committed = contractExpenses.reduce(
    (sum, expense) => sum + (["SUBMITTED", "APPROVED", "PAID"].includes(expense.status) ? Number(expense.amount) : 0),
    0,
  );
  const paid = contractExpenses.reduce((sum, expense) => sum + (expense.status === "PAID" ? Number(expense.amount) : 0), 0);
  const remaining = Math.max(0, Number(contract.valueTzs ?? 0) - committed);
  const claimable = ["CONTRACTOR", "SERVICE_PROVIDER", "CONSULTANT"].includes(contract.category);
  const canClaim = claimable && contract.status === "ACTIVE" && remaining > 0 && clearance?.status === "CLEARED";
  const claimHint = contract.status !== "ACTIVE"
    ? x.claimNotActive
    : Number(contract.valueTzs ?? 0) <= 0
      ? x.claimRequiresValue
      : clearance?.status !== "CLEARED"
        ? x.clearancePending
        : remaining <= 0
          ? x.claimFullyCommitted
          : !canDo(user, "management.external_contracts.edit")
            ? t.management.errors.notAllowed
            : null;
  const editing = query.edit === "1" && contract.status !== "ARCHIVED" && canDo(user, "management.external_contracts.edit");
  const savedMessage = query.saved === "created"
    ? x.created
    : query.saved === "updated"
      ? x.updated
      : query.saved === "status"
        ? x.statusSaved
        : query.saved === "archived"
          ? x.archived
          : query.saved === "document"
            ? t.management.documents.uploaded
            : query.saved === "claim"
              ? x.claimSubmitted
              : null;

  return (
    <ExternalContractProfileView
      t={t}
      locale={locale}
      savedMessage={savedMessage}
      editing={editing}
      canEdit={canDo(user, "management.external_contracts.edit")}
      canArchive={canDo(user, "management.external_contracts.archive")}
      canUpload={canDo(user, "management.external_contracts.documents")}
      canClaim={canClaim}
      claimHint={claimHint}
      claimable={claimable}
      committed={committed}
      paid={paid}
      remaining={remaining}
      initialContract={{
        id: contract.id,
        seq: contract.seq,
        reference: contract.reference,
        title: contract.title,
        externalParty: contract.externalParty,
        contactName: contract.contactName,
        contactPhone: contract.contactPhone,
        contactEmail: contract.contactEmail,
        category: contract.category,
        contractType: contract.contractType,
        description: contract.description,
        startDate: contract.startDate.toISOString(),
        endDate: contract.endDate?.toISOString() ?? null,
        valueTzs: contract.valueTzs === null ? null : String(contract.valueTzs),
        terms: contract.terms,
        status: contract.status,
        archivedAt: contract.archivedAt?.toISOString() ?? null,
        archiveReason: contract.archiveReason,
        updatedAt: contract.updatedAt.toISOString(),
        createdByName: contract.createdBy.fullName,
      }}
      initialEvents={contract.events.map((event) => ({
        id: event.id,
        action: event.action,
        description: event.description,
        createdAt: event.createdAt.toISOString(),
        actorName: event.actor.fullName,
      }))}
      initialDocuments={contract.documents.map((document) => ({
        id: document.id,
        seq: document.seq,
        title: document.title,
        fileName: document.fileName,
        createdAt: document.createdAt.toISOString(),
      }))}
      initialClearance={
        clearance
          ? {
              status: clearance.status,
              amount: String(clearance.amount),
              requestedByName: clearance.requestedBy.fullName,
              requestedAt: clearance.requestedAt.toISOString(),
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
      initialExpenses={contractExpenses.map((expense) => ({
        id: expense.id,
        number: expenseNumber(expense.seq, expense.expenseDate),
        date: expense.expenseDate.toISOString(),
        amount: String(expense.amount),
        status: expense.status,
        statusKey: financeStatusKey(expense.status),
        paidAt: expense.paidAt?.toISOString() ?? null,
      }))}
    />
  );
}
