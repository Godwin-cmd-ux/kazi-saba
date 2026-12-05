"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRightLeft, Plus } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import type { Dictionary } from "@/i18n";
import { formatDay } from "@/lib/hr/format";
import { chemicalStatusKey, issueNumber } from "@/lib/chemicals/format";
import { desktopBridge } from "@/lib/desktop/bridge";
import { asString, toDateString, type LocalRow } from "./local-rows";

const PAGE_SIZE = 12;

export type IssueListRow = {
  id: string;
  seq: number | null;
  issueDate: string;
  requestedFor: string;
  purpose: string | null;
  requestedByName: string | null;
  lineCount: number;
  status: string;
  createdAt: string | null;
};

function issueLabel(seq: number | null, date: string): string {
  return seq !== null ? issueNumber(seq, new Date(date)) : "—";
}

function buildLocalRows(
  issues: LocalRow[],
  lines: LocalRow[],
  requesterNames: Map<string, string>,
): IssueListRow[] {
  const counts = new Map<string, number>();
  for (const line of lines) {
    const issueId = asString(line.issueId);
    if (!issueId) continue;
    counts.set(issueId, (counts.get(issueId) ?? 0) + 1);
  }
  return issues
    .map((row) => ({
      id: asString(row.id),
      seq: typeof row.seq === "number" ? row.seq : null,
      issueDate: toDateString(row.issueDate) ?? "",
      requestedFor: asString(row.requestedFor),
      purpose: asString(row.purpose) || null,
      requestedByName: requesterNames.get(asString(row.requestedById)) ?? null,
      lineCount: counts.get(asString(row.id)) ?? 0,
      status: asString(row.status) || "PENDING",
      createdAt: toDateString(row.createdAt),
    }))
    .sort((a, b) => {
      const byDate = b.issueDate.localeCompare(a.issueDate);
      if (byDate !== 0) return byDate;
      return (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
    });
}

export function IssuesView({
  t,
  locale,
  initialRows,
  initialTotal,
  initialPage,
  initialStatus,
  canCreate,
  printMode,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialRows: IssueListRow[];
  initialTotal: number;
  initialPage: number;
  initialStatus: string;
  canCreate: boolean;
  printMode: boolean;
}) {
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [page, setPage] = useState(initialPage);
  const [rows, setRows] = useState(initialRows);
  const [local, setLocal] = useState(false);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    // An empty snapshot must not blank a register the server already rendered;
    // keep the server rows and look again until the local mirror fills.
    const keepServerRows = initialRows.length > 0 || initialTotal > 0;
    let cancelled = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const [issues, lines] = await Promise.all([
          bridge.listRecords({ resource: "ChemicalIssue", limit: 5000 }),
          bridge.listRecords({ resource: "ChemicalIssueLine", limit: 20000 }),
        ]);
        if (cancelled) return;
        if (issues.length === 0 && keepServerRows) {
          attempts += 1;
          if (attempts < 100) timer = setTimeout(() => void load(), 3000);
          return;
        }
        const namesById = new Map<string, string>();
        for (const row of issues) {
          const id = asString(row.requestedById);
          const match = initialRows.find((entry) => entry.id === asString(row.id));
          if (match?.requestedByName) namesById.set(id, match.requestedByName);
        }
        setRows(buildLocalRows(issues, lines, namesById));
        setLocal(true);
      } catch {
        // The server-rendered table remains visible if the local profile is closed.
      }
    };
    void load();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [initialRows, initialTotal]);

  const filtered = useMemo(
    () => (local && statusFilter ? rows.filter((row) => row.status === statusFilter) : rows),
    [rows, statusFilter, local],
  );
  const total = local ? filtered.length : initialTotal;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = local ? Math.min(page, totalPages) : initialPage;
  const pageRows = local
    ? printMode
      ? filtered
      : filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
    : rows;

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPageHeader
        printTitle={t.chemicals.issues.title}
        printLabel={t.common.print}
        printFilters={
          statusFilter
            ? [`${t.chemicals.issues.filterStatus}: ${t.chemicals.issues.statuses[statusFilter as keyof typeof t.chemicals.issues.statuses] ?? statusFilter}`]
            : []
        }
        eyebrow={t.chemicals.eyebrow}
        title={t.chemicals.issues.title}
        description={t.chemicals.issues.body}
        backHref="/chemicals"
        backLabel={t.chemicals.back}
        actions={
          canCreate ? (
            <Link href="/chemicals/issues/new" className={buttonClasses()}>
              <Plus className="h-4 w-4" aria-hidden />
              {t.chemicals.issues.new}
            </Link>
          ) : null
        }
      />

      <form
        method="get"
        className="card print-hidden flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5"
        onSubmit={(event) => {
          if (!local) return;
          event.preventDefault();
          setPage(1);
        }}
      >
        <Select
          name="status"
          defaultValue={statusFilter}
          className="sm:w-56"
          aria-label={t.chemicals.issues.filterStatus}
          onChange={(event) => {
            if (!local) return;
            setStatusFilter(event.currentTarget.value);
            setPage(1);
          }}
        >
          <option value="">{t.chemicals.issues.allStatuses}</option>
          {(["PENDING", "APPROVED", "REJECTED"] as const).map((status) => (
            <option key={status} value={status}>
              {t.chemicals.issues.statuses[status]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/chemicals/issues" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {t.chemicals.issues.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {pageRows.length === 0 ? (
          <EmptyState icon={ArrowRightLeft} title={t.chemicals.issues.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[860px]">
                <thead>
                  <tr>
                    <Th>{t.chemicals.issues.number}</Th>
                    <Th>{t.chemicals.issues.date}</Th>
                    <Th>{t.chemicals.issues.requestedFor}</Th>
                    <Th align="right">{t.chemicals.receipts.totalLines}</Th>
                    <Th>{t.chemicals.receipts.createdBy}</Th>
                    <Th>{t.chemicals.issues.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((issue) => (
                    <Tr key={issue.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link
                          href={`/chemicals/issues/${issue.id}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {issueLabel(issue.seq, issue.issueDate)}
                        </Link>
                      </Td>
                      <Td className="whitespace-nowrap text-muted">
                        {formatDay(issue.issueDate, localeKey)}
                      </Td>
                      <Td>
                        <Link
                          href={`/chemicals/issues/${issue.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {issue.requestedFor}
                        </Link>
                        {issue.purpose ? <p className="mt-0.5 text-[11px] text-muted">{issue.purpose}</p> : null}
                      </Td>
                      <Td align="right" className="font-semibold text-navy">
                        {issue.lineCount}
                      </Td>
                      <Td className="text-muted">{issue.requestedByName ?? "—"}</Td>
                      <Td>
                        <StatusBadge
                          status={chemicalStatusKey(issue.status)}
                          label={t.chemicals.issues.statuses[issue.status as keyof typeof t.chemicals.issues.statuses] ?? issue.status}
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line print-hidden md:hidden">
              {pageRows.map((issue) => (
                <li key={issue.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/chemicals/issues/${issue.id}`}
                        className="truncate text-[13.5px] font-semibold text-navy"
                      >
                        {issue.requestedFor}
                      </Link>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {issueLabel(issue.seq, issue.issueDate)} · {formatDay(issue.issueDate, localeKey)}
                      </p>
                    </div>
                    <StatusBadge
                      status={chemicalStatusKey(issue.status)}
                      label={t.chemicals.issues.statuses[issue.status as keyof typeof t.chemicals.issues.statuses] ?? issue.status}
                    />
                  </div>
                  <p className="mt-2 text-[11.5px] text-muted">
                    {issue.requestedByName ?? "—"} · {issue.lineCount}{" "}
                    {t.chemicals.receipts.totalLines.toLowerCase()}
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}

        {!printMode ? (
          <div className="print-hidden">
            {local ? (
              totalPages > 1 ? (
                <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-3.5">
                  <button
                    type="button"
                    className={buttonClasses({ variant: "secondary", size: "sm" })}
                    disabled={currentPage <= 1}
                    onClick={() => setPage(Math.max(1, currentPage - 1))}
                  >
                    {t.common.previous}
                  </button>
                  <span className="text-[12px] text-muted">
                    {currentPage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    className={buttonClasses({ variant: "secondary", size: "sm" })}
                    disabled={currentPage >= totalPages}
                    onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
                  >
                    {t.common.next}
                  </button>
                </div>
              ) : null
            ) : (
              <Pagination
                page={initialPage}
                totalPages={totalPages}
                basePath="/chemicals/issues"
                params={{ status: statusFilter, page: String(initialPage) }}
                previousLabel={t.common.previous}
                nextLabel={t.common.next}
              />
            )}
          </div>
        ) : null}
      </section>
    </div>
  );
}
