"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { BookOpen } from "lucide-react";
import type { Dictionary } from "@/i18n";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/field";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { formatDay, formatTzs } from "@/lib/hr/format";
import { ledgerNumber } from "@/lib/finance/format";
import { desktopBridge } from "@/lib/desktop/bridge";

const PAGE_SIZE = 20;
const DIRECTIONS = ["INFLOW", "OUTFLOW"] as const;
const CATEGORIES = [
  "SALES",
  "COLLECTION",
  "EXPENSE",
  "MINER_ADVANCE",
  "MINER_REPAYMENT",
  "SALARY_ADVANCE",
  "PAYROLL",
  "PROCUREMENT",
  "GOLD_PURCHASE",
  "GOLD_SALE",
  "OTHER",
] as const;

export type LedgerRow = {
  id: string;
  seq: number | null;
  entryDate: string;
  direction: string;
  category: string;
  description: string;
  amount: string;
  creatorName: string | null;
  href: string | null;
};

type LocalRow = Record<string, unknown>;

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asNumber(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** The same source links the website builds, from the local rows it can see. */
export function buildSourceLinks(
  entries: LocalRow[],
  payments: LocalRow[],
  transactions: LocalRow[],
  accounts: LocalRow[],
): Map<string, string> {
  const saleOf = new Map(payments.map((payment) => [asString(payment.id), asString(payment.saleId)]));
  const accountType = new Map(accounts.map((row) => [asString(row.id), asString(row.type)]));
  const accountOf = new Map(
    transactions.map((row) => [
      asString(row.id),
      { accountId: asString(row.accountId), type: accountType.get(asString(row.accountId)) ?? "" },
    ]),
  );
  const links = new Map<string, string>();
  for (const entry of entries) {
    const id = asString(entry.id);
    const sourceType = asString(entry.sourceType);
    const sourceId = asString(entry.sourceId);
    let href: string | null = null;
    switch (sourceType) {
      case "finance_sale":
        href = `/finance/sales/${sourceId}`;
        break;
      case "sale_payment": {
        const saleId = saleOf.get(sourceId);
        href = saleId ? `/finance/sales/${saleId}` : null;
        break;
      }
      case "chemical_sale":
        href = `/chemicals/sales/${sourceId}`;
        break;
      case "expense":
        href = `/finance/expenses/${sourceId}`;
        break;
      case "debt_transaction": {
        const account = accountOf.get(sourceId);
        href = account
          ? account.type === "MINER"
            ? `/finance/miner-advances/${account.accountId}`
            : `/finance/debts/${account.accountId}`
          : null;
        break;
      }
      case "salary_advance":
        href = `/finance/salary-advances/${sourceId}`;
        break;
      case "payroll_run":
        href = `/finance/payroll/${sourceId}`;
        break;
      case "supplier_invoice":
        href = `/procurement/invoices/${sourceId}`;
        break;
      case "gold_purchase":
        href = `/gold/purchases/${sourceId}`;
        break;
      case "gold_sale":
        href = `/gold/sales/${sourceId}`;
        break;
      default:
        href = null;
    }
    if (href) links.set(id, href);
  }
  return links;
}

export function buildLedgerRows(
  entries: LocalRow[],
  links: Map<string, string>,
  users: LocalRow[] = [],
): LedgerRow[] {
  const usersById = new Map(users.map((row) => [asString(row.id), row]));
  return entries
    .map((entry) => {
      const creator = usersById.get(asString(entry.createdById));
      return {
        id: asString(entry.id),
        seq: typeof entry.seq === "number" ? Number(entry.seq) : null,
        entryDate: asString(entry.entryDate).slice(0, 10),
        direction: asString(entry.direction) || "INFLOW",
        category: asString(entry.category) || "OTHER",
        description: asString(entry.description),
        amount: String(asNumber(entry.amount)),
        creatorName: creator ? asString(creator.fullName) || null : null,
        href: links.get(asString(entry.id)) ?? null,
      };
    })
    .sort((a, b) =>
      a.entryDate === b.entryDate ? (b.seq ?? 0) - (a.seq ?? 0) : a.entryDate < b.entryDate ? 1 : -1,
    );
}

export function filterLedgerRows(
  rows: LedgerRow[],
  filters: { direction: string; category: string },
): LedgerRow[] {
  return rows.filter(
    (row) =>
      (!filters.direction || row.direction === filters.direction) &&
      (!filters.category || row.category === filters.category),
  );
}

/** Invoice approvals are non-cash; collections are the actual inflow. */
export function ledgerMovement(rows: LedgerRow[], entries: LocalRow[]) {
  const cash = new Set(
    entries
      .filter((entry) => !["finance_sale", "chemical_sale"].includes(asString(entry.sourceType)))
      .map((entry) => asString(entry.id)),
  );
  const movement = rows
    .filter((row) => cash.has(row.id))
    .reduce(
      (acc, row) => {
        if (row.direction === "INFLOW") acc.inflow += Number(row.amount) || 0;
        else acc.outflow += Number(row.amount) || 0;
        return acc;
      },
      { inflow: 0, outflow: 0 },
    );
  return { inflow: round2(movement.inflow), outflow: round2(movement.outflow) };
}

export function TransactionsView({
  t,
  localeKey,
  initialRows,
  initialTotal,
  initialPage,
  filters: initialFilters,
  initialMovement,
  printMode,
}: {
  t: Dictionary;
  localeKey: string;
  initialRows: LedgerRow[];
  initialTotal: number;
  initialPage: number;
  filters: { direction: string; category: string };
  initialMovement: { inflow: number; outflow: number } | null;
  printMode: boolean;
}) {
  const [filters, setFilters] = useState(initialFilters);
  const [rows, setRows] = useState(initialRows);
  const total = initialTotal;
  const [page, setPage] = useState(initialPage);
  const [local, setLocal] = useState(false);
  const [movement, setMovement] = useState(initialMovement);

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    let cancelled = false;
    void (async () => {
      try {
        const entries = await bridge.listRecords({ resource: "FinanceLedgerEntry", limit: 20000 });
        // The ledger is a super-administrator view; without its rows the
        // server-rendered register stays on screen.
        if (cancelled || entries.length === 0) return;
        const [payments, transactions, accounts, users] = await Promise.all([
          bridge.listRecords({ resource: "SalePayment", limit: 20000 }),
          bridge.listRecords({ resource: "DebtTransaction", limit: 20000 }),
          bridge.listRecords({ resource: "DebtorAccount", limit: 5000 }),
          bridge.listRecords({ resource: "User", limit: 2000 }),
        ]);
        if (cancelled) return;
        const links = buildSourceLinks(entries, payments, transactions, accounts);
        const localRows = buildLedgerRows(entries, links, users);
        setRows(localRows);
        setMovement(ledgerMovement(localRows, entries));
        setLocal(true);
      } catch {
        // Keep the server-rendered ledger if the local profile is closed.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(() => (local ? filterLedgerRows(rows, filters) : rows), [rows, filters, local]);
  const shownTotal = local ? filtered.length : total;
  const totalPages = Math.max(1, Math.ceil(shownTotal / PAGE_SIZE));
  const current = Math.min(page, totalPages);
  // A printed ledger is the whole filtered register, not one screen of it.
  const visible = local
    ? printMode
      ? filtered
      : filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE)
    : rows;

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPrintHeader
        title={t.finance.ledger.title}
        filters={[
          ...(filters.direction
            ? [`${t.finance.ledger.direction}: ${t.finance.ledger.directions[filters.direction as keyof typeof t.finance.ledger.directions] ?? filters.direction}`]
            : []),
          ...(filters.category
            ? [`${t.finance.ledger.category}: ${t.finance.ledger.categories[filters.category as keyof typeof t.finance.ledger.categories] ?? filters.category}`]
            : []),
        ]}
      />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.finance.eyebrow}
          title={t.finance.ledger.title}
          description={t.finance.ledger.body}
          backHref="/finance"
          backLabel={t.finance.back}
          actions={<PrintReportButton label={t.common.print} />}
        />
      </div>

      {movement ? (
        <div className="grid gap-4 sm:grid-cols-3">
          <section className="card p-4 sm:p-5">
            <p className="text-[12px] font-medium text-muted">{t.finance.ledger.inflows}</p>
            <p className="mt-1.5 text-[20px] font-bold leading-none text-success">{formatTzs(movement.inflow)}</p>
          </section>
          <section className="card p-4 sm:p-5">
            <p className="text-[12px] font-medium text-muted">{t.finance.ledger.outflows}</p>
            <p className="mt-1.5 text-[20px] font-bold leading-none text-danger">{formatTzs(movement.outflow)}</p>
          </section>
          <section className="card p-4 sm:p-5">
            <p className="text-[12px] font-medium text-muted">{t.finance.ledger.net}</p>
            <p
              className={`mt-1.5 text-[20px] font-bold leading-none ${
                movement.inflow - movement.outflow >= 0 ? "text-navy" : "text-danger"
              }`}
            >
              {formatTzs(movement.inflow - movement.outflow)}
            </p>
          </section>
        </div>
      ) : null}

      <form
        method="get"
        className="card print-hidden flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5"
        onSubmit={(event) => {
          if (!local) return;
          event.preventDefault();
        }}
      >
        <Select
          name="direction"
          defaultValue={filters.direction}
          className="sm:w-44"
          aria-label={t.finance.ledger.direction}
          onChange={(event) => {
            if (!local) return;
            const value = event.currentTarget.value;
            setFilters((current) => ({ ...current, direction: value }));
            setPage(1);
          }}
        >
          <option value="">{t.finance.common.all}</option>
          {DIRECTIONS.map((direction) => (
            <option key={direction} value={direction}>
              {t.finance.ledger.directions[direction]}
            </option>
          ))}
        </Select>
        <Select
          name="category"
          defaultValue={filters.category}
          className="sm:w-56"
          aria-label={t.finance.ledger.category}
          onChange={(event) => {
            if (!local) return;
            const value = event.currentTarget.value;
            setFilters((current) => ({ ...current, category: value }));
            setPage(1);
          }}
        >
          <option value="">{t.finance.common.all}</option>
          {CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {t.finance.ledger.categories[category]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/finance/transactions" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{shownTotal}</span> {t.finance.ledger.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {visible.length === 0 ? (
          <EmptyState icon={BookOpen} title={t.finance.ledger.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[1040px]">
                <thead>
                  <tr>
                    <Th>{t.finance.ledger.number}</Th>
                    <Th>{t.finance.ledger.date}</Th>
                    <Th>{t.finance.ledger.description}</Th>
                    <Th>{t.finance.ledger.category}</Th>
                    <Th>{t.finance.common.recorded}</Th>
                    <Th>{t.finance.ledger.direction}</Th>
                    <Th align="right">{t.finance.ledger.amount}</Th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((row) => (
                    <Tr key={row.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        {row.seq === null ? "—" : ledgerNumber(row.seq)}
                      </Td>
                      <Td className="whitespace-nowrap text-muted">
                        {row.entryDate ? formatDay(new Date(`${row.entryDate}T00:00:00.000Z`), localeKey) : "—"}
                      </Td>
                      <Td className="max-w-[280px]">
                        {row.href ? (
                          <Link
                            href={row.href}
                            className="truncate font-medium text-navy hover:text-orange-700 hover:underline"
                          >
                            {row.description}
                          </Link>
                        ) : (
                          <span className="text-ink">{row.description}</span>
                        )}
                      </Td>
                      <Td>
                        <Badge tone="neutral">
                          {t.finance.ledger.categories[row.category as keyof typeof t.finance.ledger.categories] ??
                            row.category}
                        </Badge>
                      </Td>
                      <Td className="text-muted">{row.creatorName ?? "—"}</Td>
                      <Td>
                        <Badge tone={row.direction === "INFLOW" ? "success" : "danger"} dot>
                          {t.finance.ledger.directions[row.direction as keyof typeof t.finance.ledger.directions] ??
                            row.direction}
                        </Badge>
                      </Td>
                      <Td
                        align="right"
                        className={row.direction === "INFLOW" ? "font-semibold text-success" : "font-semibold text-danger"}
                      >
                        {row.direction === "INFLOW" ? "+" : "−"}
                        {formatTzs(Number(row.amount))}
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {visible.map((row) => (
                <li key={row.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      {row.href ? (
                        <Link href={row.href} className="truncate text-[13px] font-semibold text-navy">
                          {row.description}
                        </Link>
                      ) : (
                        <p className="truncate text-[13px] font-semibold text-ink">{row.description}</p>
                      )}
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {row.seq === null ? "—" : ledgerNumber(row.seq)} ·{" "}
                        {row.entryDate ? formatDay(new Date(`${row.entryDate}T00:00:00.000Z`), localeKey) : "—"}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 text-[12.5px] font-bold tabular-nums ${
                        row.direction === "INFLOW" ? "text-success" : "text-danger"
                      }`}
                    >
                      {row.direction === "INFLOW" ? "+" : "−"}
                      {formatTzs(Number(row.amount))}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <Badge tone="neutral">
                      {t.finance.ledger.categories[row.category as keyof typeof t.finance.ledger.categories] ??
                        row.category}
                    </Badge>
                    <span className="text-[11px] text-muted">
                      {t.finance.ledger.directions[row.direction as keyof typeof t.finance.ledger.directions] ??
                        row.direction}
                    </span>
                  </div>
                </li>
              ))}
            </ul>

            <div className="print-hidden">
              {local ? (
                <nav className="flex items-center justify-between gap-3 border-t border-line px-5 py-3.5 sm:px-6" aria-label={t.finance.ledger.title}>
                  <button
                    type="button"
                    className={buttonClasses({ variant: "secondary", size: "sm" })}
                    onClick={() => setPage((value) => Math.max(1, value - 1))}
                    disabled={current <= 1}
                  >
                    {t.common.previous}
                  </button>
                  <span className="text-[12px] text-muted">{current} / {totalPages}</span>
                  <button
                    type="button"
                    className={buttonClasses({ variant: "secondary", size: "sm" })}
                    onClick={() => setPage((value) => Math.min(totalPages, value + 1))}
                    disabled={current >= totalPages}
                  >
                    {t.common.next}
                  </button>
                </nav>
              ) : (
                <Pagination
                  page={initialPage}
                  totalPages={totalPages}
                  basePath="/finance/transactions"
                  params={{ direction: filters.direction || undefined, category: filters.category || undefined }}
                  previousLabel={t.common.previous}
                  nextLabel={t.common.next}
                />
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
