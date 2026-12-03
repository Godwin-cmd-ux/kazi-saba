"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Users } from "lucide-react";
import type { Dictionary } from "@/i18n";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { FlashToast } from "@/components/ui/flash-toast";
import { buttonClasses } from "@/components/ui/button";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { formatTzs } from "@/lib/hr/format";
import { debtorNumber } from "@/lib/finance/format";
import { desktopBridge } from "@/lib/desktop/bridge";
import { buildLocalRows, type DebtAccountRow } from "./debts-view";

export function MinerAdvancesView({
  t,
  initialAccounts,
  canCreate,
  savedDeleted,
}: {
  t: Dictionary;
  initialAccounts: DebtAccountRow[];
  canCreate: boolean;
  savedDeleted: boolean;
}) {
  const [rows, setRows] = useState(initialAccounts);

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    // The same fallback as the debt register: an account created on this
    // machine is only in the local mirror, so the page reads it there and
    // keeps the server rows until the mirror has rows to show.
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
        const localRows = buildLocalRows(accounts, transactions).filter(
          (account) => account.type === "MINER",
        );
        if (localRows.length === 0 && keepServerRows) {
          attempts += 1;
          if (attempts < 100) timer = setTimeout(() => void load(), 3000);
          return;
        }
        setRows(localRows);
      } catch {
        // The server-rendered register stays visible if the local profile is closed.
      }
    };

    void load();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [initialAccounts.length]);

  const totalOutstanding = useMemo(
    () => rows.reduce((sum, account) => sum + Math.max(0, Number(account.balance) || 0), 0),
    [rows],
  );

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPrintHeader title={t.finance.minerAdvances.title} />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.finance.eyebrow}
          title={t.finance.minerAdvances.title}
          description={t.finance.minerAdvances.body}
          backHref="/finance"
          backLabel={t.finance.back}
          actions={
            <>
              <PrintReportButton label={t.common.print} />
              {canCreate ? (
                <Link href="/finance/miner-advances/new" className={buttonClasses()}>
                  <Plus className="h-4 w-4" aria-hidden />
                  {t.finance.minerAdvances.new}
                </Link>
              ) : null}
            </>
          }
        />
      </div>

      {savedDeleted ? <FlashToast>{t.finance.saved.debtorDeleted}</FlashToast> : null}

      <section className="card">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6">
          <div>
            <p className="text-[12px] font-medium text-muted">{t.finance.minerAdvances.outstandingLabel}</p>
            <p
              className={`mt-1 text-[22px] font-bold leading-none ${
                totalOutstanding > 0.005 ? "text-danger" : "text-navy"
              }`}
            >
              {formatTzs(totalOutstanding)}
            </p>
          </div>
          <Badge tone="navy">
            {rows.length} {t.finance.minerAdvances.title}
          </Badge>
        </div>
      </section>

      <section className="card overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState icon={Users} title={t.finance.minerAdvances.noAccounts} />
        ) : (
          <div className="hidden md:block print:block">
            <Table minWidth="min-w-[820px]">
              <thead>
                <tr>
                  <Th>{t.finance.debts.accountNumber}</Th>
                  <Th>{t.finance.minerAdvances.accountName}</Th>
                  <Th>{t.finance.debts.phone}</Th>
                  <Th align="right">{t.finance.debts.transactionsTitle}</Th>
                  <Th align="right">{t.finance.minerAdvances.outstandingLabel}</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((account) => {
                  const balance = Math.max(0, Number(account.balance) || 0);
                  return (
                    <Tr key={account.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link
                          href={`/finance/miner-advances/${account.id}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {account.seq !== null ? debtorNumber(account.seq) : "—"}
                        </Link>
                      </Td>
                      <Td>
                        <Link
                          href={`/finance/miner-advances/${account.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {account.name}
                        </Link>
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
        )}
        {rows.length > 0 ? (
          <ul className="divide-y divide-line md:hidden print:hidden">
            {rows.map((account) => {
              const balance = Math.max(0, Number(account.balance) || 0);
              return (
                <li key={account.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/finance/miner-advances/${account.id}`}
                        className="truncate text-[13.5px] font-semibold text-navy"
                      >
                        {account.name}
                      </Link>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {account.seq !== null ? debtorNumber(account.seq) : "—"}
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
                  <p className="mt-1.5 text-[11.5px] text-muted">
                    {account.transactionCount} · {t.finance.debts.transactionsTitle}
                  </p>
                </li>
              );
            })}
          </ul>
        ) : null}
      </section>
    </div>
  );
}
