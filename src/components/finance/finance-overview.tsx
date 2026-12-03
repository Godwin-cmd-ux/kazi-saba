"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BadgeDollarSign,
  Banknote,
  CircleDollarSign,
  FileText,
  Landmark,
  ReceiptText,
  ShieldCheck,
  Users,
  Wallet,
} from "lucide-react";
import type { Dictionary } from "@/i18n";
import { PageHeader } from "@/components/ui/page-header";
import { StatCard } from "@/components/ui/stat-card";
import { BarChart } from "@/components/ui/bar-chart";
import { ColumnChart, DonutChart, type ChartTone } from "@/components/ui/charts";
import { buttonClasses } from "@/components/ui/button";
import { formatDay, formatTzs } from "@/lib/hr/format";
import { expenseNumber, invoiceNumber, ledgerNumber } from "@/lib/finance/format";
import { recentDayBuckets, seriesStart, sumByDay } from "@/lib/charts";
import { desktopBridge } from "@/lib/desktop/bridge";

type Row = Record<string, unknown>;

export type OverviewLedgerRow = {
  id: string;
  seq: number | null;
  description: string;
  direction: string;
  amount: number;
};

export type FinanceOverviewData = {
  pending: { sales: number; expenses: number; debts: number; salaryAdvances: number; payroll: number };
  recentSales: Array<{
    id: string;
    seq: number | null;
    saleDate: string;
    customerName: string;
    total: number;
    paidAmount: number;
  }>;
  recentExpenses: Array<{
    id: string;
    seq: number | null;
    expenseDate: string;
    payee: string;
    category: string;
    amount: number;
  }>;
  management: null | {
    revenue: number;
    expenses: number;
    collections: number;
    outstandingDebts: number;
    minerAdvances: number;
    salaryOutstanding: number;
    payrollDue: number;
    debtMix: Array<{ label: string; value: number; tone: ChartTone }>;
    collectionTrend: Array<{ label: string; value: number }>;
    ageingItems: Array<{ label: string; value: number }>;
    recentLedger: OverviewLedgerRow[];
  };
};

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

function ageBucket(days: number): number {
  if (days <= 0) return 0;
  if (days <= 30) return 1;
  if (days <= 60) return 2;
  if (days <= 90) return 3;
  return 4;
}

/** Whether the server-rendered overview carries any figure worth keeping. */
function hasServerFigures(data: FinanceOverviewData): boolean {
  const pending =
    data.pending.sales +
    data.pending.expenses +
    data.pending.debts +
    data.pending.salaryAdvances +
    data.pending.payroll;
  if (pending > 0 || data.recentSales.length > 0 || data.recentExpenses.length > 0) return true;
  const management = data.management;
  if (!management) return false;
  return (
    management.revenue > 0.005 ||
    management.expenses > 0.005 ||
    management.collections > 0.005 ||
    management.outstandingDebts > 0.005 ||
    management.minerAdvances > 0.005 ||
    management.salaryOutstanding > 0.005 ||
    management.payrollDue > 0.005 ||
    management.recentLedger.length > 0 ||
    management.collectionTrend.some((row) => row.value > 0.005) ||
    management.ageingItems.some((row) => row.value > 0)
  );
}

function sortDesc(rows: Row[], dateKey: string, createdKey = "createdAt"): Row[] {
  return [...rows].sort((a, b) => {
    const aDate = asString(a[dateKey]).slice(0, 10);
    const bDate = asString(b[dateKey]).slice(0, 10);
    if (aDate === bDate) return asString(b[createdKey]).localeCompare(asString(a[createdKey]));
    return aDate < bDate ? 1 : -1;
  });
}

/**
 * Rebuilds the overview from the local snapshot with the same rules the page
 * uses: posted invoices are revenue, approved and paid expenses are cost,
 * posted invoice payments plus approved repayments are collections, and an
 * advance only carries a balance once it has been paid.
 */
export function buildOverview(
  t: Dictionary,
  localeKey: string,
  tables: {
    sales: Row[];
    salePayments: Row[];
    expenses: Row[];
    debtAccounts: Row[];
    debtTransactions: Row[];
    salaryAdvances: Row[];
    advanceRecoveries: Row[];
    payrollRuns: Row[];
    payrollItems: Row[];
    ledger: Row[];
  },
  showManagement: boolean,
): FinanceOverviewData {
  const pending = {
    sales: tables.sales.filter((row) => asString(row.status) === "SUBMITTED").length,
    expenses: tables.expenses.filter((row) => asString(row.status) === "SUBMITTED").length,
    debts: tables.debtTransactions.filter((row) => asString(row.status) === "PENDING").length,
    salaryAdvances: tables.salaryAdvances.filter((row) => asString(row.status) === "PENDING").length,
    payroll: tables.payrollRuns.filter((row) => ["SUBMITTED", "APPROVED"].includes(asString(row.status))).length,
  };

  const recentSales = sortDesc(tables.sales, "saleDate").slice(0, 5).map((row) => ({
    id: asString(row.id),
    seq: typeof row.seq === "number" ? Number(row.seq) : null,
    saleDate: asString(row.saleDate).slice(0, 10),
    customerName: asString(row.customerName),
    total: asNumber(row.total),
    paidAmount: asNumber(row.paidAmount),
  }));

  const recentExpenses = sortDesc(tables.expenses, "expenseDate").slice(0, 5).map((row) => ({
    id: asString(row.id),
    seq: typeof row.seq === "number" ? Number(row.seq) : null,
    expenseDate: asString(row.expenseDate).slice(0, 10),
    payee: asString(row.payee),
    category: asString(row.category),
    amount: asNumber(row.amount),
  }));

  if (!showManagement) {
    return { pending, recentSales, recentExpenses, management: null };
  }

  const revenue = round2(
    tables.sales
      .filter((row) => asString(row.status) === "POSTED")
      .reduce((sum, row) => sum + asNumber(row.total), 0),
  );
  const expenses = round2(
    tables.expenses
      .filter((row) => ["APPROVED", "PAID"].includes(asString(row.status)))
      .reduce((sum, row) => sum + asNumber(row.amount), 0),
  );
  const saleCollections = tables.salePayments
    .filter((row) => asString(row.status) === "POSTED")
    .reduce((sum, row) => sum + asNumber(row.amount), 0);
  const debtCollections = tables.debtTransactions
    .filter((row) => asString(row.status) === "APPROVED" && asString(row.type) === "REPAYMENT")
    .reduce((sum, row) => sum + asNumber(row.amount), 0);
  const collections = round2(saleCollections + debtCollections);

  const balances = new Map<string, number>();
  const oldest = new Map<string, string>();
  for (const row of tables.debtTransactions) {
    const accountId = asString(row.accountId);
    if (!accountId || asString(row.status) !== "APPROVED") continue;
    const effect = ["ADVANCE", "CHARGE"].includes(asString(row.type)) ? 1 : ["REPAYMENT", "CREDIT"].includes(asString(row.type)) ? -1 : 0;
    balances.set(accountId, (balances.get(accountId) ?? 0) + effect * asNumber(row.amount));
    if (["ADVANCE", "CHARGE"].includes(asString(row.type))) {
      const date = asString(row.transactionDate).slice(0, 10);
      const previous = oldest.get(accountId);
      if (!previous || date < previous) oldest.set(accountId, date);
    }
  }

  let outstandingDebts = 0;
  let minerAdvances = 0;
  const ageing = [0, 0, 0, 0, 0];
  const today = Date.now();
  for (const account of tables.debtAccounts) {
    if (account.isActive === false) continue;
    const id = asString(account.id);
    const balance = balances.get(id) ?? 0;
    if (balance <= 0.005) continue;
    outstandingDebts += balance;
    if (asString(account.type) === "MINER") minerAdvances += balance;
    const first = oldest.get(id);
    const days = first ? Math.floor((today - Date.parse(`${first}T00:00:00.000Z`)) / 86_400_000) : 0;
    ageing[ageBucket(days)] += 1;
  }

  // Recoveries count only once their payroll run is posted, matching
  // salaryAdvanceBalances on the server.
  const postedRuns = new Set(
    tables.payrollRuns
      .filter((row) => asString(row.status) === "POSTED")
      .map((row) => asString(row.id)),
  );
  const postedItems = new Set(
    tables.payrollItems
      .filter((row) => postedRuns.has(asString(row.runId)))
      .map((row) => asString(row.id)),
  );
  const recovered = new Map<string, number>();
  for (const row of tables.advanceRecoveries) {
    if (!postedItems.has(asString(row.payrollItemId))) continue;
    const advanceId = asString(row.advanceId);
    recovered.set(advanceId, (recovered.get(advanceId) ?? 0) + asNumber(row.amount));
  }
  const salaryOutstanding = round2(
    tables.salaryAdvances
      .filter((row) => ["PAID", "CLOSED"].includes(asString(row.status)))
      .reduce((sum, row) => sum + Math.max(0, asNumber(row.amount) - (recovered.get(asString(row.id)) ?? 0)), 0),
  );

  const approvedRuns = new Set(
    tables.payrollRuns.filter((row) => asString(row.status) === "APPROVED").map((row) => asString(row.id)),
  );
  const payrollDue = round2(
    tables.payrollItems
      .filter((row) => approvedRuns.has(asString(row.runId)))
      .reduce((sum, row) => sum + asNumber(row.netSalary), 0),
  );

  const buckets = recentDayBuckets(7, localeKey);
  const start = seriesStart(buckets).toISOString().slice(0, 10);
  const collectionRows = [
    ...tables.salePayments
      .filter((row) => asString(row.status) === "POSTED" && asString(row.paidAt).slice(0, 10) >= start)
      .map((row) => ({ date: asString(row.paidAt).slice(0, 10), amount: asNumber(row.amount) })),
    ...tables.debtTransactions
      .filter(
        (row) =>
          asString(row.status) === "APPROVED" &&
          asString(row.type) === "REPAYMENT" &&
          asString(row.transactionDate).slice(0, 10) >= start,
      )
      .map((row) => ({ date: asString(row.transactionDate).slice(0, 10), amount: asNumber(row.amount) })),
  ];
  const byDay = sumByDay(
    collectionRows,
    (row) => new Date(`${row.date}T00:00:00.000Z`),
    (row) => row.amount,
    buckets,
  );
  const collectionTrend = buckets.map((bucket, index) => ({ label: bucket.label, value: byDay[index] }));

  const ageingLabels = [
    t.finance.overview.current,
    t.finance.overview.days30,
    t.finance.overview.days60,
    t.finance.overview.days90,
    t.finance.overview.days90plus,
  ];

  return {
    pending,
    recentSales,
    recentExpenses,
    management: {
      revenue,
      expenses,
      collections,
      outstandingDebts: round2(outstandingDebts),
      minerAdvances: round2(minerAdvances),
      salaryOutstanding,
      payrollDue,
      debtMix: [
        { label: t.finance.overview.debtMixMiner, value: round2(minerAdvances), tone: "orange" },
        {
          label: t.finance.overview.debtMixOthers,
          value: round2(Math.max(0, outstandingDebts - minerAdvances)),
          tone: "navy",
        },
      ],
      collectionTrend,
      ageingItems: ageingLabels.map((label, index) => ({ label, value: ageing[index] })),
      recentLedger: [...tables.ledger]
        .sort((a, b) => asString(b.createdAt).localeCompare(asString(a.createdAt)))
        .slice(0, 6)
        .map((row) => ({
          id: asString(row.id),
          seq: typeof row.seq === "number" ? Number(row.seq) : null,
          description: asString(row.description),
          direction: asString(row.direction) || "INFLOW",
          amount: asNumber(row.amount),
        })),
    },
  };
}

export function FinanceOverviewView({
  t,
  localeKey,
  data: serverData,
  can,
}: {
  t: Dictionary;
  localeKey: string;
  data: FinanceOverviewData;
  can: {
    createSale: boolean;
    createExpense: boolean;
    createMinerAdvance: boolean;
    createSalaryAdvance: boolean;
    createPayroll: boolean;
    manageDebts: boolean;
  };
}) {
  const [data, setData] = useState(serverData);

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    // An empty local mirror (a profile whose snapshot has not arrived yet)
    // must not replace the server's figures with zeros, so the page keeps the
    // server rows and looks again until the mirror fills.
    const keepServerRows = hasServerFigures(serverData);
    let cancelled = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      try {
        const [
          sales,
          salePayments,
          expenses,
          debtAccounts,
          debtTransactions,
          salaryAdvances,
          advanceRecoveries,
          payrollRuns,
          payrollItems,
          ledger,
        ] = await Promise.all([
          bridge.listRecords({ resource: "FinanceSale", limit: 20000 }),
          bridge.listRecords({ resource: "SalePayment", limit: 20000 }),
          bridge.listRecords({ resource: "Expense", limit: 20000 }),
          bridge.listRecords({ resource: "DebtorAccount", limit: 5000 }),
          bridge.listRecords({ resource: "DebtTransaction", limit: 20000 }),
          bridge.listRecords({ resource: "SalaryAdvance", limit: 5000 }),
          bridge.listRecords({ resource: "SalaryAdvanceRecovery", limit: 20000 }),
          bridge.listRecords({ resource: "PayrollRun", limit: 500 }),
          bridge.listRecords({ resource: "PayrollItem", limit: 20000 }),
          bridge.listRecords({ resource: "FinanceLedgerEntry", limit: 200 }),
        ]);
        if (cancelled) return;
        const tables = {
          sales,
          salePayments,
          expenses,
          debtAccounts,
          debtTransactions,
          salaryAdvances,
          advanceRecoveries,
          payrollRuns,
          payrollItems,
          ledger,
        };
        const localRows = Object.values(tables).reduce((sum, rows) => sum + rows.length, 0);
        if (localRows === 0 && keepServerRows) {
          attempts += 1;
          if (attempts < 100) timer = setTimeout(() => void load(), 3000);
          return;
        }
        setData(buildOverview(t, localeKey, tables, serverData.management !== null));
      } catch {
        // The server-rendered overview stays visible if the local profile is closed.
      }
    };

    void load();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [t, localeKey, serverData]);

  const management = data.management;
  const pendingTotal =
    data.pending.sales + data.pending.expenses + data.pending.debts + data.pending.salaryAdvances + data.pending.payroll;
  const compactAmount = useMemo(
    () => new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }),
    [],
  );

  const quickActions = [
    { href: "/finance/sales/new", label: t.finance.sales.new, icon: FileText, allowed: can.createSale },
    { href: "/finance/expenses/new", label: t.finance.expenses.new, icon: ReceiptText, allowed: can.createExpense },
    {
      href: "/finance/miner-advances/new",
      label: t.finance.minerAdvances.new,
      icon: Users,
      allowed: can.createMinerAdvance,
    },
    {
      href: "/finance/salary-advances/new",
      label: t.finance.salaryAdvances.new,
      icon: Banknote,
      allowed: can.createSalaryAdvance,
    },
    { href: "/finance/payroll/new", label: t.finance.payroll.new, icon: Wallet, allowed: can.createPayroll },
    { href: "/finance/debts/new", label: t.finance.debts.newAccount, icon: BadgeDollarSign, allowed: can.manageDebts },
  ].filter((action) => action.allowed);

  const attention = [
    { label: t.finance.overview.pendingSales, value: data.pending.sales, href: "/finance/sales?status=SUBMITTED" },
    { label: t.finance.overview.pendingExpenses, value: data.pending.expenses, href: "/finance/expenses?status=SUBMITTED" },
    { label: t.finance.overview.pendingDebts, value: data.pending.debts, href: "/finance/debts" },
    {
      label: t.finance.overview.pendingSalaryAdvances,
      value: data.pending.salaryAdvances,
      href: "/finance/salary-advances?status=PENDING",
    },
    { label: t.finance.overview.pendingPayroll, value: data.pending.payroll, href: "/finance/payroll" },
  ];

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader
        eyebrow={t.finance.eyebrow}
        title={t.finance.title}
        description={t.finance.body}
        actions={
          can.createSale ? (
            <Link href="/finance/sales/new" className={buttonClasses({ variant: "navy" })}>
              <FileText className="h-4 w-4" aria-hidden />
              {t.finance.sales.new}
            </Link>
          ) : null
        }
      />

      <div className={`grid gap-4 sm:grid-cols-2 ${management ? "xl:grid-cols-4" : ""}`}>
        {management ? (
          <>
            <StatCard icon={CircleDollarSign} label={t.finance.kpis.revenue} value={formatTzs(management.revenue)} tone="success" hint={t.finance.kpis.revenueHint} href="/finance/sales" />
            <StatCard icon={ReceiptText} label={t.finance.kpis.expenses} value={formatTzs(management.expenses)} tone="orange" hint={t.finance.kpis.expensesHint} href="/finance/expenses" />
            <StatCard icon={Banknote} label={t.finance.kpis.collections} value={formatTzs(management.collections)} tone="navy" hint={t.finance.kpis.collectionsHint} href="/finance/transactions" />
            <StatCard icon={BadgeDollarSign} label={t.finance.kpis.outstandingDebts} value={formatTzs(management.outstandingDebts)} tone={management.outstandingDebts > 0.005 ? "danger" : "success"} hint={t.finance.kpis.outstandingDebtsHint} href="/finance/debts" />
            <StatCard icon={Users} label={t.finance.kpis.minerAdvances} value={formatTzs(management.minerAdvances)} tone={management.minerAdvances > 0.005 ? "danger" : "success"} hint={t.finance.kpis.minerAdvancesHint} href="/finance/miner-advances" />
            <StatCard icon={Banknote} label={t.finance.kpis.salaryAdvances} value={formatTzs(management.salaryOutstanding)} tone={management.salaryOutstanding > 0.005 ? "danger" : "success"} hint={t.finance.kpis.salaryAdvancesHint} href="/finance/salary-advances" />
            <StatCard icon={Wallet} label={t.finance.kpis.payrollDue} value={formatTzs(management.payrollDue)} tone="navy" hint={t.finance.kpis.payrollDueHint} href="/finance/payroll" />
          </>
        ) : null}
        <StatCard
          icon={ShieldCheck}
          label={t.finance.kpis.pendingApprovals}
          value={pendingTotal}
          tone={pendingTotal > 0 ? "orange" : "success"}
          hint={t.finance.kpis.pendingApprovalsHint}
          href="/finance/sales?status=SUBMITTED"
        />
      </div>

      {management ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.finance.overview.debtMixTitle}</h2>
              <p className="mt-0.5 text-[12px] leading-5 text-muted">{t.finance.overview.debtMixBody}</p>
            </div>
            <DonutChart
              items={management.debtMix}
              emptyLabel={t.finance.overview.debtMixEmpty}
              centerValue={compactAmount.format(management.outstandingDebts)}
              centerLabel="TZS"
              valueFormatter={formatTzs}
            />
          </section>
          <section className="card lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="section-title">{t.finance.overview.collectionsTrendTitle}</h2>
                <p className="mt-0.5 text-[12px] leading-5 text-muted">{t.finance.overview.collectionsTrendBody}</p>
              </div>
              <Link href="/finance/transactions" className="text-[12.5px] font-semibold text-orange-700 underline-offset-4 hover:underline">
                {t.common.viewAll}
              </Link>
            </div>
            <ColumnChart
              items={management.collectionTrend}
              emptyLabel={t.finance.overview.collectionsTrendEmpty}
              valueFormatter={(value) =>
                new Intl.NumberFormat(localeKey, { notation: "compact", maximumFractionDigits: 1 }).format(value)
              }
            />
          </section>
        </div>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.finance.overview.recentSales}</h2>
              <Link href="/finance/sales" className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-orange-700 underline-offset-4 hover:underline">
                {t.common.viewAll}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </div>
            {data.recentSales.length === 0 ? (
              <p className="px-5 py-8 text-center text-[12.5px] text-muted">{t.finance.overview.recentSalesEmpty}</p>
            ) : (
              <ul className="divide-y divide-line px-5 sm:px-6">
                {data.recentSales.map((sale) => {
                  const outstanding = Math.max(0, sale.total - sale.paidAmount);
                  return (
                    <li key={sale.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                      <div className="min-w-0">
                        <Link href={`/finance/sales/${sale.id}`} className="truncate text-[13px] font-semibold text-navy hover:text-orange-700 hover:underline">
                          {sale.customerName}
                        </Link>
                        <p className="mt-0.5 font-mono text-[11px] text-muted">
                          {sale.seq === null ? "—" : invoiceNumber(sale.seq, new Date(`${sale.saleDate}T00:00:00.000Z`))} ·{" "}
                          {sale.saleDate ? formatDay(new Date(`${sale.saleDate}T00:00:00.000Z`), localeKey) : "—"}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[12.5px] font-bold tabular-nums text-navy">{formatTzs(sale.total)}</p>
                        <p className={`text-[11px] ${outstanding > 0.005 ? "font-semibold text-danger" : "text-muted"}`}>
                          {outstanding > 0.005
                            ? `${t.finance.sales.outstanding}: ${formatTzs(outstanding)}`
                            : t.finance.statuses.PAID}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.finance.overview.recentExpenses}</h2>
              <Link href="/finance/expenses" className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-orange-700 underline-offset-4 hover:underline">
                {t.common.viewAll}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </div>
            {data.recentExpenses.length === 0 ? (
              <p className="px-5 py-8 text-center text-[12.5px] text-muted">{t.finance.overview.recentExpensesEmpty}</p>
            ) : (
              <ul className="divide-y divide-line px-5 sm:px-6">
                {data.recentExpenses.map((expense) => (
                  <li key={expense.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div className="min-w-0">
                      <Link href={`/finance/expenses/${expense.id}`} className="truncate text-[13px] font-semibold text-navy hover:text-orange-700 hover:underline">
                        {expense.payee}
                      </Link>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {expense.seq === null ? "—" : expenseNumber(expense.seq, new Date(`${expense.expenseDate}T00:00:00.000Z`))} ·{" "}
                        {t.finance.expenses.categories[expense.category as keyof typeof t.finance.expenses.categories] ??
                          expense.category}
                      </p>
                    </div>
                    <span className="text-[12.5px] font-bold tabular-nums text-navy">{formatTzs(expense.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="space-y-5">
          <section className="card">
            <div className="border-b border-line px-5 py-4">
              <h2 className="section-title">{t.finance.overview.attention}</h2>
            </div>
            {pendingTotal === 0 ? (
              <p className="px-5 py-6 text-center text-[12.5px] text-muted">{t.finance.overview.attentionEmpty}</p>
            ) : (
              <ul className="divide-y divide-line px-5">
                {attention.map((item) => (
                  <li key={item.href + item.label} className="flex items-center justify-between gap-3 py-3">
                    <Link href={item.href} className="text-[12.5px] text-ink hover:text-navy hover:underline">
                      {item.label}
                    </Link>
                    <span className="text-[13px] font-bold tabular-nums text-navy">{item.value}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {management ? (
            <section className="card">
              <div className="border-b border-line px-5 py-4">
                <h2 className="section-title">{t.finance.overview.ageingTitle}</h2>
                <p className="mt-0.5 text-[12px] leading-5 text-muted">{t.finance.overview.ageingBody}</p>
              </div>
              <BarChart items={management.ageingItems} emptyLabel={t.finance.overview.ageingEmpty} />
            </section>
          ) : null}

          {quickActions.length > 0 ? (
            <section className="card">
              <div className="border-b border-line px-5 py-4">
                <h2 className="section-title">{t.finance.quickActions}</h2>
              </div>
              <ul className="divide-y divide-line px-2 py-1">
                {quickActions.map((action) => {
                  const Icon = action.icon;
                  return (
                    <li key={action.href}>
                      <Link href={action.href} className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-[12.5px] font-medium text-ink transition-colors hover:bg-canvas hover:text-navy">
                        <span className="grid h-7 w-7 place-items-center rounded-md bg-canvas text-navy">
                          <Icon className="h-3.5 w-3.5" aria-hidden />
                        </span>
                        {action.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          {management ? (
            <section className="card">
              <div className="flex items-center justify-between border-b border-line px-5 py-4">
                <h2 className="section-title">{t.finance.overview.recentLedger}</h2>
                <Link href="/finance/transactions" className="text-[12px] font-semibold text-orange-700 hover:underline">
                  {t.common.viewAll}
                </Link>
              </div>
              {management.recentLedger.length === 0 ? (
                <p className="px-5 py-6 text-center text-[12.5px] text-muted">{t.finance.overview.ledgerEmpty}</p>
              ) : (
                <ul className="divide-y divide-line px-5">
                  {management.recentLedger.map((entry) => (
                    <li key={entry.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-[12px] font-medium text-ink">{entry.description}</p>
                        <p className="font-mono text-[10.5px] text-muted">
                          {entry.seq === null ? "—" : ledgerNumber(entry.seq)}
                        </p>
                      </div>
                      <span className={`shrink-0 text-[12px] font-bold tabular-nums ${entry.direction === "INFLOW" ? "text-success" : "text-danger"}`}>
                        {entry.direction === "INFLOW" ? "+" : "−"}
                        {formatTzs(entry.amount)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : null}

          <section className="card card-pad">
            <div className="flex items-start gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-navy-100/70 text-navy">
                <Landmark className="h-[18px] w-[18px]" aria-hidden />
              </span>
              <div>
                <h2 className="text-[13.5px] font-semibold text-navy">{t.finance.overview.controlsTitle}</h2>
                <p className="mt-1 text-[12px] leading-5 text-muted">{t.finance.overview.controlsBody}</p>
              </div>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
