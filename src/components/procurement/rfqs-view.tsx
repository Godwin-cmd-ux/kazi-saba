"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { FileText } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { buttonClasses } from "@/components/ui/button";
import type { Dictionary } from "@/i18n";
import { formatDay } from "@/lib/hr/format";
import { procurementStatusKey, rfqNumber } from "@/lib/procurement/format";
import { desktopBridge } from "@/lib/desktop/bridge";

const PAGE_SIZE = 12;

export type RfqListRow = {
  id: string;
  seq: number | null;
  issuedAt: string;
  deadline: string | null;
  requisitionPurpose: string;
  quotationCount: number;
  status: string;
  createdAt: string | null;
};

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function toDateString(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString();
  return null;
}

/** Rebuilds the RFQ register from the local snapshot rows. */
export function buildLocalRfqRows(
  rfqs: Record<string, unknown>[],
  requisitions: Record<string, unknown>[],
  quotations: Record<string, unknown>[],
): RfqListRow[] {
  const purposes = new Map(
    requisitions.map((row) => [asString(row.id), asString(row.purpose)]),
  );
  const counts = new Map<string, number>();
  for (const quotation of quotations) {
    const rfqId = asString(quotation.rfqId);
    if (!rfqId) continue;
    counts.set(rfqId, (counts.get(rfqId) ?? 0) + 1);
  }
  return rfqs
    .map((row) => {
      const id = asString(row.id);
      return {
        id,
        seq: typeof row.seq === "number" ? row.seq : null,
        issuedAt: toDateString(row.issuedAt) ?? "",
        deadline: toDateString(row.deadline),
        requisitionPurpose: purposes.get(asString(row.requisitionId)) ?? "—",
        quotationCount: counts.get(id) ?? 0,
        status: asString(row.status) || "OPEN",
        createdAt: toDateString(row.createdAt),
      };
    })
    .sort((a, b) => {
      const byDate = b.issuedAt.localeCompare(a.issuedAt);
      if (byDate !== 0) return byDate;
      return (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
    });
}

export function filterRfqRows(rows: RfqListRow[], status: string): RfqListRow[] {
  return status ? rows.filter((row) => row.status === status) : rows;
}

export function RfqsView({
  t,
  locale,
  initialRows,
  initialTotal,
  initialPage,
  initialStatus,
  printMode,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialRows: RfqListRow[];
  initialTotal: number;
  initialPage: number;
  initialStatus: string;
  printMode: boolean;
}) {
  const r = t.procurement.rfqs;
  const [rows, setRows] = useState(initialRows);
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [page, setPage] = useState(initialPage);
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
        const [rfqs, requisitions, quotations] = await Promise.all([
          bridge.listRecords({ resource: "Rfq", limit: 5000 }),
          bridge.listRecords({ resource: "Requisition", limit: 5000 }),
          bridge.listRecords({ resource: "Quotation", limit: 20000 }),
        ]);
        if (cancelled) return;
        if (rfqs.length === 0 && keepServerRows) {
          attempts += 1;
          if (attempts < 100) timer = setTimeout(() => void load(), 3000);
          return;
        }
        setRows(buildLocalRfqRows(rfqs, requisitions, quotations));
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
    () => (local ? filterRfqRows(rows, statusFilter) : rows),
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

  const filterLabels = statusFilter
    ? [`${r.filterStatus}: ${r.statuses[statusFilter as keyof typeof r.statuses] ?? statusFilter}`]
    : [];

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <ReportPrintHeader title={r.title} filters={filterLabels} />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.procurement.eyebrow}
          title={r.title}
          description={r.body}
          backHref="/procurement"
          backLabel={t.procurement.back}
          actions={<PrintReportButton label={t.common.print} />}
        />
      </div>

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
          aria-label={r.filterStatus}
          onChange={(event) => {
            if (!local) return;
            setStatusFilter(event.currentTarget.value);
            setPage(1);
          }}
        >
          <option value="">{r.allStatuses}</option>
          {(["OPEN", "AWARDED", "CANCELLED"] as const).map((status) => (
            <option key={status} value={status}>
              {r.statuses[status]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/procurement/rfqs" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {r.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {pageRows.length === 0 ? (
          <EmptyState icon={FileText} title={r.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[880px]">
                <thead>
                  <tr>
                    <Th>{r.number}</Th>
                    <Th>{r.requisition}</Th>
                    <Th>{r.issuedAt}</Th>
                    <Th>{r.deadline}</Th>
                    <Th align="right">{r.quotations}</Th>
                    <Th>{r.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((rfq) => (
                    <Tr key={rfq.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link href={`/procurement/rfqs/${rfq.id}`} className="hover:text-orange-700 hover:underline">
                          {rfq.seq !== null ? rfqNumber(rfq.seq, new Date(rfq.issuedAt)) : "—"}
                        </Link>
                      </Td>
                      <Td>
                        <Link
                          href={`/procurement/rfqs/${rfq.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {rfq.requisitionPurpose}
                        </Link>
                      </Td>
                      <Td className="whitespace-nowrap text-muted">{formatDay(rfq.issuedAt, localeKey)}</Td>
                      <Td className="whitespace-nowrap text-muted">
                        {rfq.deadline ? formatDay(rfq.deadline, localeKey) : "—"}
                      </Td>
                      <Td align="right" className="font-semibold text-navy">
                        {rfq.quotationCount}
                      </Td>
                      <Td>
                        <StatusBadge
                          status={procurementStatusKey(rfq.status)}
                          label={r.statuses[rfq.status as keyof typeof r.statuses] ?? rfq.status}
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {pageRows.map((rfq) => (
                <li key={rfq.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/procurement/rfqs/${rfq.id}`}
                        className="truncate text-[13.5px] font-semibold text-navy"
                      >
                        {rfq.requisitionPurpose}
                      </Link>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {rfq.seq !== null ? rfqNumber(rfq.seq, new Date(rfq.issuedAt)) : "—"} ·{" "}
                        {formatDay(rfq.issuedAt, localeKey)}
                      </p>
                    </div>
                    <StatusBadge
                      status={procurementStatusKey(rfq.status)}
                      label={r.statuses[rfq.status as keyof typeof r.statuses] ?? rfq.status}
                    />
                  </div>
                  <p className="mt-2 text-[11.5px] text-muted">
                    {rfq.quotationCount} × {r.quotations.toLowerCase()}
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
                basePath="/procurement/rfqs"
                params={{ status: initialStatus, page: String(initialPage) }}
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
