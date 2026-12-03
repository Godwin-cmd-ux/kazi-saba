"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { BadgeDollarSign, Plus } from "lucide-react";
import type { Dictionary } from "@/i18n";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/field";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { formatTzs } from "@/lib/hr/format";
import { debtorNumber } from "@/lib/finance/format";
import { desktopBridge } from "@/lib/desktop/bridge";

const TYPES = ["MINER", "CUSTOMER", "SUPPLIER", "OTHER"] as const;
const EFFECT: Record<string, number> = { ADVANCE: 1, CHARGE: 1, REPAYMENT: -1, CREDIT: -1 };

export type DebtAccountRow = {
  id: string;
  seq: number | null;
  name: string;
  type: string;
  phone: string | null;
  transactionCount: number;
  balance: string;
};

type LocalRow = Record<string, unknown>;

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function buildLocalRows(accounts: LocalRow[], transactions: LocalRow[]): DebtAccountRow[] {
  const balances = new Map<string, number>();
  const counts = new Map<string, number>();
  for (const row of transactions) {
    const accountId = asString(row.accountId);
    if (!accountId) continue;
    counts.set(accountId, (counts.get(accountId) ?? 0) + 1);
    if (asString(row.status) === "APPROVED") {
      const effect = EFFECT[asString(row.type)] ?? 0;
      balances.set(accountId, (balances.get(accountId) ?? 0) + effect * (Number(row.amount) || 0));
    }
  }
  return accounts.map((row) => {
    const id = asString(row.id);
    return {
      id,
      seq: typeof row.seq === "number" ? row.seq : null,
      name: asString(row.name),
      type: asString(row.type) || "OTHER",
      phone: asString(row.phone) || null,
      transactionCount: counts.get(id) ?? 0,
      balance: String(Math.round((balances.get(id) ?? 0) * 100) / 100),
    };
  });
}

export function applyDebtFilters(rows: DebtAccountRow[], type: string): DebtAccountRow[] {
  return rows
    .filter((row) => !type || row.type === type)
    .sort((a, b) => a.name.localeCompare(b.name));
}

function hrefFor(account: DebtAccountRow): string {
  return account.type === "MINER"
    ? `/finance/miner-advances/${account.id}`
    : `/finance/debts/${account.id}`;
}

export function DebtsView({
  t,
  initialAccounts,
  initialType,
  canManage,
  savedDeleted,
}: {
  t: Dictionary;
  initialAccounts: DebtAccountRow[];
  initialType: string;
  canManage: boolean;
  savedDeleted: boolean;
}) {
  const [typeFilter, setTypeFilter] = useState(initialType);
  const [rows, setRows] = useState(initialAccounts);
  const [local, setLocal] = useState(false);

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    // An empty local mirror (a profile whose snapshot has not arrived yet)
    // must not replace the server's accounts with an empty register, so the
    // server rows stay and the mirror is read again until it fills.
    const keepServerRows = initialAccounts.length > 0;
    let cancelled = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      try {
        const [accounts, transactions] = await Promise.all([
          bridge.listRecords({ resource: "DebtorAccount", limit: 5000 }),
          bridge.listRecords({ resource: "DebtTransaction", limit: 20000 }),
        ]);
        if (cancelled) return;
        const localRows = buildLocalRows(accounts, transactions);
        if (localRows.length === 0 && keepServerRows) {
          attempts += 1;
          if (attempts < 100) timer = setTimeout(() => void load(), 3000);
          return;
        }
        setRows(localRows);
        setLocal(true);
      } catch {
        // The server-rendered data remains visible if the local profile is closed.
      }
    };

    void load();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [initialAccounts.length]);

  const filtered = useMemo(() => (local ? applyDebtFilters(rows, typeFilter) : rows), [
    rows,
    typeFilter,
    local,
  ]);
  const totalOutstanding = filtered.reduce(
    (sum, account) => sum + Math.max(0, Number(account.balance) || 0),
    0,
  );

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPrintHeader
        title={t.finance.debts.title}
        filters={
          typeFilter ? [t.finance.debts.accountTypes[typeFilter as keyof typeof t.finance.debts.accountTypes] ?? typeFilter] : []
        }
      />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.finance.eyebrow}
          title={t.finance.debts.title}
          description={t.finance.debts.body}
          backHref="/finance"
          backLabel={t.finance.back}
          actions={
            <>
              <PrintReportButton label={t.common.print} />
              {canManage ? (
                <Link href="/finance/debts/new" className={buttonClasses()}>
                  <Plus className="h-4 w-4" aria-hidden />
                  {t.finance.debts.newAccount}
                </Link>
              ) : null}
            </>
          }
        />
      </div>

      {savedDeleted ? (
        <p className="card px-4 py-3 text-[12.5px] font-medium text-success">{t.finance.saved.debtorDeleted}</p>
      ) : null}

      <form
        method="get"
        className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5 print-hidden"
        onSubmit={(event) => {
          if (!local) return;
          event.preventDefault();
        }}
      >
        <Select
          name="type"
          defaultValue={typeFilter}
          className="sm:w-56"
          aria-label={t.finance.debts.accountType}
          onChange={(event) => {
            if (!local) return;
            setTypeFilter(event.currentTarget.value);
          }}
        >
          <option value="">{t.finance.common.all}</option>
          {TYPES.map((type) => (
            <option key={type} value={type}>
              {t.finance.debts.accountTypes[type]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/finance/debts" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          {t.finance.debts.totalOutstanding}:{" "}
          <span className={`font-semibold tabular-nums ${totalOutstanding > 0.005 ? "text-danger" : "text-navy"}`}>
            {formatTzs(totalOutstanding)}
          </span>
        </p>
      </form>

      <section className="card overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState icon={BadgeDollarSign} title={t.finance.debts.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[900px]">
                <thead>
                  <tr>
                    <Th>{t.finance.debts.accountNumber}</Th>
                    <Th>{t.finance.debts.accountName}</Th>
                    <Th>{t.finance.debts.accountType}</Th>
                    <Th>{t.finance.debts.phone}</Th>
                    <Th align="right">{t.finance.debts.transactionsTitle}</Th>
                    <Th align="right">{t.finance.common.outstanding}</Th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((account) => {
                    const balance = Math.max(0, Number(account.balance) || 0);
                    const href = hrefFor(account);
                    return (
                      <Tr key={account.id}>
                        <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                          <Link href={href} className="hover:text-orange-700 hover:underline">
                            {account.seq !== null ? debtorNumber(account.seq) : "—"}
                          </Link>
                        </Td>
                        <Td>
                          <Link href={href} className="font-semibold text-navy hover:text-orange-700 hover:underline">
                            {account.name}
                          </Link>
                        </Td>
                        <Td>
                          <Badge tone={account.type === "MINER" ? "orange" : "neutral"}>
                            {t.finance.debts.accountTypes[account.type as keyof typeof t.finance.debts.accountTypes] ??
                              account.type}
                          </Badge>
                        </Td>
                        <Td className="text-muted">{account.phone ?? "—"}</Td>
                        <Td align="right" className="text-muted">
                          {account.transactionCount}
                        </Td>
                        <Td align="right" className={balance > 0.005 ? "font-semibold text-danger" : "text-muted"}>
                          {formatTzs(balance)}
                        </Td>
                      </Tr>
                    );
                  })}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {filtered.map((account) => {
                const balance = Math.max(0, Number(account.balance) || 0);
                return (
                  <li key={account.id} className="px-5 py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Link href={hrefFor(account)} className="truncate text-[13.5px] font-semibold text-navy">
                          {account.name}
                        </Link>
                        <p className="mt-0.5 font-mono text-[11px] text-muted">
                          {account.seq !== null ? debtorNumber(account.seq) : "—"} ·{" "}
                          {t.finance.debts.accountTypes[account.type as keyof typeof t.finance.debts.accountTypes] ??
                            account.type}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 text-[12.5px] font-semibold tabular-nums ${
                          balance > 0.005 ? "text-danger" : "text-muted"
                        }`}
                      >
                        {formatTzs(balance)}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
