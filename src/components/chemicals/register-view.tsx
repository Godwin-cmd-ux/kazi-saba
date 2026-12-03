"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { FlaskConical, Plus } from "lucide-react";
import type { Dictionary } from "@/i18n";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import { chemicalNumber, formatQty } from "@/lib/chemicals/format";
import { desktopBridge } from "@/lib/desktop/bridge";
import { asString, type LocalRow } from "./local-rows";

const PAGE_SIZE = 15;

export type ChemicalRegisterRow = {
  id: string;
  seq: number | null;
  code: string;
  name: string;
  casNumber: string | null;
  hazardClass: string | null;
  baseUnit: string;
  reorderLevel: string | null;
  gclaRegistration: string | null;
  sdsVersion: string | null;
  defaultLocationName: string | null;
  batchCount: number;
  isActive: boolean;
};

function nullableString(value: unknown): string | null {
  const text = asString(value);
  return text.length > 0 ? text : null;
}

function buildLocalRows(
  chemicals: LocalRow[],
  batches: LocalRow[],
  locations: LocalRow[],
): ChemicalRegisterRow[] {
  const locationsById = new Map(locations.map((row) => [asString(row.id), asString(row.name)]));
  const counts = new Map<string, number>();
  for (const batch of batches) {
    const chemicalId = asString(batch.chemicalId);
    if (!chemicalId) continue;
    counts.set(chemicalId, (counts.get(chemicalId) ?? 0) + 1);
  }
  return chemicals
    .map((row) => {
      const locationId = asString(row.defaultLocationId);
      return {
        id: asString(row.id),
        seq: typeof row.seq === "number" ? row.seq : null,
        code: asString(row.code),
        name: asString(row.name),
        casNumber: nullableString(row.casNumber),
        hazardClass: nullableString(row.hazardClass),
        baseUnit: asString(row.baseUnit) || "KG",
        reorderLevel: nullableString(row.reorderLevel),
        gclaRegistration: nullableString(row.gclaRegistration),
        sdsVersion: nullableString(row.sdsVersion),
        defaultLocationName: locationId ? locationsById.get(locationId) ?? null : null,
        batchCount: counts.get(asString(row.id)) ?? 0,
        isActive: row.isActive !== false,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function applyChemicalFilters(
  rows: ChemicalRegisterRow[],
  status: string,
): ChemicalRegisterRow[] {
  if (status === "ACTIVE") return rows.filter((row) => row.isActive);
  if (status === "INACTIVE") return rows.filter((row) => !row.isActive);
  return rows;
}

export function ChemicalRegisterView({
  t,
  locale,
  initialChemicals,
  initialTotal,
  initialPage,
  initialStatus,
  canCreate,
  printMode,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialChemicals: ChemicalRegisterRow[];
  initialTotal: number;
  initialPage: number;
  initialStatus: string;
  canCreate: boolean;
  printMode: boolean;
}) {
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [page, setPage] = useState(initialPage);
  const [rows, setRows] = useState(initialChemicals);
  const [local, setLocal] = useState(false);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    let cancelled = false;
    void (async () => {
      try {
        const [chemicals, batches, locations] = await Promise.all([
          bridge.listRecords({ resource: "Chemical", limit: 5000 }),
          bridge.listRecords({ resource: "ChemicalBatch", limit: 20000 }),
          bridge.listRecords({ resource: "Location", limit: 500 }).catch(() => []),
        ]);
        if (cancelled) return;
        setRows(buildLocalRows(chemicals, batches, locations));
        setLocal(true);
      } catch {
        // The server-rendered table remains visible if the local profile is closed.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(
    () => (local ? applyChemicalFilters(rows, statusFilter) : rows),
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
  const activeLabel = statusFilter === "ACTIVE"
    ? t.chemicals.register.active
    : statusFilter === "INACTIVE"
      ? t.chemicals.register.inactive
      : null;

  return (
    <div className="mx-auto max-w-[1300px] space-y-5">
      <ReportPageHeader
        printTitle={t.chemicals.register.title}
        printLabel={t.common.print}
        printFilters={activeLabel ? [`${t.chemicals.register.filterStatus}: ${activeLabel}`] : []}
        eyebrow={t.chemicals.eyebrow}
        title={t.chemicals.register.title}
        description={t.chemicals.register.body}
        backHref="/chemicals"
        backLabel={t.chemicals.back}
        actions={
          canCreate ? (
            <Link href="/chemicals/register/new" className={buttonClasses()}>
              <Plus className="h-4 w-4" aria-hidden />
              {t.chemicals.register.new}
            </Link>
          ) : null
        }
      />

      <form
        method="get"
        className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5 print-hidden"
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
          aria-label={t.chemicals.register.filterStatus}
          onChange={(event) => {
            if (!local) return;
            setStatusFilter(event.currentTarget.value);
            setPage(1);
          }}
        >
          <option value="">{t.chemicals.register.allStatuses}</option>
          <option value="ACTIVE">{t.chemicals.register.active}</option>
          <option value="INACTIVE">{t.chemicals.register.inactive}</option>
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/chemicals/register" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {t.chemicals.register.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {pageRows.length === 0 ? (
          <EmptyState icon={FlaskConical} title={t.chemicals.register.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[1000px]">
                <thead>
                  <tr>
                    <Th>{t.chemicals.register.code}</Th>
                    <Th>{t.chemicals.register.name}</Th>
                    <Th>{t.chemicals.register.cas}</Th>
                    <Th>{t.chemicals.register.hazard}</Th>
                    <Th>{t.chemicals.register.unit}</Th>
                    <Th align="right">{t.chemicals.register.reorder}</Th>
                    <Th>{t.chemicals.register.gcla}</Th>
                    <Th>{t.chemicals.register.sds}</Th>
                    <Th align="right">{t.chemicals.register.batchesCount}</Th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((chemical) => (
                    <Tr key={chemical.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        {chemical.code}
                      </Td>
                      <Td>
                        <span className="font-semibold text-navy">{chemical.name}</span>
                        <p className="mt-0.5 font-mono text-[10.5px] text-muted">
                          {chemical.seq !== null ? chemicalNumber(chemical.seq) : "—"}
                          {chemical.defaultLocationName ? ` · ${chemical.defaultLocationName}` : ""}
                        </p>
                      </Td>
                      <Td className="font-mono text-[11.5px] text-muted">{chemical.casNumber ?? "—"}</Td>
                      <Td className="text-muted">{chemical.hazardClass ?? "—"}</Td>
                      <Td className="text-muted">{t.chemicals.units[chemical.baseUnit as keyof typeof t.chemicals.units]}</Td>
                      <Td align="right" className="text-muted">
                        {chemical.reorderLevel !== null
                          ? `${formatQty(chemical.reorderLevel, localeKey)} ${t.chemicals.units[chemical.baseUnit as keyof typeof t.chemicals.units]}`
                          : "—"}
                      </Td>
                      <Td className="text-muted">
                        <span className="block">{chemical.gclaRegistration ?? "—"}</span>
                        {!chemical.isActive ? <Badge tone="neutral">{t.chemicals.register.inactive}</Badge> : null}
                      </Td>
                      <Td className="text-muted">{chemical.sdsVersion ?? "—"}</Td>
                      <Td align="right">
                        <Link
                          href={`/chemicals/stock?chemical=${chemical.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {chemical.batchCount}
                        </Link>
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line print-hidden md:hidden">
              {pageRows.map((chemical) => (
                <li key={chemical.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-semibold text-navy">{chemical.name}</p>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {chemical.code} · {chemical.casNumber ?? "—"}
                      </p>
                    </div>
                    <Badge tone={chemical.isActive ? "success" : "neutral"}>
                      {chemical.isActive ? t.chemicals.register.active : t.chemicals.register.inactive}
                    </Badge>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-muted">
                    <span>{chemical.hazardClass ?? "—"}</span>
                    <span>{t.chemicals.units[chemical.baseUnit as keyof typeof t.chemicals.units]}</span>
                    <span>
                      {t.chemicals.register.batchesCount}: {chemical.batchCount}
                    </span>
                  </div>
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
                basePath="/chemicals/register"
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
