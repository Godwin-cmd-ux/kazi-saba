"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRightLeft } from "lucide-react";
import type { Dictionary } from "@/i18n";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import { formatDayTime } from "@/lib/hr/format";
import { formatQty } from "@/lib/chemicals/format";
import { desktopBridge } from "@/lib/desktop/bridge";
import { asString, toDateString, type LocalRow } from "./local-rows";

const PAGE_SIZE = 20;
export const MOVEMENT_TYPES = [
  "RECEIPT",
  "ISSUE",
  "SALE",
  "ADJUSTMENT_POSITIVE",
  "ADJUSTMENT_NEGATIVE",
] as const;

export type MovementRow = {
  id: string;
  type: string;
  chemicalId: string;
  chemicalCode: string;
  chemicalName: string;
  baseUnit: string;
  batchId: string;
  batchNumber: string;
  quantity: string;
  balanceAfter: string;
  sourceType: string;
  sourceId: string;
  createdByName: string | null;
  createdAt: string;
  seq: number | null;
};

export type MovementFilters = { type: string; chemical: string };

export const movementSourcePath = (sourceType: string, sourceId: string): string | null => {
  switch (sourceType) {
    case "receipt":
      return `/chemicals/receipts/${sourceId}`;
    case "issue":
      return `/chemicals/issues/${sourceId}`;
    case "sale":
      return `/chemicals/sales/${sourceId}`;
    case "adjustment":
      return `/chemicals/adjustments/${sourceId}`;
    default:
      return null;
  }
};

function buildLocalRows(
  movements: LocalRow[],
  chemicals: LocalRow[],
  batches: LocalRow[],
  users: LocalRow[],
): MovementRow[] {
  const chemicalsById = new Map(chemicals.map((row) => [asString(row.id), row]));
  const batchesById = new Map(batches.map((row) => [asString(row.id), row]));
  const usersById = new Map(users.map((row) => [asString(row.id), asString(row.fullName)]));

  return movements
    .map((row) => {
      const chemical = chemicalsById.get(asString(row.chemicalId));
      const batch = batchesById.get(asString(row.batchId));
      const createdById = asString(row.createdById);
      return {
        id: asString(row.id),
        type: asString(row.type) || "RECEIPT",
        chemicalId: asString(row.chemicalId),
        chemicalCode: asString(chemical?.code),
        chemicalName: asString(chemical?.name),
        baseUnit: asString(chemical?.baseUnit) || "KG",
        batchId: asString(row.batchId),
        batchNumber: asString(batch?.batchNumber),
        quantity: String(row.quantity ?? "0"),
        balanceAfter: String(row.balanceAfter ?? "0"),
        sourceType: asString(row.sourceType),
        sourceId: asString(row.sourceId),
        createdByName: createdById ? usersById.get(createdById) ?? null : null,
        createdAt: toDateString(row.createdAt) ?? "",
        seq: typeof row.seq === "number" ? row.seq : null,
      };
    })
    .sort((a, b) => {
      const byCreated = b.createdAt.localeCompare(a.createdAt);
      if (byCreated !== 0) return byCreated;
      return (b.seq ?? 0) - (a.seq ?? 0);
    });
}

export function applyMovementFilters(rows: MovementRow[], filters: MovementFilters): MovementRow[] {
  return rows.filter((row) => {
    if (filters.type && row.type !== filters.type) return false;
    if (filters.chemical && row.chemicalId !== filters.chemical) return false;
    return true;
  });
}

export function ChemicalMovementsView({
  t,
  locale,
  initialRows,
  initialTotal,
  initialChemicals,
  initialFilters,
  initialPage,
  printMode,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialRows: MovementRow[];
  initialTotal: number;
  initialChemicals: { id: string; code: string; name: string }[];
  initialFilters: MovementFilters;
  initialPage: number;
  printMode: boolean;
}) {
  const [filters, setFilters] = useState<MovementFilters>(initialFilters);
  const [page, setPage] = useState(initialPage);
  const [rows, setRows] = useState(initialRows);
  const [chemicals, setChemicals] = useState(initialChemicals);
  const [local, setLocal] = useState(false);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    // An empty snapshot must not blank a ledger the server already rendered;
    // keep the server rows and look again until the local mirror fills.
    const keepServerRows = initialRows.length > 0 || initialTotal > 0;
    let cancelled = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const [movements, chemicalRows, batches, users] = await Promise.all([
          bridge.listRecords({ resource: "ChemicalMovement", limit: 50000 }),
          bridge.listRecords({ resource: "Chemical", limit: 5000 }),
          bridge.listRecords({ resource: "ChemicalBatch", limit: 20000 }),
          bridge.listRecords({ resource: "User", limit: 2000 }),
        ]);
        if (cancelled) return;
        if (movements.length === 0 && keepServerRows) {
          attempts += 1;
          if (attempts < 100) timer = setTimeout(() => void load(), 3000);
          return;
        }
        setRows(buildLocalRows(movements, chemicalRows, batches, users));
        if (chemicalRows.length > 0) {
          setChemicals(
            chemicalRows
              .map((row) => ({ id: asString(row.id), code: asString(row.code), name: asString(row.name) }))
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
  }, [initialRows, initialTotal]);

  const filtered = useMemo(
    () => (local ? applyMovementFilters(rows, filters) : rows),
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
    ...(filters.type
      ? [`${t.chemicals.movements.filterType}: ${t.chemicals.movements.types[filters.type as keyof typeof t.chemicals.movements.types]}`]
      : []),
    ...(filters.chemical
      ? [
          `${t.chemicals.movements.filterChemical}: ${
            chemicals.find((chemical) => chemical.id === filters.chemical)?.name ?? filters.chemical
          }`,
        ]
      : []),
  ];

  return (
    <div className="mx-auto max-w-[1300px] space-y-5">
      <ReportPageHeader
        printTitle={t.chemicals.movements.title}
        printLabel={t.common.print}
        printFilters={printedFilters}
        eyebrow={t.chemicals.eyebrow}
        title={t.chemicals.movements.title}
        description={t.chemicals.movements.body}
        backHref="/chemicals"
        backLabel={t.chemicals.back}
      />

      <form
        method="get"
        className="card print-hidden grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto] lg:items-end sm:p-5"
        onSubmit={(event) => {
          if (!local) return;
          event.preventDefault();
          setPage(1);
        }}
      >
        <div>
          <label htmlFor="type" className="mb-1 block text-[11.5px] font-semibold text-muted">
            {t.chemicals.movements.filterType}
          </label>
          <Select
            id="type"
            name="type"
            defaultValue={filters.type}
            onChange={(event) => {
              if (!local) return;
              setFilters({ ...filters, type: event.currentTarget.value });
              setPage(1);
            }}
          >
            <option value="">{t.chemicals.movements.allTypes}</option>
            {MOVEMENT_TYPES.map((type) => (
              <option key={type} value={type}>
                {t.chemicals.movements.types[type]}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <label htmlFor="chemical" className="mb-1 block text-[11.5px] font-semibold text-muted">
            {t.chemicals.movements.filterChemical}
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
            <option value="">{t.chemicals.movements.allChemicals}</option>
            {chemicals.map((chemical) => (
              <option key={chemical.id} value={chemical.id}>
                {chemical.code} · {chemical.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/chemicals/movements" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
      </form>

      <section className="card overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-3.5">
          <p className="text-[12px] text-muted">
            <span className="font-semibold text-navy">{total}</span> {t.chemicals.movements.totalRecords}
          </p>
        </div>

        {visible.length === 0 ? (
          <EmptyState icon={ArrowRightLeft} title={t.chemicals.movements.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[1080px]">
                <thead>
                  <tr>
                    <Th>{t.chemicals.movements.date}</Th>
                    <Th>{t.chemicals.movements.type}</Th>
                    <Th>{t.chemicals.movements.chemical}</Th>
                    <Th>{t.chemicals.movements.batch}</Th>
                    <Th align="right">{t.chemicals.movements.quantity}</Th>
                    <Th align="right">{t.chemicals.movements.balance}</Th>
                    <Th>{t.chemicals.movements.source}</Th>
                    <Th>{t.chemicals.movements.by}</Th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((movement) => {
                    const inbound =
                      movement.type === "RECEIPT" || movement.type === "ADJUSTMENT_POSITIVE";
                    const href = movementSourcePath(movement.sourceType, movement.sourceId);
                    const unit = t.chemicals.units[movement.baseUnit as keyof typeof t.chemicals.units];
                    return (
                      <Tr key={movement.id}>
                        <Td className="whitespace-nowrap text-muted">
                          {movement.createdAt ? formatDayTime(movement.createdAt, localeKey) : "—"}
                        </Td>
                        <Td>
                          <Badge tone={inbound ? "success" : "neutral"}>
                            {t.chemicals.movements.types[movement.type as keyof typeof t.chemicals.movements.types] ??
                              movement.type}
                          </Badge>
                        </Td>
                        <Td>
                          <span className="font-semibold text-navy">{movement.chemicalName}</span>
                          <p className="mt-0.5 font-mono text-[10.5px] text-muted">{movement.chemicalCode}</p>
                        </Td>
                        <Td>
                          <Link
                            href={`/chemicals/batches/${movement.batchId}`}
                            className="font-mono text-[11.5px] text-muted hover:text-orange-700 hover:underline"
                          >
                            {movement.batchNumber}
                          </Link>
                        </Td>
                        <Td align="right" className={inbound ? "font-semibold text-success" : "font-semibold text-danger"}>
                          {inbound ? "+" : "−"}
                          {formatQty(movement.quantity, localeKey)} {unit}
                        </Td>
                        <Td align="right" className="font-semibold text-navy">
                          {formatQty(movement.balanceAfter, localeKey)} {unit}
                        </Td>
                        <Td>
                          {href ? (
                            <Link href={href} className="text-[12px] font-semibold text-orange-700 hover:underline">
                              {t.chemicals.movements.viewSource}
                            </Link>
                          ) : (
                            <span className="text-muted">—</span>
                          )}
                        </Td>
                        <Td className="text-muted">{movement.createdByName ?? "—"}</Td>
                      </Tr>
                    );
                  })}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line print-hidden md:hidden">
              {visible.map((movement) => {
                const inbound =
                  movement.type === "RECEIPT" || movement.type === "ADJUSTMENT_POSITIVE";
                const href = movementSourcePath(movement.sourceType, movement.sourceId);
                const unit = t.chemicals.units[movement.baseUnit as keyof typeof t.chemicals.units];
                return (
                  <li key={movement.id} className="px-5 py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-semibold text-navy">{movement.chemicalName}</p>
                        <p className="mt-0.5 text-[11px] text-muted">
                          {movement.batchNumber} ·{" "}
                          {movement.createdAt ? formatDayTime(movement.createdAt, localeKey) : "—"}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 text-[13px] font-bold tabular-nums ${
                          inbound ? "text-success" : "text-danger"
                        }`}
                      >
                        {inbound ? "+" : "−"}
                        {formatQty(movement.quantity, localeKey)} {unit}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-muted">
                      <Badge tone={inbound ? "success" : "neutral"}>
                        {t.chemicals.movements.types[movement.type as keyof typeof t.chemicals.movements.types] ??
                          movement.type}
                      </Badge>
                      <span>
                        {t.chemicals.movements.balance}: {formatQty(movement.balanceAfter, localeKey)}
                      </span>
                      {href ? (
                        <Link href={href} className="font-semibold text-orange-700 hover:underline">
                          {t.chemicals.movements.viewSource}
                        </Link>
                      ) : null}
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
                basePath="/chemicals/movements"
                params={{ type: filters.type, chemical: filters.chemical, page: String(initialPage) }}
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
