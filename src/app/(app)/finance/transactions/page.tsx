import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { BookOpen } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/field";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { hasSuperAdminRole } from "@/lib/roles";
import { formatDay, formatTzs } from "@/lib/hr/format";
import { ledgerNumber, toAmount } from "@/lib/finance/format";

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
  searchParams: Promise<{ direction?: string; category?: string; page?: string }>;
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

  const showManagement = hasSuperAdminRole(user.roles.map((role) => role.key));
  const directionParam = DIRECTIONS.includes(params.direction as (typeof DIRECTIONS)[number])
    ? (params.direction as (typeof DIRECTIONS)[number])
    : undefined;
  const categoryParam = CATEGORIES.includes(params.category as (typeof CATEGORIES)[number])
    ? (params.category as (typeof CATEGORIES)[number])
    : undefined;
  const page = Math.max(1, Number(params.page) || 1);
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
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    prisma.financeLedgerEntry.count({ where }),
    prisma.financeLedgerEntry.groupBy({
      by: ["direction"],
      where,
      _sum: { amount: true },
    }),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const inflow = toAmount(groups.find((group) => group.direction === "INFLOW")?._sum.amount ?? 0);
  const outflow = toAmount(groups.find((group) => group.direction === "OUTFLOW")?._sum.amount ?? 0);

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

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <PageHeader
        eyebrow={t.finance.eyebrow}
        title={t.finance.ledger.title}
        description={t.finance.ledger.body}
        backHref="/finance"
        backLabel={t.finance.back}
      />

      {showManagement ? (
      <div className="grid gap-4 sm:grid-cols-3">
        <section className="card p-4 sm:p-5">
          <p className="text-[12px] font-medium text-muted">{t.finance.ledger.inflows}</p>
          <p className="mt-1.5 text-[20px] font-bold leading-none text-success">{formatTzs(inflow)}</p>
        </section>
        <section className="card p-4 sm:p-5">
          <p className="text-[12px] font-medium text-muted">{t.finance.ledger.outflows}</p>
          <p className="mt-1.5 text-[20px] font-bold leading-none text-danger">{formatTzs(outflow)}</p>
        </section>
        <section className="card p-4 sm:p-5">
          <p className="text-[12px] font-medium text-muted">{t.finance.ledger.net}</p>
          <p className={`mt-1.5 text-[20px] font-bold leading-none ${inflow - outflow >= 0 ? "text-navy" : "text-danger"}`}>
            {formatTzs(inflow - outflow)}
          </p>
        </section>
      </div>
      ) : null}

      <form method="get" className="card print-hidden flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
        <Select
          name="direction"
          defaultValue={directionParam ?? ""}
          className="sm:w-44"
          aria-label={t.finance.ledger.direction}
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
          defaultValue={categoryParam ?? ""}
          className="sm:w-56"
          aria-label={t.finance.ledger.category}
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
          <span className="font-semibold text-navy">{total}</span> {t.finance.ledger.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {entries.length === 0 ? (
          <EmptyState icon={BookOpen} title={t.finance.ledger.noResults} />
        ) : (
          <>
            <div className="hidden md:block">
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
                  {entries.map((entry) => {
                    const href = sourceHref(entry);
                    return (
                      <Tr key={entry.id}>
                        <Td className="whitespace-nowrap font-mono text-[11px] text-muted">{ledgerNumber(entry.seq)}</Td>
                        <Td className="whitespace-nowrap text-muted">{formatDay(entry.entryDate, localeKey)}</Td>
                        <Td className="max-w-[280px]">
                          {href ? (
                            <Link href={href} className="truncate font-medium text-navy hover:text-orange-700 hover:underline">
                              {entry.description}
                            </Link>
                          ) : (
                            <span className="text-ink">{entry.description}</span>
                          )}
                        </Td>
                        <Td>
                          <Badge tone="neutral">{t.finance.ledger.categories[entry.category]}</Badge>
                        </Td>
                        <Td className="text-muted">{entry.createdBy?.fullName ?? "—"}</Td>
                        <Td>
                          <Badge tone={entry.direction === "INFLOW" ? "success" : "danger"} dot>
                            {t.finance.ledger.directions[entry.direction]}
                          </Badge>
                        </Td>
                        <Td
                          align="right"
                          className={entry.direction === "INFLOW" ? "font-semibold text-success" : "font-semibold text-danger"}
                        >
                          {entry.direction === "INFLOW" ? "+" : "−"}
                          {formatTzs(entry.amount)}
                        </Td>
                      </Tr>
                    );
                  })}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden">
              {entries.map((entry) => {
                const href = sourceHref(entry);
                return (
                  <li key={entry.id} className="px-5 py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        {href ? (
                          <Link href={href} className="truncate text-[13px] font-semibold text-navy">
                            {entry.description}
                          </Link>
                        ) : (
                          <p className="truncate text-[13px] font-semibold text-ink">{entry.description}</p>
                        )}
                        <p className="mt-0.5 font-mono text-[11px] text-muted">
                          {ledgerNumber(entry.seq)} · {formatDay(entry.entryDate, localeKey)}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 text-[12.5px] font-bold tabular-nums ${
                          entry.direction === "INFLOW" ? "text-success" : "text-danger"
                        }`}
                      >
                        {entry.direction === "INFLOW" ? "+" : "−"}
                        {formatTzs(entry.amount)}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <Badge tone="neutral">{t.finance.ledger.categories[entry.category]}</Badge>
                      <span className="text-[11px] text-muted">{t.finance.ledger.directions[entry.direction]}</span>
                    </div>
                  </li>
                );
              })}
            </ul>

            <Pagination
              page={page}
              totalPages={totalPages}
              basePath="/finance/transactions"
              params={{ direction: directionParam, category: categoryParam }}
              previousLabel={t.common.previous}
              nextLabel={t.common.next}
            />
          </>
        )}
      </section>
    </div>
  );
}
