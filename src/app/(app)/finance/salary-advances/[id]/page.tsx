import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Banknote, Undo2, UserRound } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { StatusBadge } from "@/components/ui/badge";
import { FlashToast } from "@/components/ui/flash-toast";
import { SalaryAdvanceWorkflow } from "@/components/finance/salary-advance-forms";
import { ClearanceStatusCard } from "@/components/finance/clearance-status";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { employeeNumber, formatDay, formatDayTime, formatTzs } from "@/lib/hr/format";
import { salaryAdvanceBalance } from "@/lib/finance/ledger";
import { actualSalaryAdvanceOutstanding } from "@/lib/finance/visibility";
import { sourceClearance } from "@/lib/finance/clearance";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import {
  financeStatusKey,
  payrollNumber,
  payrollPeriodLabel,
  salaryAdvanceNumber,
  toAmount,
} from "@/lib/finance/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.finance.salaryAdvances.detailTitle };
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-line break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

export default async function SalaryAdvanceDetailPage({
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
  assertPageAccess(user, ["finance.salary_advances.view"]);

  const advance = await prisma.salaryAdvance.findUnique({
    where: { id },
    include: {
      employee: {
        select: { id: true, seq: true, fullName: true, phone: true, department: { select: { name: true, nameSw: true } } },
      },
      createdBy: { select: { fullName: true } },
      decidedBy: { select: { fullName: true } },
      paidBy: { select: { fullName: true } },
      recoveries: {
        include: {
          payrollItem: {
            select: { id: true, runId: true, run: { select: { seq: true, year: true, month: true } } },
          },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!advance) notFound();
  const clearance = await sourceClearance(prisma, "salary_advance", advance.id);

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const savedMessages: Record<string, string | undefined> = {
    salaryAdvance: t.finance.saved.salaryAdvance,
    approved: t.finance.saved.approved,
    rejected: t.finance.saved.rejected,
    salaryAdvancePaid: t.finance.saved.salaryAdvancePaid,
  };
  const savedMessage = query.saved ? savedMessages[query.saved] : undefined;

  const postedBalance =
    advance.status === "PAID" || advance.status === "CLOSED"
      ? await salaryAdvanceBalance(prisma, advance.id)
      : 0;
  const outstanding = actualSalaryAdvanceOutstanding(advance.status, postedBalance);
  const recovered =
    advance.status === "PAID" || advance.status === "CLOSED"
      ? Math.max(0, toAmount(advance.amount) - outstanding)
      : 0;
  const installment = toAmount(advance.amount) / Math.max(1, advance.recoveryMonths);

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <ReportPrintHeader
        title={`${t.finance.salaryAdvances.detailTitle} ${salaryAdvanceNumber(advance.seq, advance.requestDate)}`}
        filters={[advance.employee.fullName, t.finance.statuses[advance.status]]}
      />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.finance.eyebrow}
          title={`${t.finance.salaryAdvances.detailTitle} ${salaryAdvanceNumber(advance.seq, advance.requestDate)}`}
          description={advance.employee.fullName}
          backHref="/finance/salary-advances"
          backLabel={t.finance.salaryAdvances.title}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={financeStatusKey(advance.status)} label={t.finance.statuses[advance.status]} />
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
                label={t.finance.salaryAdvances.number}
                value={<span className="font-mono text-[12px]">{salaryAdvanceNumber(advance.seq, advance.requestDate)}</span>}
              />
              <Detail label={t.finance.salaryAdvances.requestDate} value={formatDay(advance.requestDate, localeKey)} />
              <Detail
                label={t.finance.salaryAdvances.employee}
                value={
                  <Link href={`/management/employees/${advance.employee.id}`} className="text-navy hover:text-orange-700 hover:underline">
                    {employeeNumber(advance.employee.seq)} · {advance.employee.fullName}
                  </Link>
                }
              />
              <Detail
                label={t.finance.common.department}
                value={
                  locale === "sw" ? advance.employee.department.nameSw : advance.employee.department.name
                }
              />
              <Detail label={t.finance.salaryAdvances.recoveryMonths} value={String(advance.recoveryMonths)} />
              <Detail label={t.finance.salaryAdvances.installment} value={formatTzs(installment)} />
              <Detail label={t.finance.common.createdBy} value={advance.createdBy.fullName} />
              {advance.decidedBy && advance.decidedAt ? (
                <Detail
                  label={t.finance.common.decisionBy}
                  value={`${advance.decidedBy.fullName} · ${formatDay(advance.decidedAt, localeKey)}`}
                />
              ) : null}
              {advance.paidBy && advance.paidAt ? (
                <Detail
                  label={t.finance.common.paidBy}
                  value={`${advance.paidBy.fullName} · ${formatDay(advance.paidAt, localeKey)}`}
                />
              ) : null}
              {advance.paymentReference ? (
                <Detail label={t.finance.salaryAdvances.paymentReference} value={advance.paymentReference} />
              ) : null}
              {advance.purpose ? <Detail label={t.finance.salaryAdvances.purpose} value={advance.purpose} /> : null}
            </dl>
            <div className="grid gap-4 border-t border-line px-5 py-4 sm:grid-cols-3 sm:px-6">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
                  {t.finance.salaryAdvances.amount}
                </p>
                <p className="mt-0.5 text-[17px] font-bold tabular-nums text-navy">{formatTzs(advance.amount)}</p>
              </div>
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
                  {t.finance.salaryAdvances.recovered}
                </p>
                <p className="mt-0.5 text-[17px] font-bold tabular-nums text-success">{formatTzs(recovered)}</p>
              </div>
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
                  {t.finance.salaryAdvances.outstanding}
                </p>
                <p className={`mt-0.5 text-[17px] font-bold tabular-nums ${outstanding > 0.005 ? "text-danger" : "text-navy"}`}>{formatTzs(outstanding)}</p>
              </div>
            </div>
            {advance.status === "REJECTED" && advance.decisionNote ? (
              <div className="border-t border-line px-5 py-3.5 sm:px-6">
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted">{t.finance.common.decisionNote}</p>
                <p className="mt-0.5 text-[12.5px] text-danger">{advance.decisionNote}</p>
              </div>
            ) : null}
          </section>

          <section className="card overflow-hidden">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.finance.salaryAdvances.recoveryTitle}</h2>
              <p className="mt-0.5 text-[12px] leading-5 text-muted">{t.finance.salaryAdvances.recoveryBody}</p>
            </div>
            {advance.recoveries.length === 0 ? (
              <p className="px-5 py-8 text-center text-[12.5px] text-muted">
                {t.finance.salaryAdvances.noRecoveries}
              </p>
            ) : (
              <Table minWidth="min-w-[620px]">
                <thead>
                  <tr>
                    <Th>{t.finance.salaryAdvances.payrollItem}</Th>
                    <Th>{t.finance.common.period}</Th>
                    <Th>{t.finance.common.recorded}</Th>
                    <Th align="right">{t.finance.common.amount}</Th>
                  </tr>
                </thead>
                <tbody>
                  {advance.recoveries.map((recovery) => (
                    <Tr key={recovery.id}>
                      <Td>
                        <Link
                          href={`/finance/payroll/${recovery.payrollItem.runId}/${recovery.payrollItem.id}`}
                          className="font-mono text-[11px] text-navy hover:text-orange-700 hover:underline"
                        >
                          {payrollNumber(recovery.payrollItem.run.seq, recovery.payrollItem.run.year, recovery.payrollItem.run.month)}
                        </Link>
                      </Td>
                      <Td className="text-muted">
                        {payrollPeriodLabel(recovery.payrollItem.run.year, recovery.payrollItem.run.month, localeKey)}
                      </Td>
                      <Td className="text-muted">{formatDayTime(recovery.createdAt, localeKey)}</Td>
                      <Td align="right" className="font-semibold text-navy">{formatTzs(recovery.amount)}</Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </section>
        </div>

        <aside className="space-y-5">
          <section className="card print-hidden">
            <div className="flex items-center gap-2 border-b border-line px-5 py-4">
              {advance.status === "PAID" ? (
                <Undo2 className="h-4 w-4 text-navy" aria-hidden />
              ) : (
                <Banknote className="h-4 w-4 text-orange-600" aria-hidden />
              )}
              <h2 className="section-title">{t.finance.common.actions}</h2>
            </div>
            <div className="p-5">
              {advance.status === "PENDING" ? (
                <p className="text-[12.5px] text-muted">{t.finance.clearance.pending}</p>
              ) : advance.status === "APPROVED" ? (
                clearance?.status === "CLEARED" && canDo(user, "finance.salary_advances.create") ? (
                  <>
                    <p className="mb-3 text-[12px] leading-5 text-muted">{t.finance.salaryAdvances.awaitingPayment}</p>
                    <SalaryAdvanceWorkflow t={t} advanceId={advance.id} canPay />
                  </>
                ) : (
                  <p className="text-[12.5px] text-muted">{t.finance.clearance.pending}</p>
                )
              ) : advance.status === "PAID" ? (
                <p className="text-[12.5px] leading-5 text-muted">{t.finance.salaryAdvances.recoveryBody}</p>
              ) : advance.status === "CLOSED" ? (
                <p className="text-[12.5px] font-semibold text-success">{t.finance.salaryAdvances.caseClosed}</p>
              ) : (
                <p className="text-[12.5px] leading-5 text-muted">{t.finance.statuses.REJECTED}</p>
              )}
            </div>
          </section>

          <ClearanceStatusCard
            t={t}
            locale={locale}
            canOpen={canDo(user, "finance.clearance.view")}
            clearance={clearance}
          />

          <section className="card p-5">
            <div className="flex items-start gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-navy-100/70 text-navy">
                <UserRound className="h-[18px] w-[18px]" aria-hidden />
              </span>
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-navy">{advance.employee.fullName}</p>
                <p className="mt-1 font-mono text-[11.5px] text-muted">{employeeNumber(advance.employee.seq)}</p>
                <p className="mt-1 text-[12px] text-muted">{advance.employee.phone}</p>
              </div>
            </div>
          </section>

          <Link
            href="/finance/salary-advances"
            className="card flex items-center justify-between px-5 py-3.5 text-[12.5px] font-semibold text-navy transition-colors hover:border-navy-200 print-hidden"
          >
            {t.finance.salaryAdvances.title}
          </Link>
        </aside>
      </div>
    </div>
  );
}
