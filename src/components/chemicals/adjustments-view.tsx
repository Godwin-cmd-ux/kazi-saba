"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Layers, Plus } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import type { Dictionary } from "@/i18n";
import { formatDay } from "@/lib/hr/format";
import { adjustmentNumber, chemicalStatusKey, formatQty } from "@/lib/chemicals/format";
import { desktopBridge } from "@/lib/desktop/bridge";
import { asString, toDateString, type LocalRow } from "./local-rows";

const PAGE_SIZE = 12;

export type AdjustmentListRow = {
  id: string;
  seq: number | null;
  adjustmentDate: string;
  chemicalName: string;
  batchNumber: string;
  requestedByName: string | null;
  type: string;
  quantity: string;
  baseUnit: string;
  status: string;
  createdAt: string | null;
};

function adjustmentLabel(seq: number | null, date: string): string {
  return seq !== null ? adjustmentNumber(seq, new Date(date)) : "—";
}

function buildLocalRows(
  adjustments: LocalRow[],
  batches: LocalRow[],
  chemicals: LocalRow[],
  requesterNames: Map<string, string>,
): AdjustmentListRow[] {
  const batchesById = new Map(batches.map((row) => [asString(row.id), row]));
  const chemicalsById = new Map(chemicals.map((row) => [asString(row.id), row]));
  return adjustments
    .map((row) => {
      const batch = batchesById.get(asString(row.batchId));
      const chemical = batch ? chemicalsById.get(asString(batch.chemicalId)) : undefined;
      return {
        id: asString(row.id),
        seq: typeof row.seq === "number" ? row.seq : null,
        adjustmentDate: toDateString(row.adjustmentDate) ?? "",
        chemicalName: asString(chemical?.name) || "—",
        batchNumber: asString(batch?.batchNumber),
        requestedByName: requesterNames.get(asString(row.requestedById)) ?? null,
        type: asString(row.type) || "POSITIVE",
        quantity: String(row.quantity ?? "0"),
        baseUnit: asString(chemical?.baseUnit) || "KG",
        status: asString(row.status) || "PENDING",
        createdAt: toDateString(row.createdAt),
      };
    })
    .sort((a, b) => {
      const byDate = b.adjustmentDate.localeCompare(a.adjustmentDate);
      if (byDate !== 0) return byDate;
      return (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
    });
}

export function AdjustmentsView({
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
  initialRows: AdjustmentListRow[];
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
        const [adjustments, batches, chemicals] = await Promise.all([
          bridge.listRecords({ resource: "ChemicalAdjustment", limit: 5000 }),
          bridge.listRecords({ resource: "ChemicalBatch", limit: 20000 }),
          bridge.listRecords({ resource: "Chemical", limit: 5000 }),
        ]);
        if (cancelled) return;
        if (adjustments.length === 0 && keepServerRows) {
          attempts += 1;
          if (attempts < 100) timer = setTimeout(() => void load(), 3000);
          return;
        }
        const namesById = new Map<string, string>();
        for (const row of adjustments) {
          const id = asString(row.requestedById);
          const match = initialRows.find((entry) => entry.id === asString(row.id));
          if (match?.requestedByName) namesById.set(id, match.requestedByName);
        }
        setRows(buildLocalRows(adjustments, batches, chemicals, namesById));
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
        printTitle={t.chemicals.adjustments.title}
        printLabel={t.common.print}
        printFilters={
          statusFilter
            ? [`${t.chemicals.adjustments.filterStatus}: ${t.chemicals.adjustments.statuses[statusFilter as keyof typeof t.chemicals.adjustments.statuses] ?? statusFilter}`]
            : []
        }
        eyebrow={t.chemicals.eyebrow}
        title={t.chemicals.adjustments.title}
        description={t.chemicals.adjustments.body}
        backHref="/chemicals"
        backLabel={t.chemicals.back}
        actions={
          canCreate ? (
            <Link href="/chemicals/adjustments/new" className={buttonClasses()}>
              <Plus className="h-4 w-4" aria-hidden />
              {t.chemicals.adjustments.new}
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
          aria-label={t.chemicals.adjustments.filterStatus}
          onChange={(event) => {
            if (!local) return;
            setStatusFilter(event.currentTarget.value);
            setPage(1);
          }}
        >
          <option value="">{t.chemicals.adjustments.allStatuses}</option>
          {(["PENDING", "APPROVED", "REJECTED"] as const).map((status) => (
            <option key={status} value={status}>
              {t.chemicals.adjustments.statuses[status]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/chemicals/adjustments" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {t.chemicals.adjustments.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {pageRows.length === 0 ? (
          <EmptyState icon={Layers} title={t.chemicals.adjustments.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[940px]">
                <thead>
                  <tr>
                    <Th>{t.chemicals.adjustments.number}</Th>
                    <Th>{t.chemicals.adjustments.date}</Th>
                    <Th>{t.chemicals.adjustments.batch}</Th>
                    <Th>{t.chemicals.adjustments.type}</Th>
                    <Th align="right">{t.chemicals.adjustments.quantity}</Th>
                    <Th>{t.chemicals.adjustments.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((adjustment) => (
                    <Tr key={adjustment.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link
                          href={`/chemicals/adjustments/${adjustment.id}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {adjustmentLabel(adjustment.seq, adjustment.adjustmentDate)}
                        </Link>
                      </Td>
                      <Td className="whitespace-nowrap text-muted">
                        {formatDay(adjustment.adjustmentDate, localeKey)}
                      </Td>
                      <Td>
                        <Link
                          href={`/chemicals/adjustments/${adjustment.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {adjustment.chemicalName}
                        </Link>
                        <p className="mt-0.5 font-mono text-[10.5px] text-muted">
                          {adjustment.batchNumber} · {adjustment.requestedByName ?? "—"}
                        </p>
                      </Td>
                      <Td>
                        <Badge tone={adjustment.type === "POSITIVE" ? "success" : "danger"}>
                          {t.chemicals.adjustments.types[adjustment.type as keyof typeof t.chemicals.adjustments.types] ?? adjustment.type}
                        </Badge>
                      </Td>
                      <Td align="right" className="font-semibold text-navy">
                        {formatQty(adjustment.quantity, localeKey)}{" "}
                        {t.chemicals.units[adjustment.baseUnit as keyof typeof t.chemicals.units] ?? adjustment.baseUnit}
                      </Td>
                      <Td>
                        <StatusBadge
                          status={chemicalStatusKey(adjustment.status)}
                          label={t.chemicals.adjustments.statuses[adjustment.status as keyof typeof t.chemicals.adjustments.statuses] ?? adjustment.status}
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line print-hidden md:hidden">
              {pageRows.map((adjustment) => (
                <li key={adjustment.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/chemicals/adjustments/${adjustment.id}`}
                        className="truncate text-[13.5px] font-semibold text-navy"
                      >
                        {adjustment.chemicalName}
                      </Link>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {adjustmentLabel(adjustment.seq, adjustment.adjustmentDate)} ·{" "}
                        {formatDay(adjustment.adjustmentDate, localeKey)}
                      </p>
                    </div>
                    <StatusBadge
                      status={chemicalStatusKey(adjustment.status)}
                      label={t.chemicals.adjustments.statuses[adjustment.status as keyof typeof t.chemicals.adjustments.statuses] ?? adjustment.status}
                    />
                  </div>
                  <p className="mt-2 text-[11.5px] text-muted">
                    {t.chemicals.adjustments.types[adjustment.type as keyof typeof t.chemicals.adjustments.types] ?? adjustment.type}:{" "}
                    <span className="font-semibold text-navy">
                      {formatQty(adjustment.quantity, localeKey)}{" "}
                      {t.chemicals.units[adjustment.baseUnit as keyof typeof t.chemicals.units] ?? adjustment.baseUnit}
                    </span>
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
                basePath="/chemicals/adjustments"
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
