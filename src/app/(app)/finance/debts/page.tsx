import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { BadgeDollarSign, Plus } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/field";
import { EmptyState } from "@/components/ui/empty-state";
import { FlashToast } from "@/components/ui/flash-toast";
import { buttonClasses } from "@/components/ui/button";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatTzs } from "@/lib/hr/format";
import { debtorBalances } from "@/lib/finance/ledger";
import { debtorNumber } from "@/lib/finance/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.finance.debts.title };
}

const TYPES = ["MINER", "CUSTOMER", "SUPPLIER", "OTHER"] as const;

export default async function DebtsPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; saved?: string }>;
}) {
  const [{ t }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertPageAccess(user, ["finance.debts.view"]);

  const typeParam = TYPES.includes(params.type as (typeof TYPES)[number])
    ? (params.type as (typeof TYPES)[number])
    : undefined;
  const where: Prisma.DebtorAccountWhereInput = typeParam ? { type: typeParam } : {};

  const accounts = await prisma.debtorAccount.findMany({
    where,
    include: { _count: { select: { transactions: true } } },
    orderBy: { name: "asc" },
  });
  const balances = await debtorBalances(prisma, accounts.map((account) => account.id));
  const totalOutstanding = accounts.reduce(
    (sum, account) => sum + Math.max(0, balances.get(account.id) ?? 0),
    0,
  );

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPrintHeader
        title={t.finance.debts.title}
        filters={typeParam ? [t.finance.debts.accountTypes[typeParam]] : []}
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
              {canDo(user, "finance.debts.manage") ? (
                <Link href="/finance/debts/new" className={buttonClasses()}>
                  <Plus className="h-4 w-4" aria-hidden />
                  {t.finance.debts.newAccount}
                </Link>
              ) : null}
            </>
          }
        />
      </div>

      {params.saved === "debtorDeleted" ? <FlashToast>{t.finance.saved.debtorDeleted}</FlashToast> : null}

      <form method="get" className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5 print-hidden">
        <Select name="type" defaultValue={typeParam ?? ""} className="sm:w-56" aria-label={t.finance.debts.accountType}>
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
          <span className={`font-semibold tabular-nums ${totalOutstanding > 0.005 ? "text-danger" : "text-navy"}`}>{formatTzs(totalOutstanding)}</span>
        </p>
      </form>

      <section className="card overflow-hidden">
        {accounts.length === 0 ? (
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
                  {accounts.map((account) => {
                    const balance = Math.max(0, balances.get(account.id) ?? 0);
                    const href = account.type === "MINER" ? `/finance/miner-advances/${account.id}` : `/finance/debts/${account.id}`;
                    return (
                      <Tr key={account.id}>
                        <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                          <Link href={href} className="hover:text-orange-700 hover:underline">
                            {debtorNumber(account.seq)}
                          </Link>
                        </Td>
                        <Td>
                          <Link href={href} className="font-semibold text-navy hover:text-orange-700 hover:underline">
                            {account.name}
                          </Link>
                        </Td>
                        <Td>
                          <Badge tone={account.type === "MINER" ? "orange" : "neutral"}>
                            {t.finance.debts.accountTypes[account.type]}
                          </Badge>
                        </Td>
                        <Td className="text-muted">{account.phone || "—"}</Td>
                        <Td align="right" className="text-muted">{account._count.transactions}</Td>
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
              {accounts.map((account) => {
                const balance = Math.max(0, balances.get(account.id) ?? 0);
                const href = account.type === "MINER" ? `/finance/miner-advances/${account.id}` : `/finance/debts/${account.id}`;
                return (
                  <li key={account.id} className="px-5 py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Link href={href} className="truncate text-[13.5px] font-semibold text-navy">
                          {account.name}
                        </Link>
                        <p className="mt-0.5 font-mono text-[11px] text-muted">
                          {debtorNumber(account.seq)} · {t.finance.debts.accountTypes[account.type]}
                        </p>
                      </div>
                      <span className={`shrink-0 text-[12.5px] font-semibold tabular-nums ${balance > 0.005 ? "text-danger" : "text-muted"}`}>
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
