import type { Metadata } from "next";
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
import { PageHeader } from "@/components/ui/page-header";
import { StatCard } from "@/components/ui/stat-card";
import { BarChart } from "@/components/ui/bar-chart";
import { ColumnChart, DonutChart, type ChartTone } from "@/components/ui/charts";
import { buttonClasses } from "@/components/ui/button";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { superAdminOnly } from "@/lib/finance/visibility";
import { formatDay, formatTzs } from "@/lib/hr/format";
import {
  debtorBalances,
  salaryAdvanceBalances,
} from "@/lib/finance/ledger";
import {
  expenseNumber,
  invoiceNumber,
  ledgerNumber,
  toAmount,
} from "@/lib/finance/format";
import { recentDayBuckets, seriesStart, sumByDay } from "@/lib/charts";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.finance.title };
}

const AGE_BUCKETS = (days: number) => {
  if (days <= 0) return 0;
  if (days <= 30) return 1;
  if (days <= 60) return 2;
  if (days <= 90) return 3;
  return 4;
};

export default async function FinanceOverviewPage() {
  const [{ t, locale }, user] = await Promise.all([getDictionary(), requireUser()]);
  assertPageAccess(user, [
    "finance.sales.view",
    "finance.expenses.view",
    "finance.payroll.view",
    "finance.debts.view",
    "finance.miner_advances.view",
    "finance.salary_advances.view",
  ]);

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const roleKeys = user.roles.map((role) => role.key);
  const trendBuckets = recentDayBuckets(7, localeKey);
  const trendStart = seriesStart(trendBuckets);

  const [
    pendingSales,
    pendingExpenses,
    pendingDebts,
    pendingSalaryAdvances,
    pendingPayroll,
    recentSales,
    recentExpenses,
    management,
  ] = await Promise.all([
    prisma.financeSale.count({ where: { status: "SUBMITTED" } }),
    prisma.expense.count({ where: { status: "SUBMITTED" } }),
    prisma.debtTransaction.count({ where: { status: "PENDING" } }),
    prisma.salaryAdvance.count({ where: { status: "PENDING" } }),
    prisma.payrollRun.count({ where: { status: { in: ["SUBMITTED", "APPROVED"] } } }),
    prisma.financeSale.findMany({
      orderBy: [{ saleDate: "desc" }, { createdAt: "desc" }],
      take: 5,
    }),
    prisma.expense.findMany({
      orderBy: [{ expenseDate: "desc" }, { createdAt: "desc" }],
      take: 5,
    }),
    superAdminOnly(roleKeys, async () => {
      const [
        revenueAgg,
        expenseAgg,
        saleCollectionAgg,
        debtCollectionAgg,
        debtorAccounts,
        postedAdvances,
        payrollDueAgg,
        recentLedger,
        recentSalePayments,
        recentRepayments,
      ] = await Promise.all([
        prisma.financeSale.aggregate({ where: { status: "POSTED" }, _sum: { total: true } }),
        prisma.expense.aggregate({
          where: { status: { in: ["APPROVED", "PAID"] } },
          _sum: { amount: true },
        }),
        prisma.salePayment.aggregate({ where: { status: "POSTED" }, _sum: { amount: true } }),
        prisma.debtTransaction.aggregate({
          where: { status: "APPROVED", type: "REPAYMENT" },
          _sum: { amount: true },
        }),
        prisma.debtorAccount.findMany({
          where: { isActive: true },
          include: {
            transactions: {
              where: { status: "APPROVED", type: { in: ["ADVANCE", "CHARGE"] } },
              select: { transactionDate: true },
              orderBy: { transactionDate: "asc" },
              take: 1,
            },
          },
        }),
        prisma.salaryAdvance.findMany({
          where: { status: { in: ["PAID", "CLOSED"] } },
          select: { id: true, amount: true },
        }),
        prisma.payrollItem.aggregate({
          where: { run: { status: "APPROVED" } },
          _sum: { netSalary: true },
        }),
        prisma.financeLedgerEntry.findMany({ orderBy: { createdAt: "desc" }, take: 6 }),
        prisma.salePayment.findMany({
          where: { status: "POSTED", paidAt: { gte: trendStart } },
          select: { paidAt: true, amount: true },
        }),
        prisma.debtTransaction.findMany({
          where: { status: "APPROVED", type: "REPAYMENT", transactionDate: { gte: trendStart } },
          select: { transactionDate: true, amount: true },
        }),
      ]);

      const balances = await debtorBalances(prisma, debtorAccounts.map((account) => account.id));
      const salaryBalances = await salaryAdvanceBalances(
        prisma,
        postedAdvances.map((advance) => advance.id),
      );

      let outstandingDebts = 0;
      let minerAdvances = 0;
      const ageing = [0, 0, 0, 0, 0];
      const today = Date.now();
      for (const account of debtorAccounts) {
        const balance = balances.get(account.id) ?? 0;
        if (balance <= 0.005) continue;
        outstandingDebts += balance;
        if (account.type === "MINER") minerAdvances += balance;
        const oldest = account.transactions[0]?.transactionDate;
        const days = oldest ? Math.floor((today - oldest.getTime()) / 86_400_000) : 0;
        ageing[AGE_BUCKETS(days)] += 1;
      }
      const salaryOutstanding = postedAdvances.reduce(
        (sum, advance) => sum + Math.max(0, salaryBalances.get(advance.id) ?? 0),
        0,
      );
      const collections =
        toAmount(saleCollectionAgg._sum.amount ?? 0) + toAmount(debtCollectionAgg._sum.amount ?? 0);
      const debtMix: { label: string; value: number; tone: ChartTone }[] = [
        { label: t.finance.overview.debtMixMiner, value: minerAdvances, tone: "orange" },
        {
          label: t.finance.overview.debtMixOthers,
          value: Math.max(0, outstandingDebts - minerAdvances),
          tone: "navy",
        },
      ];
      const collectionRows = [
        ...recentSalePayments.map((row) => ({ date: row.paidAt, amount: toAmount(row.amount) })),
        ...recentRepayments.map((row) => ({ date: row.transactionDate, amount: toAmount(row.amount) })),
      ];
      const collectionByDay = sumByDay(
        collectionRows,
        (row) => row.date,
        (row) => row.amount,
        trendBuckets,
      );
      const collectionTrend = trendBuckets.map((bucket, index) => ({
        label: bucket.label,
        value: collectionByDay[index],
      }));
      const ageingLabels = [
        t.finance.overview.current,
        t.finance.overview.days30,
        t.finance.overview.days60,
        t.finance.overview.days90,
        t.finance.overview.days90plus,
      ];

      return {
        revenue: toAmount(revenueAgg._sum.total ?? 0),
        expenses: toAmount(expenseAgg._sum.amount ?? 0),
        collections,
        outstandingDebts,
        minerAdvances,
        salaryOutstanding,
        payrollDue: toAmount(payrollDueAgg._sum.netSalary ?? 0),
        debtMix,
        collectionTrend,
        ageingItems: ageingLabels.map((label, index) => ({ label, value: ageing[index] })),
        recentLedger,
      };
    }),
  ]);

  const pendingTotal =
    pendingSales + pendingExpenses + pendingDebts + pendingSalaryAdvances + pendingPayroll;
  const compactAmount = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

  const quickActions = [
    {
      href: "/finance/sales/new",
      label: t.finance.sales.new,
      icon: FileText,
      allowed: canDo(user, "finance.sales.create"),
    },
    {
      href: "/finance/expenses/new",
      label: t.finance.expenses.new,
      icon: ReceiptText,
      allowed: canDo(user, "finance.expenses.create"),
    },
    {
      href: "/finance/miner-advances/new",
      label: t.finance.minerAdvances.new,
      icon: Users,
      allowed: canDo(user, "finance.miner_advances.create"),
    },
    {
      href: "/finance/salary-advances/new",
      label: t.finance.salaryAdvances.new,
      icon: Banknote,
      allowed: canDo(user, "finance.salary_advances.create"),
    },
    {
      href: "/finance/payroll/new",
      label: t.finance.payroll.new,
      icon: Wallet,
      allowed: canDo(user, "finance.payroll.create"),
    },
    {
      href: "/finance/debts/new",
      label: t.finance.debts.newAccount,
      icon: BadgeDollarSign,
      allowed: canDo(user, "finance.debts.manage"),
    },
  ].filter((action) => action.allowed);

  const attention = [
    { label: t.finance.overview.pendingSales, value: pendingSales, href: "/finance/sales?status=SUBMITTED" },
    { label: t.finance.overview.pendingExpenses, value: pendingExpenses, href: "/finance/expenses?status=SUBMITTED" },
    { label: t.finance.overview.pendingDebts, value: pendingDebts, href: "/finance/debts" },
    { label: t.finance.overview.pendingSalaryAdvances, value: pendingSalaryAdvances, href: "/finance/salary-advances?status=PENDING" },
    { label: t.finance.overview.pendingPayroll, value: pendingPayroll, href: "/finance/payroll" },
  ];

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader
        eyebrow={t.finance.eyebrow}
        title={t.finance.title}
        description={t.finance.body}
        actions={
          canDo(user, "finance.sales.create") ? (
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
        <StatCard
          icon={CircleDollarSign}
          label={t.finance.kpis.revenue}
          value={formatTzs(management.revenue)}
          tone="success"
          hint={t.finance.kpis.revenueHint}
          href="/finance/sales"
        />
        <StatCard
          icon={ReceiptText}
          label={t.finance.kpis.expenses}
          value={formatTzs(management.expenses)}
          tone="orange"
          hint={t.finance.kpis.expensesHint}
          href="/finance/expenses"
        />
        <StatCard
          icon={Banknote}
          label={t.finance.kpis.collections}
          value={formatTzs(management.collections)}
          tone="navy"
          hint={t.finance.kpis.collectionsHint}
          href="/finance/transactions"
        />
        <StatCard
          icon={BadgeDollarSign}
          label={t.finance.kpis.outstandingDebts}
          value={formatTzs(management.outstandingDebts)}
          tone={management.outstandingDebts > 0.005 ? "danger" : "success"}
          hint={t.finance.kpis.outstandingDebtsHint}
          href="/finance/debts"
        />
        <StatCard
          icon={Users}
          label={t.finance.kpis.minerAdvances}
          value={formatTzs(management.minerAdvances)}
          tone={management.minerAdvances > 0.005 ? "danger" : "success"}
          hint={t.finance.kpis.minerAdvancesHint}
          href="/finance/miner-advances"
        />
        <StatCard
          icon={Banknote}
          label={t.finance.kpis.salaryAdvances}
          value={formatTzs(management.salaryOutstanding)}
          tone={management.salaryOutstanding > 0.005 ? "danger" : "success"}
          hint={t.finance.kpis.salaryAdvancesHint}
          href="/finance/salary-advances"
        />
        <StatCard
          icon={Wallet}
          label={t.finance.kpis.payrollDue}
          value={formatTzs(management.payrollDue)}
          tone="navy"
          hint={t.finance.kpis.payrollDueHint}
          href="/finance/payroll"
        />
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
              <p className="mt-0.5 text-[12px] leading-5 text-muted">
                {t.finance.overview.collectionsTrendBody}
              </p>
            </div>
            <Link
              href="/finance/transactions"
              className="text-[12.5px] font-semibold text-orange-700 underline-offset-4 hover:underline"
            >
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
              <Link
                href="/finance/sales"
                className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-orange-700 underline-offset-4 hover:underline"
              >
                {t.common.viewAll}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </div>
            {recentSales.length === 0 ? (
              <p className="px-5 py-8 text-center text-[12.5px] text-muted">
                {t.finance.overview.recentSalesEmpty}
              </p>
            ) : (
              <ul className="divide-y divide-line px-5 sm:px-6">
                {recentSales.map((sale) => {
                  const outstanding = Math.max(0, toAmount(sale.total) - toAmount(sale.paidAmount));
                  return (
                    <li key={sale.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                      <div className="min-w-0">
                        <Link
                          href={`/finance/sales/${sale.id}`}
                          className="truncate text-[13px] font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {sale.customerName}
                        </Link>
                        <p className="mt-0.5 font-mono text-[11px] text-muted">
                          {invoiceNumber(sale.seq, sale.saleDate)} · {formatDay(sale.saleDate, localeKey)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[12.5px] font-bold tabular-nums text-navy">
                          {formatTzs(sale.total)}
                        </p>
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
              <Link
                href="/finance/expenses"
                className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-orange-700 underline-offset-4 hover:underline"
              >
                {t.common.viewAll}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </div>
            {recentExpenses.length === 0 ? (
              <p className="px-5 py-8 text-center text-[12.5px] text-muted">
                {t.finance.overview.recentExpensesEmpty}
              </p>
            ) : (
              <ul className="divide-y divide-line px-5 sm:px-6">
                {recentExpenses.map((expense) => (
                  <li key={expense.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div className="min-w-0">
                      <Link
                        href={`/finance/expenses/${expense.id}`}
                        className="truncate text-[13px] font-semibold text-navy hover:text-orange-700 hover:underline"
                      >
                        {expense.payee}
                      </Link>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {expenseNumber(expense.seq, expense.expenseDate)} ·{" "}
                        {t.finance.expenses.categories[expense.category as keyof typeof t.finance.expenses.categories] ?? expense.category}
                      </p>
                    </div>
                    <span className="text-[12.5px] font-bold tabular-nums text-navy">
                      {formatTzs(expense.amount)}
                    </span>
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
              <p className="px-5 py-6 text-center text-[12.5px] text-muted">
                {t.finance.overview.attentionEmpty}
              </p>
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
                      <Link
                        href={action.href}
                        className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-[12.5px] font-medium text-ink transition-colors hover:bg-canvas hover:text-navy"
                      >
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
              <p className="px-5 py-6 text-center text-[12.5px] text-muted">
                {t.finance.overview.ledgerEmpty}
              </p>
            ) : (
              <ul className="divide-y divide-line px-5">
                {management.recentLedger.map((entry) => (
                  <li key={entry.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-[12px] font-medium text-ink">{entry.description}</p>
                      <p className="font-mono text-[10.5px] text-muted">{ledgerNumber(entry.seq)}</p>
                    </div>
                    <span
                      className={`shrink-0 text-[12px] font-bold tabular-nums ${
                        entry.direction === "INFLOW" ? "text-success" : "text-danger"
                      }`}
                    >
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
