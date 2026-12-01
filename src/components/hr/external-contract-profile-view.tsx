"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Download, FileText, Pencil, TriangleAlert } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Badge, StatusBadge, type StatusKey } from "@/components/ui/badge";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { FlashToast } from "@/components/ui/flash-toast";
import { ExternalContractForm } from "@/components/hr/external-contract-form";
import { ExternalContractClaimForm, ExternalContractControls } from "@/components/hr/external-contract-controls";
import { DocumentUploadForm } from "@/components/hr/document-upload-form";
import type { Dictionary } from "@/i18n";
import { buttonClasses } from "@/components/ui/button";
import { documentNumber, formatDay, formatDayTime, formatTzs, hrStatusKey, isExpiringSoon, toDateInput } from "@/lib/hr/format";
import { desktopBridge } from "@/lib/desktop/bridge";

export type ExternalContractDetail = {
  id: string;
  seq: number | null;
  reference: string;
  title: string;
  externalParty: string;
  contactName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  category: string;
  contractType: string | null;
  description: string | null;
  startDate: string;
  endDate: string | null;
  valueTzs: string | null;
  terms: string | null;
  status: string;
  archivedAt: string | null;
  archiveReason: string | null;
  updatedAt: string;
  createdByName: string | null;
};

export type ExternalContractEventRow = {
  id: string;
  action: string;
  description: string;
  createdAt: string;
  actorName: string | null;
};

export type ExternalContractDocumentRow = {
  id: string;
  seq: number | null;
  title: string | null;
  fileName: string;
  createdAt: string;
};

export type ExternalContractClearance = {
  status: "PENDING" | "CLEARED" | "REJECTED";
  amount: string;
  requestedByName: string;
  requestedAt: string;
  decidedByName: string | null;
  decisionNote: string | null;
  events: { id: string; action: string; note: string | null; createdAt: string; actorName: string }[];
};

export type ExternalContractExpenseRow = {
  id: string;
  number: string;
  date: string;
  amount: string;
  status: string;
  statusKey: StatusKey;
  paidAt: string | null;
};

const clearanceTones = {
  PENDING: "warning",
  CLEARED: "success",
  REJECTED: "danger",
} as const;

type LocalRow = Record<string, unknown>;

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}
function nullableString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}
function dateString(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString();
  return null;
}

function toDetail(row: LocalRow): ExternalContractDetail {
  return {
    id: asString(row.id),
    seq: typeof row.seq === "number" ? row.seq : null,
    reference: asString(row.reference),
    title: asString(row.title),
    externalParty: asString(row.externalParty),
    contactName: nullableString(row.contactName),
    contactPhone: nullableString(row.contactPhone),
    contactEmail: nullableString(row.contactEmail),
    category: asString(row.category) || "OTHER",
    contractType: nullableString(row.contractType),
    description: nullableString(row.description),
    startDate: dateString(row.startDate) ?? "",
    endDate: dateString(row.endDate),
    valueTzs: row.valueTzs === null || row.valueTzs === undefined ? null : String(row.valueTzs),
    terms: nullableString(row.terms),
    status: asString(row.status) || "DRAFT",
    archivedAt: dateString(row.archivedAt),
    archiveReason: nullableString(row.archiveReason),
    updatedAt: dateString(row.updatedAt) ?? "",
    createdByName: null,
  };
}

export function ExternalContractProfileView({
  t,
  locale,
  initialContract,
  initialEvents,
  initialDocuments,
  initialClearance,
  initialExpenses,
  committed,
  paid,
  remaining,
  claimable,
  canClaim,
  claimHint,
  savedMessage,
  canEdit,
  canArchive,
  canUpload,
  editing,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialContract: ExternalContractDetail;
  initialEvents: ExternalContractEventRow[];
  initialDocuments: ExternalContractDocumentRow[];
  initialClearance: ExternalContractClearance | null;
  initialExpenses: ExternalContractExpenseRow[];
  committed: number;
  paid: number;
  remaining: number;
  claimable: boolean;
  canClaim: boolean;
  claimHint: string | null;
  savedMessage: string | null;
  canEdit: boolean;
  canArchive: boolean;
  canUpload: boolean;
  editing: boolean;
}) {
  const x = t.management.externalContracts;
  const [contract, setContract] = useState(initialContract);
  const [events, setEvents] = useState(initialEvents);
  const [documents, setDocuments] = useState(initialDocuments);
  const [local, setLocal] = useState(false);
  const [toast, setToast] = useState<string | null>(savedMessage);
  const [editingOpen, setEditingOpen] = useState(editing);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const clearance = initialClearance;

  const reload = useCallback(async () => {
    const bridge = desktopBridge();
    if (!bridge) return;
    try {
      const [row, eventRows, documentRows] = await Promise.all([
        bridge.getRecord({ resource: "ExternalContract", id: initialContract.id }),
        bridge.listRecords({ resource: "ExternalContractEvent", limit: 500, where: { contractId: initialContract.id } }),
        bridge.listRecords({ resource: "HrDocument", limit: 500, where: { externalContractId: initialContract.id } }),
      ]);
      if (!row) return;
      setContract(toDetail(row));
      setEvents(
        eventRows
          .map((event) => ({
            id: asString(event.id),
            action: asString(event.action),
            description: asString(event.description),
            createdAt: dateString(event.createdAt) ?? "",
            actorName: null,
          }))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      );
      setDocuments(
        documentRows.map((document) => ({
          id: asString(document.id),
          seq: typeof document.seq === "number" ? document.seq : null,
          title: nullableString(document.title),
          fileName: asString(document.fileName) || "—",
          createdAt: dateString(document.createdAt) ?? "",
        })),
      );
      setLocal(true);
    } catch {
      // Keep the server-rendered snapshot if the local profile is closed.
    }
  }, [initialContract.id]);

  useEffect(() => {
    void reload();
    const timer = window.setInterval(() => void reload(), 10_000);
    return () => window.clearInterval(timer);
  }, [reload]);

  const expiring = isExpiringSoon(contract.endDate ? new Date(contract.endDate) : null);
  const archived = contract.status === "ARCHIVED";
  const clearanceMessage =
    clearance?.status === "PENDING"
      ? x.clearancePending
      : clearance?.status === "CLEARED"
        ? x.clearanceCleared
        : clearance?.status === "REJECTED"
          ? x.clearanceRejected
          : x.clearanceNone;

  function Detail({ label, value }: { label: string; value: React.ReactNode }) {
    return (
      <div className="min-w-0">
        <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
        <dd className="mt-0.5 whitespace-pre-wrap break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPageHeader
        eyebrow={t.management.eyebrow}
        title={contract.reference}
        printTitle={`${x.detailTitle} · ${contract.reference}`}
        printLabel={t.common.print}
        printPeriod={`${contract.startDate ? formatDay(contract.startDate, localeKey) : "—"} – ${
          contract.endDate ? formatDay(contract.endDate, localeKey) : x.noEnd
        }`}
        printFilters={[
          `${x.externalParty}: ${contract.externalParty}`,
          `${x.category}: ${x.categories[contract.category as keyof typeof x.categories] ?? contract.category}`,
          `${x.status}: ${x.statuses[contract.status as keyof typeof x.statuses] ?? contract.status}`,
        ]}
        description={`${contract.title} · ${contract.externalParty}`}
        backHref="/management/external-contracts"
        backLabel={x.back}
        actions={
          <>
            {canEdit && !archived && !editingOpen ? (
              <button type="button" onClick={() => setEditingOpen(true)} className={buttonClasses({ variant: "secondary" })}>
                <Pencil className="h-4 w-4" aria-hidden />
                {x.edit}
              </button>
            ) : null}
            <StatusBadge
              status={hrStatusKey(contract.status)}
              label={x.statuses[contract.status as keyof typeof x.statuses] ?? contract.status}
            />
          </>
        }
      />

      {toast ? <FlashToast>{toast}</FlashToast> : null}

      {contract.status === "ACTIVE" && expiring ? (
        <div className="print-hidden flex items-start gap-3 rounded-xl border border-warning/30 bg-warning/5 px-4 py-3">
          <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden />
          <p className="text-[12.5px] font-medium text-[#7a540f]">{x.expiring}</p>
        </div>
      ) : null}

      {editingOpen && !archived && canEdit ? (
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
              startDate: toDateInput(contract.startDate ? new Date(contract.startDate) : null),
              endDate: toDateInput(contract.endDate ? new Date(contract.endDate) : null),
              valueTzs: contract.valueTzs ?? "",
              terms: contract.terms ?? "",
            }}
          />
          <div className="mt-3 text-right">
            <button
              type="button"
              onClick={() => setEditingOpen(false)}
              className="text-[12.5px] font-semibold text-muted hover:text-navy"
            >
              {t.common.cancel}
            </button>
          </div>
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
            <Detail
              label={x.category}
              value={x.categories[contract.category as keyof typeof x.categories] ?? contract.category}
            />
            <Detail label={x.contractType} value={contract.contractType} />
            <Detail label={x.value} value={contract.valueTzs ? formatTzs(contract.valueTzs) : null} />
            <Detail label={x.start} value={contract.startDate ? formatDay(contract.startDate, localeKey) : null} />
            <Detail
              label={x.end}
              value={contract.endDate ? formatDay(contract.endDate, localeKey) : x.noEnd}
            />
            <Detail
              label={x.status}
              value={x.statuses[contract.status as keyof typeof x.statuses] ?? contract.status}
            />
            <Detail label={x.updatedAt} value={contract.updatedAt ? formatDayTime(contract.updatedAt, localeKey) : null} />
            {contract.archivedAt ? (
              <Detail label={x.archivedAt} value={formatDayTime(contract.archivedAt, localeKey)} />
            ) : null}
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
              <Detail label={x.createdBy} value={contract.createdByName} />
            </dl>
          </section>

          {local ? null : (
            <section className="card">
              <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
                <h2 className="section-title">{x.clearanceTitle}</h2>
                {clearance ? (
                  <Badge tone={clearanceTones[clearance.status]} dot>
                    {x.clearanceStatuses[clearance.status]}
                  </Badge>
                ) : null}
              </div>
              <div className="space-y-3 p-5 text-[12px] leading-5 text-muted">
                <p>{clearanceMessage}</p>
                {clearance ? (
                  <dl className="space-y-3">
                    <Detail label={x.clearanceAmount} value={formatTzs(clearance.amount)} />
                    <Detail label={x.clearanceRequestedBy} value={clearance.requestedByName} />
                    <Detail label={t.finance.common.date} value={formatDayTime(clearance.requestedAt, localeKey)} />
                    {clearance.decidedByName ? (
                      <Detail label={x.clearanceDecidedBy} value={clearance.decidedByName} />
                    ) : null}
                    {clearance.decisionNote ? (
                      <Detail label={t.management.fields.notes} value={clearance.decisionNote} />
                    ) : null}
                  </dl>
                ) : null}
              </div>
            </section>
          )}
        </div>
      </div>

      <section className="card">
        <div className="border-b border-line px-5 py-4 sm:px-6">
          <h2 className="section-title">{x.documentSection}</h2>
        </div>
        {documents.length === 0 ? (
          <p className="px-5 py-6 text-center text-[12.5px] text-muted">{x.noDocuments}</p>
        ) : (
          <ul className="divide-y divide-line px-5">
            {documents.map((document) => (
              <li key={document.id} className="flex items-start justify-between gap-3 py-3">
                <div className="flex min-w-0 items-start gap-2">
                  <FileText className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden />
                  <div className="min-w-0">
                    <p className="truncate print:overflow-visible print:whitespace-normal print:break-words print:text-clip text-[12.5px] font-medium text-ink">
                      {document.title ?? document.fileName}
                    </p>
                    <p className="text-[10.5px] text-muted">
                      {document.seq !== null ? documentNumber(document.seq) : "—"} · {formatDayTime(document.createdAt, localeKey)}
                    </p>
                  </div>
                </div>
                {local ? null : (
                  <a
                    href={`/api/hr/documents/${document.id}`}
                    className="print-hidden inline-flex shrink-0 items-center gap-1 text-[11.5px] font-semibold text-orange-700 hover:underline"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden />
                    {t.common.download}
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
        {!local && canUpload ? (
          <div className="print-hidden border-t border-line p-5">
            <h3 className="mb-3 text-[12px] font-semibold text-navy">{x.uploadDocument}</h3>
            <DocumentUploadForm t={t} target="externalContract" id={contract.id} />
          </div>
        ) : null}
      </section>

      {claimable && !local ? (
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
          {initialExpenses.length > 0 ? (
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
              <tbody>
                {initialExpenses.map((expense) => (
                  <Tr key={expense.id}>
                    <Td className="font-mono">{expense.number}</Td>
                    <Td className="whitespace-nowrap">{formatDay(expense.date, localeKey)}</Td>
                    <Td className="whitespace-nowrap">{formatTzs(expense.amount)}</Td>
                    <Td>
                      <StatusBadge
                        status={expense.statusKey}
                        label={t.finance.statuses[expense.status as keyof typeof t.finance.statuses] ?? expense.status}
                      />
                    </Td>
                    <Td className="whitespace-nowrap">
                      {expense.paidAt ? formatDay(expense.paidAt, localeKey) : "—"}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          ) : (
            <p className="px-5 py-6 text-center text-[12.5px] text-muted">{x.claimEmpty}</p>
          )}
          {canClaim && canEdit ? (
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
        {events.length === 0 ? (
          <p className="px-5 py-6 text-center text-[12.5px] text-muted">{x.historyEmpty}</p>
        ) : (
          <Table minWidth="min-w-[600px]">
            <thead>
              <tr>
                <Th>{t.finance.common.date}</Th>
                <Th>{t.management.fields.fullName}</Th>
                <Th>{t.common.actions}</Th>
                <Th>{x.description}</Th>
              </tr>
            </thead>
            <tbody>
              {events.map((event) => (
                <Tr key={event.id}>
                  <Td className="whitespace-nowrap text-muted">
                    {event.createdAt ? formatDayTime(event.createdAt, localeKey) : "—"}
                  </Td>
                  <Td>{event.actorName ?? "—"}</Td>
                  <Td>
                    <Badge tone="neutral">{event.action.replaceAll("_", " ")}</Badge>
                  </Td>
                  <Td>{event.description}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </section>

      {clearance?.events.length && !local ? (
        <section className="card overflow-hidden">
          <div className="border-b border-line px-5 py-4 sm:px-6">
            <h2 className="section-title">{x.clearanceHistory}</h2>
          </div>
          <Table minWidth="min-w-[600px]">
            <thead>
              <tr>
                <Th>{t.finance.common.date}</Th>
                <Th>{t.management.fields.fullName}</Th>
                <Th>{t.common.actions}</Th>
                <Th>{t.management.fields.notes}</Th>
              </tr>
            </thead>
            <tbody>
              {clearance.events.map((event) => (
                <Tr key={event.id}>
                  <Td className="whitespace-nowrap text-muted">{formatDayTime(event.createdAt, localeKey)}</Td>
                  <Td>{event.actorName}</Td>
                  <Td>{event.action}</Td>
                  <Td>{event.note ?? "—"}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </section>
      ) : null}

      {!archived && (canEdit || canArchive) ? (
        <div className="print-hidden">
          <ExternalContractControls
            t={t}
            id={contract.id}
            status={contract.status as "DRAFT" | "ACTIVE" | "COMPLETED" | "TERMINATED"}
            onSaved={(message) => {
              setToast(message);
              void reload();
            }}
          />
        </div>
      ) : null}

      {archived ? (
        <div className="print-hidden rounded-xl border border-line bg-canvas px-4 py-3 text-[12.5px] text-muted">
          {x.archivedNotice}
        </div>
      ) : null}

      <div className="print-hidden flex items-center justify-between">
        <Link href="/management/external-contracts" className="text-[12.5px] font-semibold text-orange-700 hover:underline">
          {x.back}
        </Link>
        <Badge tone="neutral">{x.detailTitle}</Badge>
      </div>
    </div>
  );
}
