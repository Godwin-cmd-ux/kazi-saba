"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Layers } from "lucide-react";
import type { Dictionary } from "@/i18n";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import { formatDay } from "@/lib/hr/format";
import { formatQty } from "@/lib/chemicals/format";
import { desktopBridge } from "@/lib/desktop/bridge";
import {
  asString,
  computeStockPositions,
  expiryOf,
  toDateString,
  type LocalRow,
} from "./local-rows";

const PAGE_SIZE = 15;
export const STOCK_STATUSES = ["IN_STOCK", "LOW", "EXPIRING", "EXPIRED"] as const;
type StockStatus = (typeof STOCK_STATUSES)[number];

export type StockRow = {
  batchId: string;
  chemicalId: string;
  chemicalName: string;
  chemicalCode: string;
  baseUnit: string;
  reorderLevel: string | null;
  batchNumber: string;
  locationId: string;
  locationName: string;
  expiryDate: string | null;
  receivedAt: string | null;
  createdAt: string | null;
  onHand: number;
  reserved: number;
};

export type StockFilters = { chemical: string; location: string; status: string };

const statusLabels: Record<StockStatus, "statusInStock" | "statusLow" | "statusExpiring" | "statusExpired"> = {
  IN_STOCK: "statusInStock",
  LOW: "statusLow",
  EXPIRING: "statusExpiring",
  EXPIRED: "statusExpired",
};

function buildLocalRows(rows: {
  batches: LocalRow[];
  chemicals: LocalRow[];
  locations: LocalRow[];
  movements: LocalRow[];
  issueLines: LocalRow[];
  issues: LocalRow[];
  sales: LocalRow[];
}): StockRow[] {
  const chemicalsById = new Map(rows.chemicals.map((row) => [asString(row.id), row]));
  const locationsById = new Map(rows.locations.map((row) => [asString(row.id), asString(row.name)]));
  const positions = computeStockPositions(rows);

  return rows.batches
    .map((batch) => {
      const batchId = asString(batch.id);
      const chemical = chemicalsById.get(asString(batch.chemicalId));
      const position = positions.get(batchId);
      return {
        batchId,
        chemicalId: asString(batch.chemicalId),
        chemicalName: asString(chemical?.name),
        chemicalCode: asString(chemical?.code),
        baseUnit: asString(chemical?.baseUnit) || "KG",
        reorderLevel:
          chemical && chemical.reorderLevel !== null && chemical.reorderLevel !== undefined
            ? String(chemical.reorderLevel)
            : null,
        batchNumber: asString(batch.batchNumber),
        locationId: asString(batch.locationId),
        locationName: locationsById.get(asString(batch.locationId)) ?? "",
        expiryDate: toDateString(batch.expiryDate),
        receivedAt: toDateString(batch.receivedAt),
        createdAt: toDateString(batch.createdAt),
        onHand: position?.onHand ?? 0,
        reserved: position?.reserved ?? 0,
      };
    })
    .sort((a, b) => {
      const byReceived = (b.receivedAt ?? "").localeCompare(a.receivedAt ?? "");
      if (byReceived !== 0) return byReceived;
      return (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
    });
}

export function applyStockFilters(rows: StockRow[], filters: StockFilters): StockRow[] {
  return rows.filter((row) => {
    if (filters.chemical && row.chemicalId !== filters.chemical) return false;
    if (filters.location && row.locationId !== filters.location) return false;
    if (!filters.status) return true;
    const expiry = expiryOf(row.expiryDate);
    switch (filters.status as StockStatus) {
      case "IN_STOCK":
        return row.onHand > 0;
      case "LOW":
        return row.onHand > 0 && row.reorderLevel !== null && row.onHand < Number(row.reorderLevel);
      case "EXPIRING":
        return row.onHand > 0 && expiry === "EXPIRING";
      case "EXPIRED":
        return row.onHand > 0 && expiry === "EXPIRED";
      default:
        return true;
    }
  });
}

export function ChemicalStockView({
  t,
  locale,
  initialRows,
  initialTotal,
  initialChemicals,
  initialLocations,
  initialFilters,
  initialPage,
  printMode,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialRows: StockRow[];
  initialTotal: number;
  initialChemicals: { id: string; code: string; name: string }[];
  initialLocations: { id: string; name: string }[];
  initialFilters: StockFilters;
  initialPage: number;
  printMode: boolean;
}) {
  const [filters, setFilters] = useState<StockFilters>(initialFilters);
  const [page, setPage] = useState(initialPage);
  const [rows, setRows] = useState(initialRows);
  const [chemicals, setChemicals] = useState(initialChemicals);
  const [locations, setLocations] = useState(initialLocations);
  const [local, setLocal] = useState(false);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    // A profile whose snapshot has not arrived yet must not replace the
    // server's batches with an empty stock register, so keep the server rows
    // and look again until the mirror fills.
    const keepServerRows = initialRows.length > 0 || initialTotal > 0;
    let cancelled = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const [batches, chemicalRows, locationRows, movements] = await Promise.all([
          bridge.listRecords({ resource: "ChemicalBatch", limit: 20000 }),
          bridge.listRecords({ resource: "Chemical", limit: 5000 }),
          bridge.listRecords({ resource: "Location", limit: 500 }).catch(() => []),
          bridge.listRecords({ resource: "ChemicalMovement", limit: 50000 }),
        ]);
        // Reservations are read-only context: a storekeeper who may not view
        // issues or sales still gets the stock ledger, just without the
        // reserved column being complete.
        const [issueLines, issues, sales] = await Promise.all([
          bridge.listRecords({ resource: "ChemicalIssueLine", limit: 20000 }).catch(() => []),
          bridge.listRecords({ resource: "ChemicalIssue", limit: 5000 }).catch(() => []),
          bridge.listRecords({ resource: "ChemicalSale", limit: 20000 }).catch(() => []),
        ]);
        if (cancelled) return;
        if (batches.length === 0 && chemicalRows.length === 0 && keepServerRows) {
          attempts += 1;
          if (attempts < 100) timer = setTimeout(() => void load(), 3000);
          return;
        }
        setRows(
          buildLocalRows({
            batches,
            chemicals: chemicalRows,
            locations: locationRows,
            movements,
            issueLines,
            issues,
            sales,
          }),
        );
        if (chemicalRows.length > 0) {
          setChemicals(
            chemicalRows
              .map((row) => ({ id: asString(row.id), code: asString(row.code), name: asString(row.name) }))
              .sort((a, b) => a.name.localeCompare(b.name)),
          );
        }
        if (locationRows.length > 0) {
          setLocations(
            locationRows
              .map((row) => ({ id: asString(row.id), name: asString(row.name) }))
              .sort((a, b) => a.name.localeCompare(b.name)),
          );
        }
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
  }, [initialRows.length, initialTotal]);

  const filtered = useMemo(
    () => (local ? applyStockFilters(rows, filters) : rows),
    [rows, filters, local],
  );
  const total = local ? filtered.length : initialTotal;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = local ? Math.min(page, totalPages) : initialPage;
  const visible = local
    ? printMode
      ? filtered
      : filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
    : rows;
  const printedFilters = [
    ...(filters.chemical
      ? [
          `${t.chemicals.stock.filterChemical}: ${
            chemicals.find((chemical) => chemical.id === filters.chemical)?.name ?? filters.chemical
          }`,
        ]
      : []),
    ...(filters.location
      ? [
          `${t.chemicals.stock.filterLocation}: ${
            locations.find((location) => location.id === filters.location)?.name ?? filters.location
          }`,
        ]
      : []),
    ...(filters.status
      ? [`${t.chemicals.stock.filterStatus}: ${t.chemicals.stock[statusLabels[filters.status as StockStatus]]}`]
      : []),
  ];

  return (
    <div className="mx-auto max-w-[1300px] space-y-5">
      <ReportPageHeader
        printTitle={t.chemicals.stock.title}
        printLabel={t.common.print}
        printFilters={printedFilters}
        eyebrow={t.chemicals.eyebrow}
        title={t.chemicals.stock.title}
        description={t.chemicals.stock.body}
        backHref="/chemicals"
        backLabel={t.chemicals.back}
      />

      <form
        method="get"
        className="card print-hidden grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto] lg:items-end sm:p-5"
        onSubmit={(event) => {
          if (!local) return;
          event.preventDefault();
          setPage(1);
        }}
      >
        <div>
          <label htmlFor="chemical" className="mb-1 block text-[11.5px] font-semibold text-muted">
            {t.chemicals.stock.filterChemical}
          </label>
          <Select
            id="chemical"
            name="chemical"
            defaultValue={filters.chemical}
            onChange={(event) => {
              if (!local) return;
              setFilters({ ...filters, chemical: event.currentTarget.value });
              setPage(1);
            }}
          >
            <option value="">{t.chemicals.stock.allChemicals}</option>
            {chemicals.map((chemical) => (
              <option key={chemical.id} value={chemical.id}>
                {chemical.code} · {chemical.name}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <label htmlFor="location" className="mb-1 block text-[11.5px] font-semibold text-muted">
            {t.chemicals.stock.filterLocation}
          </label>
          <Select
            id="location"
            name="location"
            defaultValue={filters.location}
            onChange={(event) => {
              if (!local) return;
              setFilters({ ...filters, location: event.currentTarget.value });
              setPage(1);
            }}
          >
            <option value="">{t.chemicals.stock.allLocations}</option>
            {locations.map((location) => (
              <option key={location.id} value={location.id}>
                {location.name}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <label htmlFor="status" className="mb-1 block text-[11.5px] font-semibold text-muted">
            {t.chemicals.stock.filterStatus}
          </label>
          <Select
            id="status"
            name="status"
            defaultValue={filters.status}
            onChange={(event) => {
              if (!local) return;
              setFilters({ ...filters, status: event.currentTarget.value });
              setPage(1);
            }}
          >
            <option value="">{t.chemicals.stock.statusAll}</option>
            {STOCK_STATUSES.map((status) => (
              <option key={status} value={status}>
                {t.chemicals.stock[statusLabels[status]]}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/chemicals/stock" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
      </form>

      <section className="card overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-3.5">
          <p className="text-[12px] text-muted">
            <span className="font-semibold text-navy">{total}</span> {t.chemicals.stock.totalBatches}
          </p>
        </div>

        {visible.length === 0 ? (
          <EmptyState icon={Layers} title={t.chemicals.stock.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[960px]">
                <thead>
                  <tr>
                    <Th>{t.chemicals.stock.chemical}</Th>
                    <Th>{t.chemicals.stock.batch}</Th>
                    <Th>{t.chemicals.stock.location}</Th>
                    <Th align="right">{t.chemicals.stock.available}</Th>
                    <Th align="right">{t.chemicals.stock.reserved}</Th>
                    <Th>{t.chemicals.stock.expiry}</Th>
                    <Th align="right">{t.chemicals.stock.reorder}</Th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((row) => {
                    const unit = t.chemicals.units[row.baseUnit as keyof typeof t.chemicals.units];
                    const expiry = expiryOf(row.expiryDate);
                    const belowReorder =
                      row.reorderLevel !== null && row.onHand < Number(row.reorderLevel);
                    return (
                      <Tr key={row.batchId}>
                        <Td>
                          <Link
                            href={`/chemicals/batches/${row.batchId}`}
                            className="font-semibold text-navy hover:text-orange-700 hover:underline"
                          >
                            {row.chemicalName}
                          </Link>
                          <p className="mt-0.5 font-mono text-[11px] text-muted">{row.chemicalCode}</p>
                        </Td>
                        <Td className="font-mono text-[11.5px] text-muted">{row.batchNumber}</Td>
                        <Td className="text-muted">{row.locationName}</Td>
                        <Td align="right">
                          <div className="flex items-center justify-end gap-2">
                            {belowReorder ? <Badge tone="warning">{t.chemicals.stock.belowReorder}</Badge> : null}
                            <span className="font-semibold text-navy">
                              {formatQty(row.onHand, localeKey)} {unit}
                            </span>
                          </div>
                        </Td>
                        <Td align="right" className="text-muted">
                          {row.reserved > 0 ? `${formatQty(row.reserved, localeKey)} ${unit}` : "—"}
                        </Td>
                        <Td>
                          {expiry === "NONE" ? (
                            <span className="text-muted">{t.chemicals.stock.noExpiry}</span>
                          ) : expiry === "EXPIRED" ? (
                            <Badge tone="danger">{t.chemicals.stock.expired}</Badge>
                          ) : expiry === "EXPIRING" ? (
                            <Badge tone="orange">{t.chemicals.stock.expiringSoon}</Badge>
                          ) : (
                            <span className="text-muted">{formatDay(row.expiryDate!, localeKey)}</span>
                          )}
                        </Td>
                        <Td align="right" className="text-muted">
                          {row.reorderLevel !== null
                            ? `${formatQty(row.reorderLevel, localeKey)} ${unit}`
                            : t.chemicals.stock.setReorder}
                        </Td>
                      </Tr>
                    );
                  })}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line print-hidden md:hidden">
              {visible.map((row) => {
                const unit = t.chemicals.units[row.baseUnit as keyof typeof t.chemicals.units];
                const expiry = expiryOf(row.expiryDate);
                const belowReorder =
                  row.reorderLevel !== null && row.onHand < Number(row.reorderLevel);
                return (
                  <li key={row.batchId} className="px-5 py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Link
                          href={`/chemicals/batches/${row.batchId}`}
                          className="truncate text-[13.5px] font-semibold text-navy"
                        >
                          {row.chemicalName}
                        </Link>
                        <p className="mt-0.5 text-[11.5px] text-muted">
                          {row.batchNumber} · {row.locationName}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        {belowReorder ? <Badge tone="warning">{t.chemicals.stock.belowReorder}</Badge> : null}
                        <span className="text-[13px] font-bold tabular-nums text-navy">
                          {formatQty(row.onHand, localeKey)} {unit}
                        </span>
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-muted">
                      <span>
                        {t.chemicals.stock.reserved}: {formatQty(row.reserved, localeKey)} {unit}
                      </span>
                      <span>
                        {t.chemicals.stock.expiry}:{" "}
                        {expiry === "NONE"
                          ? t.chemicals.stock.noExpiry
                          : expiry === "EXPIRED"
                            ? t.chemicals.stock.expired
                            : expiry === "EXPIRING"
                              ? t.chemicals.stock.expiringSoon
                              : formatDay(row.expiryDate!, localeKey)}
                      </span>
                    </div>
                  </li>
                );
              })}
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
                basePath="/chemicals/stock"
                params={{
                  chemical: filters.chemical,
                  location: filters.location,
                  status: filters.status,
                  page: String(initialPage),
                }}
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
