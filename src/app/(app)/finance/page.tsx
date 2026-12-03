import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { superAdminOnly } from "@/lib/finance/visibility";
import { debtorBalances, salaryAdvanceBalances } from "@/lib/finance/ledger";
import { toAmount } from "@/lib/finance/format";
import { recentDayBuckets, seriesStart, sumByDay } from "@/lib/charts";
import {
  FinanceOverviewView,
  type FinanceOverviewData,
} from "@/components/finance/finance-overview";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.finance.title };
}

function ageBucket(days: number): number {
  if (days <= 0) return 0;
  if (days <= 30) return 1;
  if (days <= 60) return 2;
  if (days <= 90) return 3;
  return 4;
}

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
        ageing[ageBucket(days)] += 1;
      }
      const salaryOutstanding = postedAdvances.reduce(
        (sum, advance) => sum + Math.max(0, salaryBalances.get(advance.id) ?? 0),
        0,
      );
      const collections =
        toAmount(saleCollectionAgg._sum.amount ?? 0) + toAmount(debtCollectionAgg._sum.amount ?? 0);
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
        debtMix: [
          { label: t.finance.overview.debtMixMiner, value: minerAdvances, tone: "orange" as const },
          {
            label: t.finance.overview.debtMixOthers,
            value: Math.max(0, outstandingDebts - minerAdvances),
            tone: "navy" as const,
          },
        ],
        collectionTrend,
        ageingItems: ageingLabels.map((label, index) => ({ label, value: ageing[index] })),
        recentLedger: recentLedger.map((entry) => ({
          id: entry.id,
          seq: entry.seq,
          description: entry.description,
          direction: entry.direction,
          amount: toAmount(entry.amount),
        })),
      };
    }),
  ]);

  const data: FinanceOverviewData = {
    pending: {
      sales: pendingSales,
      expenses: pendingExpenses,
      debts: pendingDebts,
      salaryAdvances: pendingSalaryAdvances,
      payroll: pendingPayroll,
    },
    recentSales: recentSales.map((sale) => ({
      id: sale.id,
      seq: sale.seq,
      saleDate: sale.saleDate.toISOString().slice(0, 10),
      customerName: sale.customerName,
      total: toAmount(sale.total),
      paidAmount: toAmount(sale.paidAmount),
    })),
    recentExpenses: recentExpenses.map((expense) => ({
      id: expense.id,
      seq: expense.seq,
      expenseDate: expense.expenseDate.toISOString().slice(0, 10),
      payee: expense.payee,
      category: expense.category,
      amount: toAmount(expense.amount),
    })),
    management,
  };

  const can = (permission: string) => user.permissions.includes(permission);

  return (
    <FinanceOverviewView
      t={t}
      localeKey={localeKey}
      data={data}
      can={{
        createSale: can("finance.sales.create"),
        createExpense: can("finance.expenses.create"),
        createMinerAdvance: can("finance.miner_advances.create"),
        createSalaryAdvance: can("finance.salary_advances.create"),
        createPayroll: can("finance.payroll.create"),
        manageDebts: can("finance.debts.manage"),
      }}
    />
  );
}
