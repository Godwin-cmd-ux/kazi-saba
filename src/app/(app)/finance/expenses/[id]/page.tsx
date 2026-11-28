import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FileCheck2, ReceiptText, ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { FlashToast } from "@/components/ui/flash-toast";
import { ExpenseWorkflow } from "@/components/finance/expense-forms";
import { ClearanceStatusCard } from "@/components/finance/clearance-status";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatDay, formatTzs } from "@/lib/hr/format";
import { expenseNumber, financeStatusKey } from "@/lib/finance/format";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { sourceClearance } from "@/lib/finance/clearance";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.finance.expenses.detailTitle };
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-line break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

export default async function ExpenseDetailPage({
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
  assertPageAccess(user, ["finance.expenses.view"]);

  const expense = await prisma.expense.findUnique({
    where: { id },
    include: {
      department: { select: { name: true, nameSw: true } },
      createdBy: { select: { fullName: true } },
      approvedBy: { select: { fullName: true } },
      paidBy: { select: { fullName: true } },
    },
  });
  if (!expense) notFound();
  const clearance = await sourceClearance(prisma, "expense", expense.id);

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const savedMessages: Record<string, string | undefined> = {
    expense: t.finance.saved.expense,
    approved: t.finance.saved.approved,
    rejected: t.finance.saved.rejected,
    expensePaid: t.finance.saved.expensePaid,
  };
  const savedMessage = query.saved ? savedMessages[query.saved] : undefined;

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <ReportPrintHeader
        title={`${t.finance.expenses.detailTitle} ${expenseNumber(expense.seq, expense.expenseDate)}`}
        filters={[expense.payee, t.finance.statuses[expense.status]]}
      />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.finance.eyebrow}
          title={`${t.finance.expenses.detailTitle} ${expenseNumber(expense.seq, expense.expenseDate)}`}
          description={expense.payee}
          backHref="/finance/expenses"
          backLabel={t.finance.expenses.title}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={financeStatusKey(expense.status)} label={t.finance.statuses[expense.status]} />
              <PrintReportButton label={t.common.print} />
            </div>
          }
        />
      </div>

      {savedMessage ? <FlashToast>{savedMessage}</FlashToast> : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.finance.common.details}</h2>
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail
                label={t.finance.expenses.number}
                value={<span className="font-mono text-[12px]">{expenseNumber(expense.seq, expense.expenseDate)}</span>}
              />
              <Detail label={t.finance.expenses.expenseDate} value={formatDay(expense.expenseDate, localeKey)} />
              <Detail
                label={t.finance.expenses.category}
                value={
                  t.finance.expenses.categories[expense.category as keyof typeof t.finance.expenses.categories] ??
                  expense.category
                }
              />
              <Detail label={t.finance.expenses.payee} value={expense.payee} />
              <Detail
                label={t.finance.expenses.department}
                value={expense.department ? (locale === "sw" ? expense.department.nameSw : expense.department.name) : null}
              />
              <Detail label={t.finance.common.createdBy} value={expense.createdBy.fullName} />
              {expense.approvedBy && expense.approvedAt ? (
                <Detail
                  label={t.finance.common.approvedBy}
                  value={`${expense.approvedBy.fullName} · ${formatDay(expense.approvedAt, localeKey)}`}
                />
              ) : null}
              {expense.paidBy && expense.paidAt ? (
                <Detail
                  label={t.finance.common.paidBy}
                  value={`${expense.paidBy.fullName} · ${formatDay(expense.paidAt, localeKey)}`}
                />
              ) : null}
              {expense.paymentMethod ? (
                <Detail label={t.finance.expenses.paymentMethod} value={t.finance.methods[expense.paymentMethod]} />
              ) : null}
              {expense.paymentReference ? (
                <Detail label={t.finance.expenses.paymentReference} value={expense.paymentReference} />
              ) : null}
              {expense.supportingRef ? (
                <Detail label={t.finance.expenses.supporting} value={expense.supportingRef} />
              ) : null}
            </dl>
            <div className="border-t border-line px-5 py-4 sm:px-6">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-medium text-muted">{t.finance.expenses.amount}</span>
                <span className="text-[18px] font-bold tabular-nums text-navy">{formatTzs(expense.amount)}</span>
              </div>
            </div>
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.finance.common.description}</h2>
            </div>
            <div className="p-5 sm:p-6">
              <p className="whitespace-pre-line text-[13px] leading-6 text-ink">{expense.description}</p>
            </div>
          </section>

          {expense.status === "REJECTED" && expense.decisionNote ? (
            <section className="card">
              <div className="border-b border-line px-5 py-4 sm:px-6">
                <h2 className="section-title">{t.finance.common.decisionNote}</h2>
              </div>
              <div className="p-5 sm:p-6">
                <p className="text-[12.5px] text-danger">{expense.decisionNote}</p>
              </div>
            </section>
          ) : null}
        </div>

        <aside className="space-y-5">
          <section className="card print-hidden">
            <div className="flex items-center gap-2 border-b border-line px-5 py-4">
              {expense.status === "PAID" ? (
                <FileCheck2 className="h-4 w-4 text-success" aria-hidden />
              ) : expense.status === "APPROVED" ? (
                <ReceiptText className="h-4 w-4 text-orange-600" aria-hidden />
              ) : (
                <ShieldCheck className="h-4 w-4 text-navy" aria-hidden />
              )}
              <h2 className="section-title">{t.finance.common.actions}</h2>
            </div>
            <div className="p-5">
              {expense.status === "SUBMITTED" ? (
                <p className="text-[12.5px] text-muted">{t.finance.clearance.pending}</p>
              ) : expense.status === "APPROVED" ? (
                clearance?.status === "CLEARED" && canDo(user, "finance.expenses.create") ? (
                  <>
                    <p className="mb-3 text-[12px] leading-5 text-muted">{t.finance.expenses.awaitingPayment}</p>
                    <ExpenseWorkflow t={t} expenseId={expense.id} canPay />
                  </>
                ) : (
                  <p className="text-[12.5px] text-muted">{t.finance.clearance.pending}</p>
                )
              ) : expense.status === "PAID" ? (
                <p className="text-[12.5px] leading-5 text-muted">{t.finance.expenses.paidNote}</p>
              ) : (
                <p className="text-[12.5px] leading-5 text-muted">{t.finance.statuses.REJECTED}</p>
              )}
            </div>
          </section>

          <ClearanceStatusCard
            clearance={clearance}
            t={t}
            locale={locale}
            canOpen={canDo(user, "finance.clearance.view")}
          />

          <Link
            href="/finance/expenses"
            className="card flex items-center justify-between px-5 py-3.5 text-[12.5px] font-semibold text-navy transition-colors hover:border-navy-200 print-hidden"
          >
            {t.finance.expenses.title}
          </Link>
        </aside>
      </div>
    </div>
  );
}
