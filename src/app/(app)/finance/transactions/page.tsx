import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { superAdminOnly } from "@/lib/finance/visibility";
import { toAmount } from "@/lib/finance/format";
import { TransactionsView, type LedgerRow } from "@/components/finance/transactions-view";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.finance.ledger.title };
}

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

export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<{ direction?: string; category?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, [
    "finance.sales.view",
    "finance.expenses.view",
    "finance.payroll.view",
    "finance.debts.view",
    "finance.miner_advances.view",
    "finance.salary_advances.view",
  ]);

  const roleKeys = user.roles.map((role) => role.key);
  const directionParam = DIRECTIONS.includes(params.direction as (typeof DIRECTIONS)[number])
    ? (params.direction as (typeof DIRECTIONS)[number])
    : undefined;
  const categoryParam = CATEGORIES.includes(params.category as (typeof CATEGORIES)[number])
    ? (params.category as (typeof CATEGORIES)[number])
    : undefined;
  const printing = params.print === "1";
  const page = printing ? 1 : Math.max(1, Number(params.page) || 1);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  const where: Prisma.FinanceLedgerEntryWhereInput = {
    ...(directionParam ? { direction: directionParam } : {}),
    ...(categoryParam ? { category: categoryParam } : {}),
  };

  const [entries, total, groups] = await Promise.all([
    prisma.financeLedgerEntry.findMany({
      where,
      include: { createdBy: { select: { fullName: true } } },
      orderBy: [{ entryDate: "desc" }, { seq: "desc" }],
      skip: printing ? 0 : (page - 1) * PAGE_SIZE,
      take: printing ? undefined : PAGE_SIZE,
    }),
    prisma.financeLedgerEntry.count({ where }),
    superAdminOnly(roleKeys, () =>
      prisma.financeLedgerEntry.groupBy({
        // Invoice approvals are non-cash; collections are the actual inflow.
        by: ["direction"],
        where: { ...where, sourceType: { notIn: ["finance_sale", "chemical_sale"] } },
        _sum: { amount: true },
      }),
    ),
  ]);
  const movement = groups
    ? {
        inflow: toAmount(groups.find((group) => group.direction === "INFLOW")?._sum.amount ?? 0),
        outflow: toAmount(groups.find((group) => group.direction === "OUTFLOW")?._sum.amount ?? 0),
      }
    : null;

  const paymentIds = entries.filter((entry) => entry.sourceType === "sale_payment").map((entry) => entry.sourceId);
  const debtIds = entries.filter((entry) => entry.sourceType === "debt_transaction").map((entry) => entry.sourceId);
  const [payments, debtTransactions] = await Promise.all([
    paymentIds.length > 0
      ? prisma.salePayment.findMany({ where: { id: { in: paymentIds } }, select: { id: true, saleId: true } })
      : Promise.resolve([]),
    debtIds.length > 0
      ? prisma.debtTransaction.findMany({
          where: { id: { in: debtIds } },
          select: { id: true, accountId: true, account: { select: { type: true } } },
        })
      : Promise.resolve([]),
  ]);
  const paymentSale = new Map(payments.map((payment) => [payment.id, payment.saleId]));
  const debtHref = new Map(
    debtTransactions.map((transaction) => [
      transaction.id,
      transaction.account.type === "MINER"
        ? `/finance/miner-advances/${transaction.accountId}`
        : `/finance/debts/${transaction.accountId}`,
    ]),
  );

  const sourceHref = (entry: { sourceType: string; sourceId: string }): string | null => {
    switch (entry.sourceType) {
      case "finance_sale":
        return `/finance/sales/${entry.sourceId}`;
      case "sale_payment": {
        const saleId = paymentSale.get(entry.sourceId);
        return saleId ? `/finance/sales/${saleId}` : null;
      }
      case "chemical_sale":
        return `/chemicals/sales/${entry.sourceId}`;
      case "expense":
        return `/finance/expenses/${entry.sourceId}`;
      case "debt_transaction":
        return debtHref.get(entry.sourceId) ?? null;
      case "salary_advance":
        return `/finance/salary-advances/${entry.sourceId}`;
      case "payroll_run":
        return `/finance/payroll/${entry.sourceId}`;
      case "supplier_invoice":
        return `/procurement/invoices/${entry.sourceId}`;
      case "gold_purchase":
        return `/gold/purchases/${entry.sourceId}`;
      case "gold_sale":
        return `/gold/sales/${entry.sourceId}`;
      default:
        return null;
    }
  };

  const rows: LedgerRow[] = entries.map((entry) => ({
    id: entry.id,
    seq: entry.seq,
    entryDate: entry.entryDate.toISOString().slice(0, 10),
    direction: entry.direction,
    category: entry.category,
    description: entry.description,
    amount: String(toAmount(entry.amount)),
    creatorName: entry.createdBy?.fullName ?? null,
    href: sourceHref(entry),
  }));

  return (
    <TransactionsView
      t={t}
      localeKey={localeKey}
      initialRows={rows}
      initialTotal={total}
      initialPage={page}
      filters={{ direction: directionParam ?? "", category: categoryParam ?? "" }}
      initialMovement={movement}
      printMode={printing}
    />
  );
}
