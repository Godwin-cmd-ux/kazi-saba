"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRightLeft, ShieldCheck } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { FormAlert } from "@/components/ui/alert";
import { FlashToast } from "@/components/ui/flash-toast";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { IssueDecision } from "@/components/chemicals/issue-decision";
import type { Dictionary } from "@/i18n";
import { formatDay, formatDayTime } from "@/lib/hr/format";
import { chemicalStatusKey, formatQty, issueNumber } from "@/lib/chemicals/format";
import { desktopBridge } from "@/lib/desktop/bridge";
import { computeStockPositions, asString, toDateString, type LocalRow } from "./local-rows";

export type IssueDetailLine = {
  id: string;
  chemicalCode: string;
  chemicalName: string;
  baseUnit: string;
  batchId: string;
  batchNumber: string;
  locationName: string;
  quantity: string;
  available: number;
  createdAt: string;
};

export type IssueDetailData = {
  id: string;
  seq: number | null;
  issueDate: string;
  requestedFor: string;
  purpose: string | null;
  notes: string | null;
  status: string;
  requestedByName: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  lines: IssueDetailLine[];
};

function issueLabel(seq: number | null, date: string): string {
  return seq !== null ? issueNumber(seq, new Date(date)) : "—";
}

function nullable(value: unknown): string | null {
  const text = asString(value);
  return text.length > 0 ? text : null;
}

/** The signed-in name, so an offline decision shows who made it. */
async function bridgeFullName(): Promise<string | null> {
  const bridge = desktopBridge();
  if (!bridge) return null;
  try {
    const status = await bridge.getStatus();
    return status.auth.fullName;
  } catch {
    return null;
  }
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

export function IssueDetailView({
  t,
  locale,
  initialIssue,
  savedMessage,
  canDecide,
  isRequester,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialIssue: IssueDetailData;
  savedMessage: string | null;
  canDecide: boolean;
  isRequester: boolean;
}) {
  const [issue, setIssue] = useState(initialIssue);
  const [toast, setToast] = useState<string | null>(savedMessage);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  const reload = useCallback(async () => {
    const bridge = desktopBridge();
    if (!bridge) return;
    try {
      const [row, lines, batches, chemicals, locations, movements, issueLines, issues, sales] =
        await Promise.all([
          bridge.getRecord({ resource: "ChemicalIssue", id: initialIssue.id }),
          bridge.listRecords({ resource: "ChemicalIssueLine", limit: 500, where: { issueId: initialIssue.id } }),
          bridge.listRecords({ resource: "ChemicalBatch", limit: 20000 }),
          bridge.listRecords({ resource: "Chemical", limit: 5000 }),
          bridge.listRecords({ resource: "Location", limit: 500 }).catch(() => []),
          bridge.listRecords({ resource: "ChemicalMovement", limit: 20000 }),
          bridge.listRecords({ resource: "ChemicalIssueLine", limit: 20000 }),
          bridge.listRecords({ resource: "ChemicalIssue", limit: 5000 }),
          bridge.listRecords({ resource: "ChemicalSale", limit: 20000 }).catch(() => []),
        ]);
      if (!row) return;
      const positions = computeStockPositions({
        movements: movements as LocalRow[],
        issueLines: issueLines as LocalRow[],
        issues: issues as LocalRow[],
        sales: sales as LocalRow[],
      });
      const batchesById = new Map(batches.map((entry) => [asString(entry.id), entry]));
      const chemicalsById = new Map(chemicals.map((entry) => [asString(entry.id), entry]));
      const locationsById = new Map(locations.map((entry) => [asString(entry.id), entry]));
      setIssue((current) => ({
        ...current,
        issueDate: toDateString(row.issueDate) ?? current.issueDate,
        requestedFor: asString(row.requestedFor),
        purpose: nullable(row.purpose),
        notes: nullable(row.notes),
        status: asString(row.status) || "PENDING",
        decidedAt: toDateString(row.decidedAt),
        decisionNote: nullable(row.decisionNote),
        lines: lines
          .map((line) => {
            const batch = batchesById.get(asString(line.batchId));
            const chemical = batch ? chemicalsById.get(asString(batch.chemicalId)) : undefined;
            const location = batch ? locationsById.get(asString(batch.locationId)) : undefined;
            return {
              id: asString(line.id),
              chemicalCode: asString(chemical?.code),
              chemicalName: asString(chemical?.name),
              baseUnit: asString(chemical?.baseUnit) || "KG",
              batchId: asString(line.batchId),
              batchNumber: asString(batch?.batchNumber),
              locationName: asString(location?.name) || "—",
              quantity: String(line.quantity ?? "0"),
              available: positions.get(asString(line.batchId))?.available ?? 0,
              createdAt: toDateString(line.createdAt) ?? "",
            };
          })
          .sort((a, b) => {
            const byCreated = a.createdAt.localeCompare(b.createdAt);
            return byCreated !== 0 ? byCreated : a.id.localeCompare(b.id);
          }),
      }));
    } catch {
      // Keep the server-rendered snapshot if the local profile is closed.
    }
  }, [initialIssue.id]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const isPending = issue.status === "PENDING";

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <ReportPageHeader
        printTitle={`${t.chemicals.issues.number}: ${issueLabel(issue.seq, issue.issueDate)}`}
        printLabel={t.common.print}
        printPeriod={formatDay(issue.issueDate, localeKey)}
        printFilters={[issue.requestedFor, t.chemicals.issues.statuses[issue.status as keyof typeof t.chemicals.issues.statuses] ?? issue.status]}
        eyebrow={t.chemicals.eyebrow}
        title={issue.requestedFor}
        description={`${issueLabel(issue.seq, issue.issueDate)} · ${formatDay(issue.issueDate, localeKey)}`}
        backHref="/chemicals/issues"
        backLabel={t.chemicals.issues.backToList}
      />

      {toast ? <FlashToast>{toast}</FlashToast> : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="section-title">{t.chemicals.issues.number}</h2>
                <p className="mt-0.5 font-mono text-[11.5px] text-muted">
                  {issueLabel(issue.seq, issue.issueDate)}
                </p>
              </div>
              <StatusBadge
                status={chemicalStatusKey(issue.status)}
                label={t.chemicals.issues.statuses[issue.status as keyof typeof t.chemicals.issues.statuses] ?? issue.status}
              />
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail label={t.chemicals.issues.date} value={formatDay(issue.issueDate, localeKey)} />
              <Detail label={t.chemicals.issues.requestedFor} value={issue.requestedFor} />
              <Detail label={t.chemicals.issues.purpose} value={issue.purpose} />
              <Detail label={t.chemicals.receipts.createdBy} value={issue.requestedByName} />
              <Detail label={t.chemicals.issues.notes} value={issue.notes} />
            </dl>
          </section>

          <section className="card overflow-hidden">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.chemicals.issues.linesTitle}</h2>
            </div>
            <Table minWidth="min-w-[760px]">
              <thead>
                <tr>
                  <Th>{t.chemicals.movements.chemical}</Th>
                  <Th>{t.chemicals.movements.batch}</Th>
                  <Th align="right">{t.chemicals.issues.requested}</Th>
                  <Th align="right">{t.chemicals.issues.available}</Th>
                </tr>
              </thead>
              <tbody>
                {issue.lines.map((line) => (
                  <Tr key={line.id}>
                    <Td>
                      <span className="font-semibold text-navy">{line.chemicalName}</span>
                      <p className="mt-0.5 font-mono text-[10.5px] text-muted">{line.chemicalCode}</p>
                    </Td>
                    <Td>
                      <Link
                        href={`/chemicals/batches/${line.batchId}`}
                        className="font-mono text-[11.5px] text-muted hover:text-orange-700 hover:underline"
                      >
                        {line.batchNumber}
                      </Link>
                      <p className="mt-0.5 text-[11px] text-muted">{line.locationName}</p>
                    </Td>
                    <Td align="right" className="font-semibold text-navy">
                      {formatQty(line.quantity, localeKey)}{" "}
                      {t.chemicals.units[line.baseUnit as keyof typeof t.chemicals.units] ?? line.baseUnit}
                    </Td>
                    <Td align="right" className="text-muted">
                      {formatQty(line.available, localeKey)}{" "}
                      {t.chemicals.units[line.baseUnit as keyof typeof t.chemicals.units] ?? line.baseUnit}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </section>
        </div>

        <aside className="space-y-5">
          <section className={`card ${isPending ? "print-hidden" : ""}`}>
            <div className="border-b border-line px-5 py-4">
              <div className="flex items-center gap-2">
                {isPending ? (
                  <ArrowRightLeft className="h-4 w-4 text-orange-600" aria-hidden />
                ) : (
                  <ShieldCheck className="h-4 w-4 text-success" aria-hidden />
                )}
                <h2 className="section-title">{t.chemicals.issues.approveTitle}</h2>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-muted">{t.chemicals.issues.approveBody}</p>
            </div>
            <div className="space-y-3 p-5">
              {isPending ? (
                isRequester ? (
                  <FormAlert tone="error">{t.chemicals.issues.selfApprove}</FormAlert>
                ) : canDecide ? (
                  <IssueDecision
                    t={t}
                    issueId={issue.id}
                    onDecided={(decision) => {
                      setToast(
                        decision === "approve"
                          ? t.chemicals.issues.approved
                          : t.chemicals.issues.rejected,
                      );
                      void (async () => {
                        const decidedByName = await bridgeFullName();
                        if (decidedByName) {
                          setIssue((current) => ({ ...current, decidedByName }));
                        }
                        await reload();
                      })();
                    }}
                  />
                ) : (
                  <p className="text-[12.5px] text-muted">{t.chemicals.validation.notAllowed}</p>
                )
              ) : (
                <dl className="grid gap-4">
                  <Detail label={t.chemicals.issues.decidedBy} value={issue.decidedByName} />
                  <Detail
                    label={t.chemicals.issues.decidedOn}
                    value={issue.decidedAt ? formatDayTime(issue.decidedAt, localeKey) : null}
                  />
                  <Detail label={t.chemicals.issues.decisionNote} value={issue.decisionNote} />
                </dl>
              )}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
