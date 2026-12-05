"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Users2 } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Input, Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { FlashToast } from "@/components/ui/flash-toast";
import { buttonClasses } from "@/components/ui/button";
import type { Dictionary } from "@/i18n";
import { procurementStatusKey, supplierCode } from "@/lib/procurement/format";
import { desktopBridge } from "@/lib/desktop/bridge";

const PAGE_SIZE = 12;

export type SupplierListRow = {
  id: string;
  seq: number | null;
  name: string;
  contactName: string | null;
  phone: string | null;
  tin: string | null;
  isActive: boolean;
  quotationCount: number;
  orderCount: number;
};

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function countBy(rows: Record<string, unknown>[], field: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const key = asString(row[field]);
    if (!key) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

export function buildLocalSupplierRows(
  suppliers: Record<string, unknown>[],
  quotations: Record<string, unknown>[],
  purchaseOrders: Record<string, unknown>[],
): SupplierListRow[] {
  const quotationCounts = countBy(quotations, "supplierId");
  const orderCounts = countBy(purchaseOrders, "supplierId");
  return suppliers
    .map((row) => {
      const id = asString(row.id);
      return {
        id,
        seq: typeof row.seq === "number" ? row.seq : null,
        name: asString(row.name),
        contactName: asString(row.contactName) || null,
        phone: asString(row.phone) || null,
        tin: asString(row.tin) || null,
        isActive: row.isActive === true || row.isActive === 1 || row.isActive === "1",
        quotationCount: quotationCounts.get(id) ?? 0,
        orderCount: orderCounts.get(id) ?? 0,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function filterSupplierRows(
  rows: SupplierListRow[],
  query: string,
  status: string,
): SupplierListRow[] {
  const needle = query.trim().toLowerCase();
  return rows.filter((row) => {
    if (status === "ACTIVE" && !row.isActive) return false;
    if (status === "INACTIVE" && row.isActive) return false;
    if (!needle) return true;
    return [row.name, row.contactName, row.tin, row.phone]
      .filter((value): value is string => Boolean(value))
      .some((value) => value.toLowerCase().includes(needle));
  });
}

export function SuppliersView({
  t,
  initialRows,
  initialTotal,
  initialPage,
  initialQuery,
  initialStatus,
  canManage,
  created,
  printMode,
}: {
  t: Dictionary;
  initialRows: SupplierListRow[];
  initialTotal: number;
  initialPage: number;
  initialQuery: string;
  initialStatus: string;
  canManage: boolean;
  created: boolean;
  printMode: boolean;
}) {
  const s = t.procurement.suppliers;
  const [rows, setRows] = useState(initialRows);
  const [query, setQuery] = useState(initialQuery);
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [page, setPage] = useState(initialPage);
  const [local, setLocal] = useState(false);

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
        const [suppliers, quotations, orders] = await Promise.all([
          bridge.listRecords({ resource: "Supplier", limit: 5000 }),
          bridge.listRecords({ resource: "Quotation", limit: 20000 }),
          bridge.listRecords({ resource: "PurchaseOrder", limit: 20000 }),
        ]);
        if (cancelled) return;
        if (suppliers.length === 0 && keepServerRows) {
          attempts += 1;
          if (attempts < 100) timer = setTimeout(() => void load(), 3000);
          return;
        }
        setRows(buildLocalSupplierRows(suppliers, quotations, orders));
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
    () => (local ? filterSupplierRows(rows, query, statusFilter) : rows),
    [rows, query, statusFilter, local],
  );
  const total = local ? filtered.length : initialTotal;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = local ? Math.min(page, totalPages) : initialPage;
  const pageRows = local
    ? printMode
      ? filtered
      : filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
    : rows;

  const filterLabels = [
    query ? `${s.searchPlaceholder}: ${query}` : "",
    statusFilter ? `${s.filterStatus}: ${s.statuses[statusFilter as "ACTIVE" | "INACTIVE"]}` : "",
  ].filter(Boolean);

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPrintHeader title={s.title} filters={filterLabels} />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.procurement.eyebrow}
          title={s.title}
          description={s.body}
          backHref="/procurement"
          backLabel={t.procurement.back}
          actions={
            <>
              <PrintReportButton label={t.common.print} />
              {canManage ? (
                <Link href="/procurement/suppliers/new" className={buttonClasses()}>
                  <Plus className="h-4 w-4" aria-hidden />
                  {s.new}
                </Link>
              ) : null}
            </>
          }
        />
      </div>

      {created ? <div className="print-hidden"><FlashToast>{s.created}</FlashToast></div> : null}

      <form
        method="get"
        className="card print-hidden flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5"
        onSubmit={(event) => {
          if (!local) return;
          event.preventDefault();
          setPage(1);
        }}
      >
        <Input
          name="q"
          defaultValue={query}
          placeholder={s.searchPlaceholder}
          className="sm:max-w-xs"
          aria-label={s.searchPlaceholder}
          onChange={(event) => {
            if (!local) return;
            setQuery(event.currentTarget.value);
            setPage(1);
          }}
        />
        <Select
          name="status"
          defaultValue={statusFilter}
          className="sm:w-48"
          aria-label={s.filterStatus}
          onChange={(event) => {
            if (!local) return;
            setStatusFilter(event.currentTarget.value);
            setPage(1);
          }}
        >
          <option value="">{s.allStatuses}</option>
          <option value="ACTIVE">{s.statuses.ACTIVE}</option>
          <option value="INACTIVE">{s.statuses.INACTIVE}</option>
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/procurement/suppliers" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {s.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {pageRows.length === 0 ? (
          <EmptyState icon={Users2} title={s.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[900px]">
                <thead>
                  <tr>
                    <Th>{s.fields.name}</Th>
                    <Th>{s.contacts}</Th>
                    <Th>{s.fields.phone}</Th>
                    <Th align="right">{s.stats.quotations}</Th>
                    <Th align="right">{s.stats.orders}</Th>
                    <Th>{s.fields.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((supplier) => (
                    <Tr key={supplier.id}>
                      <Td>
                        <span className="font-semibold text-navy">{supplier.name}</span>
                        <p className="mt-0.5 font-mono text-[10.5px] text-muted">
                          {supplier.seq !== null ? supplierCode(supplier.seq) : "—"}
                          {supplier.tin ? ` · TIN ${supplier.tin}` : ""}
                        </p>
                      </Td>
                      <Td className="text-muted">{supplier.contactName ?? "—"}</Td>
                      <Td className="text-muted">{supplier.phone ?? "—"}</Td>
                      <Td align="right" className="font-semibold text-navy">
                        {supplier.quotationCount}
                      </Td>
                      <Td align="right" className="font-semibold text-navy">
                        {supplier.orderCount}
                      </Td>
                      <Td>
                        <StatusBadge
                          status={procurementStatusKey(supplier.isActive ? "ACTIVE" : "INACTIVE")}
                          label={supplier.isActive ? s.statuses.ACTIVE : s.statuses.INACTIVE}
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {pageRows.map((supplier) => (
                <li key={supplier.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-semibold text-navy">{supplier.name}</p>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {supplier.seq !== null ? supplierCode(supplier.seq) : "—"}
                      </p>
                    </div>
                    <StatusBadge
                      status={procurementStatusKey(supplier.isActive ? "ACTIVE" : "INACTIVE")}
                      label={supplier.isActive ? s.statuses.ACTIVE : s.statuses.INACTIVE}
                    />
                  </div>
                  <p className="mt-2 text-[11.5px] text-muted">
                    {supplier.contactName ?? "—"}
                    {supplier.phone ? ` · ${supplier.phone}` : ""}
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
                basePath="/procurement/suppliers"
                params={{ q: initialQuery, status: initialStatus, page: String(initialPage) }}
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
