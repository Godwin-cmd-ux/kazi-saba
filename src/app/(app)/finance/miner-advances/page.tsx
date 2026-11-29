import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Users } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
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
  return { title: t.finance.minerAdvances.title };
}

export default async function MinerAdvancesPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string }>;
}) {
  const [{ t }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertPageAccess(user, ["finance.miner_advances.view"]);

  const accounts = await prisma.debtorAccount.findMany({
    where: { type: "MINER" },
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
              {canDo(user, "finance.miner_advances.create") ? (
                <Link href="/finance/miner-advances/new" className={buttonClasses()}>
                  <Plus className="h-4 w-4" aria-hidden />
                  {t.finance.minerAdvances.new}
                </Link>
              ) : null}
            </>
          }
        />
      </div>

      {params.saved === "debtorDeleted" ? <FlashToast>{t.finance.saved.debtorDeleted}</FlashToast> : null}

      <section className="card">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6">
          <div>
            <p className="text-[12px] font-medium text-muted">{t.finance.minerAdvances.outstandingLabel}</p>
            <p className={`mt-1 text-[22px] font-bold leading-none ${totalOutstanding > 0.005 ? "text-danger" : "text-navy"}`}>{formatTzs(totalOutstanding)}</p>
          </div>
          <Badge tone="navy">
            {accounts.length} {t.finance.minerAdvances.title}
          </Badge>
        </div>
      </section>

      <section className="card overflow-hidden">
        {accounts.length === 0 ? (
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
                {accounts.map((account) => {
                  const balance = Math.max(0, balances.get(account.id) ?? 0);
                  return (
                    <Tr key={account.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link
                          href={`/finance/miner-advances/${account.id}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {debtorNumber(account.seq)}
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
        )}
        {accounts.length > 0 ? (
          <ul className="divide-y divide-line md:hidden print:hidden">
            {accounts.map((account) => (
              <li key={account.id} className="px-5 py-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      href={`/finance/miner-advances/${account.id}`}
                      className="truncate text-[13.5px] font-semibold text-navy"
                    >
                      {account.name}
                    </Link>
                    <p className="mt-0.5 font-mono text-[11px] text-muted">{debtorNumber(account.seq)}</p>
                  </div>
                  <span className={`shrink-0 text-[12.5px] font-semibold tabular-nums ${(balances.get(account.id) ?? 0) > 0.005 ? "text-danger" : "text-muted"}`}>
                    {formatTzs(Math.max(0, balances.get(account.id) ?? 0))}
                  </span>
                </div>
                <p className="mt-1.5 text-[11.5px] text-muted">
                  {account._count.transactions} · {t.finance.debts.transactionsTitle}
                </p>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}
