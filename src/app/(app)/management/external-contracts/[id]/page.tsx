import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Download, FileText, Pencil, TriangleAlert } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { FlashToast } from "@/components/ui/flash-toast";
import { ExternalContractForm } from "@/components/hr/external-contract-form";
import { ExternalContractClaimForm, ExternalContractControls } from "@/components/hr/external-contract-controls";
import { DocumentUploadForm } from "@/components/hr/document-upload-form";
import { buttonClasses } from "@/components/ui/button";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertDepartmentAccess, assertPageAccess, canDo } from "@/lib/hr/access";
import { sourceClearance } from "@/lib/finance/clearance";
import { expenseNumber, financeStatusKey } from "@/lib/finance/format";
import {
  documentNumber,
  formatDay,
  formatDayTime,
  formatTzs,
  hrStatusKey,
  isExpiringSoon,
  toDateInput,
} from "@/lib/hr/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.externalContracts.detailTitle };
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-wrap break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

const clearanceTones = {
  PENDING: "warning",
  CLEARED: "success",
  REJECTED: "danger",
} as const;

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
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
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
  const clearanceMessage = clearance?.status === "PENDING"
    ? x.clearancePending
    : clearance?.status === "CLEARED"
      ? x.clearanceCleared
      : clearance?.status === "REJECTED"
        ? x.clearanceRejected
        : x.clearanceNone;

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPageHeader
        eyebrow={t.management.eyebrow}
        title={contract.reference}
        printTitle={`${x.detailTitle} · ${contract.reference}`}
        printLabel={t.common.print}
        printPeriod={`${formatDay(contract.startDate, localeKey)} – ${contract.endDate ? formatDay(contract.endDate, localeKey) : x.noEnd}`}
        printFilters={[
          `${x.externalParty}: ${contract.externalParty}`,
          `${x.category}: ${x.categories[contract.category]}`,
          `${x.status}: ${x.statuses[contract.status]}`,
        ]}
        description={`${contract.title} · ${contract.externalParty}`}
        backHref="/management/external-contracts"
        backLabel={x.back}
        actions={
          <>
            {canDo(user, "management.external_contracts.edit") && contract.status !== "ARCHIVED" && !editing ? (
              <Link href={`/management/external-contracts/${contract.id}?edit=1`} className={buttonClasses({ variant: "secondary" })}>
                <Pencil className="h-4 w-4" aria-hidden />{x.edit}
              </Link>
            ) : null}
            <StatusBadge status={hrStatusKey(contract.status)} label={x.statuses[contract.status]} />
          </>
        }
      />

      {savedMessage ? <FlashToast>{savedMessage}</FlashToast> : null}

      {contract.status === "ACTIVE" && isExpiringSoon(contract.endDate) ? (
        <div className="print-hidden flex items-start gap-3 rounded-xl border border-warning/30 bg-warning/5 px-4 py-3">
          <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden />
          <p className="text-[12.5px] font-medium text-[#7a540f]">{x.expiring}</p>
        </div>
      ) : null}

      {editing ? (
        <section className="print-hidden">
          <ExternalContractForm
            t={t}
            mode="edit"
            cancelHref={`/management/external-contracts/${contract.id}`}
            values={{
              id: contract.id,
              title: contract.title,
              reference: contract.reference,
              externalParty: contract.externalParty,
              contactName: contract.contactName ?? "",
              contactPhone: contract.contactPhone ?? "",
              contactEmail: contract.contactEmail ?? "",
              category: contract.category,
              contractType: contract.contractType ?? "",
              description: contract.description ?? "",
              startDate: toDateInput(contract.startDate),
              endDate: toDateInput(contract.endDate),
              valueTzs: contract.valueTzs?.toString() ?? "",
              terms: contract.terms ?? "",
            }}
          />
        </section>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <section className="card lg:col-span-2">
          <div className="border-b border-line px-5 py-4 sm:px-6">
            <h2 className="section-title">{x.commercialSection}</h2>
          </div>
          <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
            <Detail label={x.titleLabel} value={contract.title} />
            <Detail label={x.reference} value={contract.reference} />
            <Detail label={x.externalParty} value={contract.externalParty} />
            <Detail label={x.category} value={x.categories[contract.category]} />
            <Detail label={x.contractType} value={contract.contractType} />
            <Detail label={x.value} value={contract.valueTzs ? formatTzs(contract.valueTzs) : null} />
            <Detail label={x.start} value={formatDay(contract.startDate, localeKey)} />
            <Detail label={x.end} value={contract.endDate ? formatDay(contract.endDate, localeKey) : x.noEnd} />
            <Detail label={x.status} value={x.statuses[contract.status]} />
            <Detail label={x.updatedAt} value={formatDayTime(contract.updatedAt, localeKey)} />
            {contract.archivedAt ? <Detail label={x.archivedAt} value={formatDayTime(contract.archivedAt, localeKey)} /> : null}
            {contract.archiveReason ? <Detail label={x.archiveReason} value={contract.archiveReason} /> : null}
            <Detail label={x.description} value={contract.description} />
            <Detail label={x.terms} value={contract.terms} />
          </dl>
        </section>

        <div className="space-y-5">
          <section className="card">
            <div className="border-b border-line px-5 py-4">
              <h2 className="section-title">{x.contactSection}</h2>
            </div>
            <dl className="space-y-4 p-5">
              <Detail label={x.contactName} value={contract.contactName} />
              <Detail label={x.contactPhone} value={contract.contactPhone} />
              <Detail label={x.contactEmail} value={contract.contactEmail} />
              <Detail label={x.createdBy} value={contract.createdBy.fullName} />
            </dl>
          </section>

          <section className="card">
            <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
              <h2 className="section-title">{x.clearanceTitle}</h2>
              {clearance ? <Badge tone={clearanceTones[clearance.status]} dot>{x.clearanceStatuses[clearance.status]}</Badge> : null}
            </div>
            <div className="space-y-3 p-5 text-[12px] leading-5 text-muted">
              <p>{clearanceMessage}</p>
              {clearance ? (
                <dl className="space-y-3">
                  <Detail label={x.clearanceAmount} value={formatTzs(clearance.amount)} />
                  <Detail label={x.clearanceRequestedBy} value={clearance.requestedBy.fullName} />
                  <Detail label={t.finance.common.date} value={formatDayTime(clearance.requestedAt, localeKey)} />
                  {clearance.decidedBy ? <Detail label={x.clearanceDecidedBy} value={clearance.decidedBy.fullName} /> : null}
                  {clearance.decisionNote ? <Detail label={t.management.fields.notes} value={clearance.decisionNote} /> : null}
                </dl>
              ) : null}
            </div>
          </section>
        </div>
      </div>

      <section className="card">
        <div className="border-b border-line px-5 py-4 sm:px-6">
          <h2 className="section-title">{x.documentSection}</h2>
        </div>
        {contract.documents.length === 0 ? (
          <p className="px-5 py-6 text-center text-[12.5px] text-muted">{x.noDocuments}</p>
        ) : (
          <ul className="divide-y divide-line px-5">
            {contract.documents.map((document) => (
              <li key={document.id} className="flex items-start justify-between gap-3 py-3">
                <div className="flex min-w-0 items-start gap-2">
                  <FileText className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden />
                  <div className="min-w-0">
                    <p className="truncate print:overflow-visible print:whitespace-normal print:break-words print:text-clip text-[12.5px] font-medium text-ink">{document.title ?? document.fileName}</p>
                    <p className="text-[10.5px] text-muted">{documentNumber(document.seq)} · {formatDayTime(document.createdAt, localeKey)}</p>
                  </div>
                </div>
                <a href={`/api/hr/documents/${document.id}`} className="print-hidden inline-flex shrink-0 items-center gap-1 text-[11.5px] font-semibold text-orange-700 hover:underline">
                  <Download className="h-3.5 w-3.5" aria-hidden />{t.common.download}
                </a>
              </li>
            ))}
          </ul>
        )}
        {canDo(user, "management.external_contracts.documents") ? (
          <div className="print-hidden border-t border-line p-5">
            <h3 className="mb-3 text-[12px] font-semibold text-navy">{x.uploadDocument}</h3>
            <DocumentUploadForm t={t} target="externalContract" id={contract.id} />
          </div>
        ) : null}
      </section>

      {claimable ? (
        <section className="card overflow-hidden">
          <div className="border-b border-line px-5 py-4 sm:px-6">
            <h2 className="section-title">{x.claimTitle}</h2>
            <p className="mt-1 text-[12px] leading-5 text-muted">{x.claimBody}</p>
          </div>
          <dl className="grid gap-x-6 gap-y-4 border-b border-line p-5 sm:grid-cols-3 sm:p-6">
            <Detail label={x.committed} value={formatTzs(committed)} />
            <Detail label={x.paid} value={formatTzs(paid)} />
            <Detail label={x.remaining} value={formatTzs(remaining)} />
          </dl>
          {contractExpenses.length > 0 ? (
            <Table minWidth="min-w-[600px]">
              <thead>
                <tr>
                  <Th>{x.reference}</Th>
                  <Th>{t.finance.common.date}</Th>
                  <Th>{t.finance.expenses.amount}</Th>
                  <Th>{x.status}</Th>
                  <Th>{t.finance.expenses.paidOn}</Th>
                </tr>
              </thead>
              <tbody>{contractExpenses.map((expense) => (
                <Tr key={expense.id}>
                  <Td className="font-mono">{expenseNumber(expense.seq, expense.expenseDate)}</Td>
                  <Td className="whitespace-nowrap">{formatDay(expense.expenseDate, localeKey)}</Td>
                  <Td className="whitespace-nowrap">{formatTzs(expense.amount)}</Td>
                  <Td><StatusBadge status={financeStatusKey(expense.status)} label={t.finance.statuses[expense.status]} /></Td>
                  <Td className="whitespace-nowrap">{expense.paidAt ? formatDay(expense.paidAt, localeKey) : "—"}</Td>
                </Tr>
              ))}</tbody>
            </Table>
          ) : (
            <p className="px-5 py-6 text-center text-[12.5px] text-muted">{x.claimEmpty}</p>
          )}
          {canClaim && canDo(user, "management.external_contracts.edit") ? (
            <div className="print-hidden border-t border-line p-5">
              <ExternalContractClaimForm t={t} contractId={contract.id} remaining={remaining} />
            </div>
          ) : claimHint ? (
            <p className="border-t border-line px-5 py-4 text-[12.5px] text-muted">{claimHint}</p>
          ) : null}
        </section>
      ) : null}

      <section className="card overflow-hidden">
        <div className="border-b border-line px-5 py-4 sm:px-6">
          <h2 className="section-title">{x.historyTitle}</h2>
        </div>
        {contract.events.length === 0 ? (
          <p className="px-5 py-6 text-center text-[12.5px] text-muted">{x.historyEmpty}</p>
        ) : (
          <Table minWidth="min-w-[600px]">
            <thead><tr><Th>{t.finance.common.date}</Th><Th>{t.management.fields.fullName}</Th><Th>{t.common.actions}</Th><Th>{x.description}</Th></tr></thead>
            <tbody>{contract.events.map((event) => (
              <Tr key={event.id}>
                <Td className="whitespace-nowrap text-muted">{formatDayTime(event.createdAt, localeKey)}</Td>
                <Td>{event.actor.fullName}</Td>
                <Td><Badge tone="neutral">{event.action.replaceAll("_", " ")}</Badge></Td>
                <Td>{event.description}</Td>
              </Tr>
            ))}</tbody>
          </Table>
        )}
      </section>

      {clearance?.events.length ? (
        <section className="card overflow-hidden">
          <div className="border-b border-line px-5 py-4 sm:px-6">
            <h2 className="section-title">{x.clearanceHistory}</h2>
          </div>
          <Table minWidth="min-w-[600px]">
            <thead><tr><Th>{t.finance.common.date}</Th><Th>{t.management.fields.fullName}</Th><Th>{t.common.actions}</Th><Th>{t.management.fields.notes}</Th></tr></thead>
            <tbody>{clearance.events.map((event) => (
              <Tr key={event.id}>
                <Td className="whitespace-nowrap text-muted">{formatDayTime(event.createdAt, localeKey)}</Td>
                <Td>{event.actor.fullName}</Td>
                <Td>{event.action}</Td>
                <Td>{event.note ?? "—"}</Td>
              </Tr>
            ))}</tbody>
          </Table>
        </section>
      ) : null}

      {contract.status !== "ARCHIVED" && (canDo(user, "management.external_contracts.edit") || canDo(user, "management.external_contracts.archive")) ? (
        <div className="print-hidden">
          <ExternalContractControls
            t={t}
            id={contract.id}
            status={contract.status}
          />
        </div>
      ) : null}

      {contract.status === "ARCHIVED" ? (
        <div className="print-hidden rounded-xl border border-line bg-canvas px-4 py-3 text-[12.5px] text-muted">{x.archivedNotice}</div>
      ) : null}
    </div>
  );
}
