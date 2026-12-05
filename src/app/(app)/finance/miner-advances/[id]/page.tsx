import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { HandCoins, Users } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { StatusBadge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { FlashToast } from "@/components/ui/flash-toast";
import {
  DebtorAccountActions,
  DebtorAccountForm,
  DebtTransactionActions,
  DebtTransactionForm,
  type EditableDebtorAccount,
  type EditableDebtTransaction,
} from "@/components/finance/debt-forms";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatDay, formatTzs, toDateInput } from "@/lib/hr/format";
import { debtorBalance } from "@/lib/finance/ledger";
import { debtorNumber, financeStatusKey, toAmount } from "@/lib/finance/format";
import { canDecideClearance, clearanceStatusKey, sourceClearance } from "@/lib/finance/clearance";
import { ClearanceStatusCard } from "@/components/finance/clearance-status";
import { ClearanceDecisionForm } from "@/components/finance/clearance-decision-form";
import { canManageDebtorAccount, canModifyDebtTransaction } from "@/lib/finance/visibility";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.finance.minerAdvances.detailTitle };
}

export default async function MinerAdvanceDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; edit?: string; editAccount?: string }>;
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
  const clearanceByTransaction = new Map(
    await Promise.all(
      account.transactions.map(async (transaction) => [
        transaction.id,
        await sourceClearance(prisma, "debt_transaction", transaction.id),
      ] as const),
    ),
  );
  const clearanceHistory = account.transactions.flatMap((transaction) => {
    const clearance = clearanceByTransaction.get(transaction.id);
    return clearance ? [{ transaction, clearance }] : [];
  });

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const savedMessages = new Map<string, string>([
    ["debtor", t.finance.saved.debtor],
    ["debtorUpdated", t.finance.saved.debtorUpdated],
    ["transaction", t.finance.saved.transaction],
    ["transactionUpdated", t.finance.saved.transactionUpdated],
    ["transactionRevised", t.finance.saved.transactionRevised],
    ["transactionDeleted", t.finance.saved.transactionDeleted],
    ["transactionRevoked", t.finance.saved.transactionRevoked],
    ["transactionApproved", t.finance.saved.transactionApproved],
    ["transactionRejected", t.finance.saved.transactionRejected],
    ["cleared", t.finance.saved.cleared],
    ["rejected", t.finance.saved.rejected],
  ]);
  const savedMessage = query.saved ? savedMessages.get(query.saved) : undefined;

  const outstanding = Math.max(0, await debtorBalance(prisma, account.id));
  const totals = { ADVANCE: 0, CHARGE: 0, REPAYMENT: 0, CREDIT: 0 };
  for (const transaction of account.transactions) {
    if (transaction.status !== "APPROVED") continue;
    totals[transaction.type] += toAmount(transaction.amount);
  }

  const canCreate = canDo(user, "finance.debts.manage") || canDo(user, "finance.miner_advances.create");
  const canOpenClearance = canDo(user, "finance.clearance.view");
  const canManageAccount = canManageDebtorAccount(user, account);
  const canDeleteAccount = account.transactions.every((transaction) => transaction.status !== "APPROVED");
  const editingAccount: EditableDebtorAccount | undefined =
    query.editAccount === "1" && canManageAccount
      ? {
          id: account.id,
          type: account.type,
          name: account.name,
          phone: account.phone ?? "",
          email: account.email ?? "",
          notes: account.notes ?? "",
        }
      : undefined;
  const pending = account.transactions.filter((transaction) => transaction.status === "PENDING");
  const requestedEdit = query.edit ? account.transactions.find((transaction) => transaction.id === query.edit) : undefined;
  const editingTransaction: EditableDebtTransaction | undefined =
    requestedEdit && canModifyDebtTransaction(user, account, requestedEdit)
      ? {
          id: requestedEdit.id,
          type: requestedEdit.type,
          amount: String(requestedEdit.amount),
          transactionDate: toDateInput(requestedEdit.transactionDate),
          reference: requestedEdit.reference ?? "",
          notes: requestedEdit.notes ?? "",
        }
      : undefined;
  const editingApproved = Boolean(editingTransaction) && requestedEdit?.status === "APPROVED";

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPrintHeader
        title={t.finance.minerAdvances.detailTitle}
        filters={[account.name, debtorNumber(account.seq)]}
      />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.finance.eyebrow}
          title={account.name}
          description={`${debtorNumber(account.seq)} · ${t.finance.minerAdvances.detailTitle}`}
          backHref="/finance/miner-advances"
          backLabel={t.finance.minerAdvances.title}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={financeStatusKey(account.isActive ? "OPEN" : "CLOSED")} label={account.isActive ? t.finance.statuses.OPEN : t.finance.statuses.CLOSED} />
              <PrintReportButton label={t.common.print} />
            </div>
          }
        />
      </div>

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
              <Table minWidth="min-w-[1040px]">
                <thead>
                  <tr>
                    <Th>{t.finance.common.date}</Th>
                    <Th>{t.finance.debts.transactionType}</Th>
                    <Th>{t.finance.common.reference}</Th>
                    <Th>{t.finance.common.createdBy}</Th>
                    <Th align="right">{t.finance.common.amount}</Th>
                    <Th>{t.finance.common.status}</Th>
                    <Th>{t.finance.common.actions}</Th>
                  </tr>
                </thead>
                <tbody>
                  {account.transactions.map((transaction) => {
                    const clearance = clearanceByTransaction.get(transaction.id);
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
                          {clearance ? (
                            <div className="mt-1.5 flex flex-wrap items-center gap-2">
                              <StatusBadge
                                status={clearanceStatusKey(clearance.status)}
                                label={t.finance.clearance.statuses[clearance.status]}
                              />
                              {canOpenClearance ? (
                                <Link
                                  href={`/finance/clearance/${clearance.id}`}
                                  className="font-mono text-[10.5px] font-semibold text-navy hover:underline"
                                >
                                  FC-{String(clearance.seq).padStart(5, "0")}
                                </Link>
                              ) : null}
                            </div>
                          ) : null}
                        </Td>
                        <Td>
                          {canModifyDebtTransaction(user, account, transaction) ? (
                            <DebtTransactionActions
                              t={t}
                              transactionId={transaction.id}
                              editHref={`/finance/miner-advances/${account.id}?edit=${transaction.id}`}
                              deleteConfirm={
                                transaction.status === "APPROVED"
                                  ? t.finance.debts.deleteApprovedConfirm
                                  : undefined
                              }
                            />
                          ) : (
                            <span className="text-muted">—</span>
                          )}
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
            <section className="card print-hidden">
              <div className="border-b border-line px-5 py-4 sm:px-6">
                <h2 className="section-title">{t.finance.overview.pendingDebts}</h2>
              </div>
              <ul className="divide-y divide-line">
                {pending.map((transaction) => {
                  const clearance = clearanceByTransaction.get(transaction.id);
                  return (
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
                      {clearance ? (
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <StatusBadge
                              status={clearanceStatusKey(clearance.status)}
                              label={t.finance.clearance.statuses[clearance.status]}
                            />
                            {canOpenClearance ? (
                              <Link
                                href={`/finance/clearance/${clearance.id}`}
                                className="font-mono text-[10.5px] font-semibold text-navy hover:underline"
                              >
                                FC-{String(clearance.seq).padStart(5, "0")}
                              </Link>
                            ) : null}
                          </div>
                          {clearance.status === "PENDING" && canDecideClearance(user, clearance.requestedById) ? (
                            <ClearanceDecisionForm
                              t={t}
                              clearanceId={clearance.id}
                              returnTo={`/finance/miner-advances/${account.id}`}
                            />
                          ) : clearance.status === "PENDING" ? (
                            <p className="text-[11.5px] text-muted">
                              {clearance.requestedById === user.id ? t.finance.debts.selfApprove : t.finance.debts.awaitingApproval}
                            </p>
                          ) : null}
                        </div>
                      ) : (
                        <p className="text-[11.5px] text-muted">{t.finance.debts.awaitingApproval}</p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          {clearanceHistory.length > 0 ? (
            <section className="space-y-4">
              <h2 className="section-title">{t.finance.clearance.history}</h2>
              <div className="grid gap-4 xl:grid-cols-2">
                {clearanceHistory.map(({ transaction, clearance }) => (
                  <div key={clearance.id} className="space-y-2">
                    <p className="px-1 text-[12px] font-semibold text-ink">
                      {t.finance.debts.transactionTypes[transaction.type]} · {formatTzs(transaction.amount)}
                      {transaction.reference ? ` · ${transaction.reference}` : ""}
                    </p>
                    <ClearanceStatusCard
                      t={t}
                      locale={locale}
                      canOpen={canOpenClearance}
                      clearance={clearance}
                    />
                  </div>
                ))}
              </div>
            </section>
          ) : null}
        </div>

        <aside className="space-y-5">
          {editingAccount ? (
            <div className="print-hidden">
              <DebtorAccountForm
                t={t}
                fixedType="MINER"
                account={editingAccount}
                cancelHref={`/finance/miner-advances/${account.id}`}
              />
            </div>
          ) : null}

          <section className="card print-hidden">
            <div className="border-b border-line px-5 py-4">
              <div className="flex items-center gap-2">
                <HandCoins className="h-4 w-4 text-orange-600" aria-hidden />
                <h2 className="section-title">{editingTransaction ? t.common.edit : t.finance.debts.newTransaction}</h2>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-muted">
                {editingTransaction
                  ? `${t.finance.debts.transactionTypes[editingTransaction.type]} · ${formatTzs(Number(editingTransaction.amount))}`
                  : t.finance.debts.advanceNote}
              </p>
              {editingApproved ? (
                <p className="mt-1.5 text-[11.5px] leading-5 font-medium text-orange-700">
                  {t.finance.debts.approvedEditNote}
                </p>
              ) : null}
            </div>
            <div className="p-5">
              {canCreate ? (
                <>
                  <DebtTransactionForm
                    t={t}
                    accountId={account.id}
                    defaultType="ADVANCE"
                    transaction={editingTransaction}
                  />
                  {editingTransaction ? (
                    <Link href={`/finance/miner-advances/${account.id}`} className={buttonClasses({ variant: "secondary", className: "mt-3 w-full" })}>
                      {t.common.cancel}
                    </Link>
                  ) : null}
                </>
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
            {canManageAccount ? (
              <DebtorAccountActions
                t={t}
                accountId={account.id}
                editHref={`/finance/miner-advances/${account.id}?editAccount=1`}
                canDelete={canDeleteAccount}
                deleteBlockedNote={t.finance.debts.deleteBlockedNote}
              />
            ) : null}
          </section>

          <Link
            href="/finance/miner-advances"
            className="card flex items-center justify-between px-5 py-3.5 text-[12.5px] font-semibold text-navy transition-colors hover:border-navy-200 print-hidden"
          >
            {t.finance.minerAdvances.title}
          </Link>
        </aside>
      </div>
    </div>
  );
}
