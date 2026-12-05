"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ClipboardList, Plus } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import type { Dictionary } from "@/i18n";
import { formatDay } from "@/lib/hr/format";
import { chemicalStatusKey, receiptNumber } from "@/lib/chemicals/format";
import { desktopBridge } from "@/lib/desktop/bridge";
import { asString, toDateString, type LocalRow } from "./local-rows";

const PAGE_SIZE = 12;

export type ReceiptListRow = {
  id: string;
  seq: number | null;
  receivedDate: string;
  supplierName: string;
  createdByName: string | null;
  deliveryNoteRef: string | null;
  lineCount: number;
  status: string;
  createdAt: string | null;
};

function receiptLabel(seq: number | null, date: string): string {
  return seq !== null ? receiptNumber(seq, new Date(date)) : "—";
}

function buildLocalRows(
  receipts: LocalRow[],
  lines: LocalRow[],
  creatorNames: Map<string, string>,
): ReceiptListRow[] {
  const counts = new Map<string, number>();
  for (const line of lines) {
    const receiptId = asString(line.receiptId);
    if (!receiptId) continue;
    counts.set(receiptId, (counts.get(receiptId) ?? 0) + 1);
  }
  return receipts
    .map((row) => {
      const createdById = asString(row.createdById);
      return {
        id: asString(row.id),
        seq: typeof row.seq === "number" ? row.seq : null,
        receivedDate: toDateString(row.receivedDate) ?? "",
        supplierName: asString(row.supplierName),
        createdByName: creatorNames.get(createdById) ?? null,
        deliveryNoteRef: asString(row.deliveryNoteRef) || null,
        lineCount: counts.get(asString(row.id)) ?? 0,
        status: asString(row.status) || "PENDING",
        createdAt: toDateString(row.createdAt),
      };
    })
    .sort((a, b) => {
      const byDate = b.receivedDate.localeCompare(a.receivedDate);
      if (byDate !== 0) return byDate;
      return (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
    });
}

export function ReceiptsView({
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
  initialRows: ReceiptListRow[];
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
        const [receipts, lines] = await Promise.all([
          bridge.listRecords({ resource: "ChemicalReceipt", limit: 5000 }),
          bridge.listRecords({ resource: "ChemicalReceiptLine", limit: 20000 }),
        ]);
        if (cancelled) return;
        if (receipts.length === 0 && lines.length === 0 && keepServerRows) {
          attempts += 1;
          if (attempts < 100) timer = setTimeout(() => void load(), 3000);
          return;
        }
        const creatorNames = new Map(
          initialRows
            .filter((row) => row.createdByName)
            .map((row) => [row.id, row.createdByName as string]),
        );
        // Preserve the creator names the server resolved for rows it knows.
        const serverNamesByCreator = new Map<string, string>();
        for (const row of receipts) {
          const name = creatorNames.get(asString(row.id));
          if (name) serverNamesByCreator.set(asString(row.createdById), name);
        }
        setRows(buildLocalRows(receipts, lines, serverNamesByCreator));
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
        printTitle={t.chemicals.receipts.title}
        printLabel={t.common.print}
        printFilters={
          statusFilter
            ? [`${t.chemicals.receipts.filterStatus}: ${t.chemicals.receipts.statuses[statusFilter as keyof typeof t.chemicals.receipts.statuses] ?? statusFilter}`]
            : []
        }
        eyebrow={t.chemicals.eyebrow}
        title={t.chemicals.receipts.title}
        description={t.chemicals.receipts.body}
        backHref="/chemicals"
        backLabel={t.chemicals.back}
        actions={
          canCreate ? (
            <Link href="/chemicals/receipts/new" className={buttonClasses()}>
              <Plus className="h-4 w-4" aria-hidden />
              {t.chemicals.receipts.new}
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
          aria-label={t.chemicals.receipts.filterStatus}
          onChange={(event) => {
            if (!local) return;
            setStatusFilter(event.currentTarget.value);
            setPage(1);
          }}
        >
          <option value="">{t.chemicals.receipts.allStatuses}</option>
          {(["PENDING", "POSTED", "CANCELLED"] as const).map((status) => (
            <option key={status} value={status}>
              {t.chemicals.receipts.statuses[status]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/chemicals/receipts" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {t.chemicals.receipts.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {pageRows.length === 0 ? (
          <EmptyState icon={ClipboardList} title={t.chemicals.receipts.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[900px]">
                <thead>
                  <tr>
                    <Th>{t.chemicals.receipts.number}</Th>
                    <Th>{t.chemicals.receipts.date}</Th>
                    <Th>{t.chemicals.receipts.supplier}</Th>
                    <Th>{t.chemicals.receipts.deliveryNote}</Th>
                    <Th align="right">{t.chemicals.receipts.totalLines}</Th>
                    <Th>{t.chemicals.receipts.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((receipt) => (
                    <Tr key={receipt.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link
                          href={`/chemicals/receipts/${receipt.id}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {receiptLabel(receipt.seq, receipt.receivedDate)}
                        </Link>
                      </Td>
                      <Td className="whitespace-nowrap text-muted">
                        {formatDay(receipt.receivedDate, localeKey)}
                      </Td>
                      <Td>
                        <Link
                          href={`/chemicals/receipts/${receipt.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {receipt.supplierName}
                        </Link>
                        <p className="mt-0.5 text-[11px] text-muted">{receipt.createdByName ?? "—"}</p>
                      </Td>
                      <Td className="text-muted">{receipt.deliveryNoteRef ?? "—"}</Td>
                      <Td align="right" className="font-semibold text-navy">
                        {receipt.lineCount}
                      </Td>
                      <Td>
                        <StatusBadge
                          status={chemicalStatusKey(receipt.status)}
                          label={t.chemicals.receipts.statuses[receipt.status as keyof typeof t.chemicals.receipts.statuses] ?? receipt.status}
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line print-hidden md:hidden">
              {pageRows.map((receipt) => (
                <li key={receipt.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/chemicals/receipts/${receipt.id}`}
                        className="truncate text-[13.5px] font-semibold text-navy"
                      >
                        {receipt.supplierName}
                      </Link>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {receiptLabel(receipt.seq, receipt.receivedDate)} ·{" "}
                        {formatDay(receipt.receivedDate, localeKey)}
                      </p>
                    </div>
                    <StatusBadge
                      status={chemicalStatusKey(receipt.status)}
                      label={t.chemicals.receipts.statuses[receipt.status as keyof typeof t.chemicals.receipts.statuses] ?? receipt.status}
                    />
                  </div>
                  <p className="mt-2 text-[11.5px] text-muted">
                    {receipt.lineCount} {t.chemicals.receipts.totalLines.toLowerCase()}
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
                basePath="/chemicals/receipts"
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
