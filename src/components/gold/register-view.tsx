"use client";

import { useEffect, useState } from "react";
import { ClipboardList } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import type { Dictionary } from "@/i18n";
import { formatDay } from "@/lib/hr/format";
import {
  formatGrams,
  formatPurity,
  lotNumber,
  purchaseNumber,
  saleNumber,
  transferNumber,
} from "@/lib/gold/format";
import { desktopBridge } from "@/lib/desktop/bridge";

const TYPES = ["RECEIPT", "SALE", "TRANSFER_OUT", "TRANSFER_IN"] as const;

export type RegisterMovementRow = {
  id: string;
  movedAt: string;
  reference: string;
  type: string;
  locationName: string;
  grossWeight: number;
  fineWeight: number;
  purity: number;
};

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function toNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function monthKey(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function registerMonths(rows: RegisterMovementRow[]): string[] {
  return Array.from(new Set(rows.map((row) => monthKey(row.movedAt)).filter(Boolean))).sort().reverse();
}

/** Rebuilds the movement register from the local snapshot rows. */
export function buildLocalMovementRows(rows: {
  movements: Record<string, unknown>[];
  locations: Record<string, unknown>[];
  purchases: Record<string, unknown>[];
  sales: Record<string, unknown>[];
  transfers: Record<string, unknown>[];
  lots: Record<string, unknown>[];
}): RegisterMovementRow[] {
  const locationNames = new Map(rows.locations.map((row) => [asString(row.id), asString(row.name)]));
  const purchases = new Map(rows.purchases.map((row) => [asString(row.id), row]));
  const sales = new Map(rows.sales.map((row) => [asString(row.id), row]));
  const transfers = new Map(rows.transfers.map((row) => [asString(row.id), row]));
  const lots = new Map(rows.lots.map((row) => [asString(row.id), row]));

  return rows.movements
    .map((movement) => {
      const type = asString(movement.type);
      const purchase = purchases.get(asString(movement.purchaseId));
      const sale = sales.get(asString(movement.saleId));
      const transfer = transfers.get(asString(movement.transferId));
      const lot = lots.get(asString(movement.lotId));
      const reference =
        type === "RECEIPT" && purchase && typeof purchase.seq === "number"
          ? purchaseNumber(purchase.seq, new Date(asString(purchase.purchaseDate)))
          : type === "SALE" && sale && typeof sale.seq === "number"
            ? saleNumber(sale.seq, new Date(asString(sale.saleDate)))
            : transfer && typeof transfer.seq === "number"
              ? transferNumber(transfer.seq, new Date(asString(transfer.transferDate)))
              : lot && typeof lot.seq === "number"
                ? lotNumber(lot.seq)
                : "—";
      return {
        id: asString(movement.id),
        movedAt: asString(movement.movedAt),
        reference,
        type,
        locationName: locationNames.get(asString(movement.locationId)) ?? "—",
        grossWeight: toNumber(movement.grossWeight),
        fineWeight: toNumber(movement.fineWeight),
        purity: toNumber(movement.purity),
      };
    })
    .sort((a, b) => b.movedAt.localeCompare(a.movedAt) || b.id.localeCompare(a.id));
}

export function RegisterView({
  t,
  locale,
  initialRows,
  initialMonths,
  initialMonth,
  initialType,
  printMode,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialRows: RegisterMovementRow[];
  initialMonths: string[];
  initialMonth: string;
  initialType: string;
  printMode: boolean;
}) {
  const r = t.gold.register;
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const [rows, setRows] = useState(initialRows);
  const [month, setMonth] = useState(initialMonth);
  const [typeFilter, setTypeFilter] = useState(initialType);
  const [local, setLocal] = useState(false);

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    // An empty snapshot must not blank a register the server already rendered;
    // keep the server rows and look again until the local mirror fills.
    const keepServerRows = initialRows.length > 0;
    let cancelled = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const [movements, locations, purchases, sales, transfers, lots] = await Promise.all([
          bridge.listRecords({ resource: "GoldMovement", limit: 20_000 }),
          bridge.listRecords({ resource: "Location", limit: 500 }),
          bridge.listRecords({ resource: "GoldPurchase", limit: 20_000 }),
          bridge.listRecords({ resource: "GoldSale", limit: 20_000 }),
          bridge.listRecords({ resource: "GoldTransfer", limit: 20_000 }),
          bridge.listRecords({ resource: "GoldLot", limit: 20_000 }),
        ]);
        if (cancelled) return;
        if (movements.length === 0 && keepServerRows) {
          attempts += 1;
          if (attempts < 100) timer = setTimeout(() => void load(), 3000);
          return;
        }
        setRows(
          buildLocalMovementRows({ movements, locations, purchases, sales, transfers, lots }),
        );
        setLocal(true);
      } catch {
        // Keep the server-rendered register when no local profile is open.
      }
    };
    void load();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [initialRows]);

  const months = local ? registerMonths(rows) : initialMonths;
  const filtered = local
    ? rows.filter(
        (row) =>
          (!month || monthKey(row.movedAt) === month) && (!typeFilter || row.type === typeFilter),
      )
    : rows;
  const visible = local && !printMode ? filtered.slice(0, 300) : filtered;

  let fineIn = 0;
  let fineOut = 0;
  for (const movement of filtered) {
    if (movement.type === "RECEIPT" || movement.type === "TRANSFER_IN") fineIn += movement.fineWeight;
    else fineOut += movement.fineWeight;
  }
  const net = fineIn - fineOut;

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPageHeader
        printTitle={r.title}
        printLabel={t.common.print}
        printPeriod={month || undefined}
        printFilters={typeFilter ? [`${r.type}: ${r.types[typeFilter as (typeof TYPES)[number]]}`] : []}
        eyebrow={t.gold.eyebrow}
        title={r.title}
        description={r.body}
        backHref="/gold"
        backLabel={t.gold.back}
      />

      <form
        method="get"
        className="card print-hidden flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5"
        onSubmit={(event) => {
          if (!local) return;
          event.preventDefault();
        }}
      >
        <Select
          name="month"
          value={month}
          onChange={(event) => setMonth(event.currentTarget.value)}
          className="sm:w-44"
          aria-label={r.month}
        >
          <option value="">{r.allMonths}</option>
          {months.map((key) => (
            <option key={key} value={key}>
              {key}
            </option>
          ))}
        </Select>
        <Select
          name="type"
          value={typeFilter}
          onChange={(event) => setTypeFilter(event.currentTarget.value)}
          className="sm:w-52"
          aria-label={r.type}
        >
          <option value="">{r.allTypes}</option>
          {TYPES.map((type) => (
            <option key={type} value={type}>
              {r.types[type]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <a href="/gold/register" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </a>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{filtered.length}</span> {r.entries}
        </p>
      </form>

      <div className="grid gap-4 sm:grid-cols-3">
        <section className="card p-4 sm:p-5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted">{r.fineIn}</p>
          <p className="mt-1 text-[20px] font-bold tabular-nums text-success">
            +{formatGrams(fineIn, localeKey)} g
          </p>
        </section>
        <section className="card p-4 sm:p-5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted">{r.fineOut}</p>
          <p className="mt-1 text-[20px] font-bold tabular-nums text-danger">
            −{formatGrams(fineOut, localeKey)} g
          </p>
        </section>
        <section className="card p-4 sm:p-5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted">{r.balance}</p>
          <p
            className={`mt-1 text-[20px] font-bold tabular-nums ${net >= 0 ? "text-navy" : "text-danger"}`}
          >
            {net >= 0 ? "+" : "−"}
            {formatGrams(Math.abs(net), localeKey)} g
          </p>
          <p className="mt-2 text-[11px] leading-4 text-muted">{r.monthlySummaryBody}</p>
        </section>
      </div>

      <section className="card overflow-hidden">
        {visible.length === 0 ? (
          <EmptyState icon={ClipboardList} title={r.noResults} />
        ) : (
          <div className="overflow-x-auto">
            <Table minWidth="min-w-[1060px]">
              <thead>
                <tr>
                  <Th>{r.when}</Th>
                  <Th>{r.reference}</Th>
                  <Th>{r.kind}</Th>
                  <Th>{r.direction}</Th>
                  <Th align="right">{r.gross}</Th>
                  <Th align="right">{r.fine}</Th>
                  <Th align="right">{r.purity}</Th>
                  <Th>{r.details}</Th>
                </tr>
              </thead>
              <tbody>
                {visible.map((movement) => {
                  const inbound = movement.type === "RECEIPT" || movement.type === "TRANSFER_IN";
                  return (
                    <Tr key={movement.id}>
                      <Td className="whitespace-nowrap text-muted">
                        {formatDay(movement.movedAt, localeKey)}
                      </Td>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        {movement.reference}
                      </Td>
                      <Td className="whitespace-nowrap text-ink">
                        {r.types[movement.type as keyof typeof r.types] ?? movement.type}
                      </Td>
                      <Td>
                        <Badge tone={inbound ? "success" : "danger"}>
                          {inbound ? r.directions.IN : r.directions.OUT}
                        </Badge>
                      </Td>
                      <Td align="right" className="text-muted">
                        {formatGrams(movement.grossWeight, localeKey)} g
                      </Td>
                      <Td
                        align="right"
                        className={`font-semibold ${inbound ? "text-success" : "text-danger"}`}
                      >
                        {inbound ? "+" : "−"}
                        {formatGrams(movement.fineWeight, localeKey)} g
                      </Td>
                      <Td align="right" className="text-muted">
                        {formatPurity(movement.purity, localeKey)}
                      </Td>
                      <Td className="text-muted">
                        <span className="font-medium text-ink">{movement.locationName}</span>
                      </Td>
                    </Tr>
                  );
                })}
              </tbody>
            </Table>
          </div>
        )}
      </section>
    </div>
  );
}
