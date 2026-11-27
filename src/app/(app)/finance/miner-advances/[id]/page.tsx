import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { HandCoins, Users } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { StatusBadge } from "@/components/ui/badge";
import { FlashToast } from "@/components/ui/flash-toast";
import { DebtTransactionDecision, DebtTransactionForm } from "@/components/finance/debt-forms";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatDay, formatTzs } from "@/lib/hr/format";
import { debtorBalance } from "@/lib/finance/ledger";
import { debtorNumber, financeStatusKey, toAmount } from "@/lib/finance/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.finance.minerAdvances.detailTitle };
}

export default async function MinerAdvanceDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const [{ t, locale }, user, { id }, query] = await Promise.all([
    getDictionary(),
    requireUser(),
    params,
    searchParams,
  ]);
  assertPageAccess(user, ["finance.miner_advances.view"]);

  const account = await prisma.debtorAccount.findUnique({
    where: { id },
    include: {
      transactions: {
        orderBy: [{ transactionDate: "desc" }, { seq: "desc" }],
        include: {
          createdBy: { select: { fullName: true } },
          decidedBy: { select: { fullName: true } },
        },
      },
    },
  });
  if (!account || account.type !== "MINER") notFound();

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const savedMessages: Record<string, string | undefined> = {
    debtor: t.finance.saved.debtor,
    transaction: t.finance.saved.transaction,
    transactionApproved: t.finance.saved.transactionApproved,
    transactionRejected: t.finance.saved.transactionRejected,
  };
  const savedMessage = query.saved ? savedMessages[query.saved] : undefined;

  const outstanding = Math.max(0, await debtorBalance(prisma, account.id));
  const totals = { ADVANCE: 0, CHARGE: 0, REPAYMENT: 0, CREDIT: 0 };
  for (const transaction of account.transactions) {
    if (transaction.status !== "APPROVED") continue;
    totals[transaction.type] += toAmount(transaction.amount);
  }

  const canCreate = canDo(user, "finance.miner_advances.create");
  const canApprove = canDo(user, "finance.debts.approve");
  const pending = account.transactions.filter((transaction) => transaction.status === "PENDING");

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <PageHeader
        eyebrow={t.finance.eyebrow}
        title={account.name}
        description={`${debtorNumber(account.seq)} · ${t.finance.minerAdvances.detailTitle}`}
        backHref="/finance/miner-advances"
        backLabel={t.finance.minerAdvances.title}
        actions={<StatusBadge status={financeStatusKey(account.isActive ? "OPEN" : "CLOSED")} label={account.isActive ? t.finance.statuses.OPEN : t.finance.statuses.CLOSED} />}
      />

      {savedMessage ? <FlashToast>{savedMessage}</FlashToast> : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: t.finance.minerAdvances.advancedTotal, value: totals.ADVANCE },
          { label: t.finance.minerAdvances.chargesTotal, value: totals.CHARGE },
          { label: t.finance.minerAdvances.repaidTotal, value: totals.REPAYMENT },
          { label: t.finance.minerAdvances.creditsTotal, value: totals.CREDIT },
        ].map((item) => (
          <section key={item.label} className="card p-4 sm:p-5">
            <p className="text-[12px] font-medium text-muted">{item.label}</p>
            <p className="mt-1.5 text-[20px] font-bold leading-none text-navy">{formatTzs(item.value)}</p>
          </section>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.finance.debts.transactionsTitle}</h2>
              <span className={`text-[12px] font-semibold tabular-nums ${outstanding > 0.005 ? "text-danger" : "text-muted"}`}>
                {t.finance.minerAdvances.outstandingLabel}: {formatTzs(outstanding)}
              </span>
            </div>
            {account.transactions.length === 0 ? (
              <p className="px-5 py-8 text-center text-[12.5px] text-muted">
                {t.finance.minerAdvances.noTransactions}
              </p>
            ) : (
              <Table minWidth="min-w-[860px]">
                <thead>
                  <tr>
                    <Th>{t.finance.common.date}</Th>
                    <Th>{t.finance.debts.transactionType}</Th>
                    <Th>{t.finance.common.reference}</Th>
                    <Th>{t.finance.common.createdBy}</Th>
                    <Th align="right">{t.finance.common.amount}</Th>
                    <Th>{t.finance.common.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {account.transactions.map((transaction) => {
                    const increasing = transaction.type === "ADVANCE" || transaction.type === "CHARGE";
                    return (
                      <Tr key={transaction.id}>
                        <Td className="whitespace-nowrap text-muted">{formatDay(transaction.transactionDate, localeKey)}</Td>
                        <Td className="font-medium">{t.finance.debts.transactionTypes[transaction.type]}</Td>
                        <Td className="font-mono text-[11px] text-muted">{transaction.reference || "—"}</Td>
                        <Td className="text-muted">{transaction.createdBy.fullName}</Td>
                        <Td align="right" className={increasing ? "font-semibold text-navy" : "font-semibold text-success"}>
                          {increasing ? "+" : "−"}
                          {formatTzs(transaction.amount)}
                        </Td>
                        <Td>
                          <StatusBadge
                            status={financeStatusKey(transaction.status)}
                            label={t.finance.statuses[transaction.status]}
                          />
                        </Td>
                      </Tr>
                    );
                  })}
                </tbody>
              </Table>
            )}
            <p className="border-t border-line px-5 py-3 text-hint text-muted sm:px-6">
              {t.finance.debts.outstandingNote}
            </p>
          </section>

          {pending.length > 0 ? (
            <section className="card">
              <div className="border-b border-line px-5 py-4 sm:px-6">
                <h2 className="section-title">{t.finance.overview.pendingDebts}</h2>
              </div>
              <ul className="divide-y divide-line">
                {pending.map((transaction) => (
                  <li key={transaction.id} className="space-y-3 px-5 py-4 sm:px-6">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-[13px] font-semibold text-ink">
                          {t.finance.debts.transactionTypes[transaction.type]} · {formatTzs(transaction.amount)}
                        </p>
                        <p className="mt-0.5 text-[11.5px] text-muted">
                          {formatDay(transaction.transactionDate, localeKey)} · {transaction.createdBy.fullName}
                        </p>
                      </div>
                    </div>
                    {canApprove ? (
                      transaction.createdById === user.id ? (
                        <p className="text-[11.5px] text-muted">{t.finance.debts.selfApprove}</p>
                      ) : (
                        <DebtTransactionDecision t={t} transactionId={transaction.id} />
                      )
                    ) : (
                      <p className="text-[11.5px] text-muted">{t.finance.debts.awaitingApproval}</p>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>

        <aside className="space-y-5">
          <section className="card">
            <div className="border-b border-line px-5 py-4">
              <div className="flex items-center gap-2">
                <HandCoins className="h-4 w-4 text-orange-600" aria-hidden />
                <h2 className="section-title">{t.finance.debts.newTransaction}</h2>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-muted">{t.finance.debts.advanceNote}</p>
            </div>
            <div className="p-5">
              {canCreate ? (
                <DebtTransactionForm t={t} accountId={account.id} defaultType="ADVANCE" />
              ) : (
                <p className="text-[12.5px] text-muted">{t.finance.validation.notAllowed}</p>
              )}
            </div>
          </section>

          <section className="card p-5">
            <div className="flex items-start gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-navy-100/70 text-navy">
                <Users className="h-[18px] w-[18px]" aria-hidden />
              </span>
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-navy">{debtorNumber(account.seq)}</p>
                <p className="mt-1 text-[12px] leading-5 text-muted">
                  {account.phone || "—"}
                  {account.email ? ` · ${account.email}` : ""}
                </p>
                {account.notes ? <p className="mt-2 text-[12px] leading-5 text-muted">{account.notes}</p> : null}
              </div>
            </div>
          </section>

          <Link
            href="/finance/miner-advances"
            className="card flex items-center justify-between px-5 py-3.5 text-[12.5px] font-semibold text-navy transition-colors hover:border-navy-200"
          >
            {t.finance.minerAdvances.title}
          </Link>
        </aside>
      </div>
    </div>
  );
}
