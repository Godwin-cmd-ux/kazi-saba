import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Calculator, ShieldCheck, Wallet } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { StatusBadge } from "@/components/ui/badge";
import { FlashToast } from "@/components/ui/flash-toast";
import { PayrollWorkflow } from "@/components/finance/payroll-forms";
import { ClearanceStatusCard } from "@/components/finance/clearance-status";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { employeeNumber, formatDay, formatDayTime, formatTzs } from "@/lib/hr/format";
import { payrollNumber, payrollPeriodLabel, toAmount } from "@/lib/finance/format";
import { financeStatusKey } from "@/lib/finance/format";
import { sourceClearance } from "@/lib/finance/clearance";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.finance.payroll.detailTitle };
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-line break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

export default async function PayrollRunPage({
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
  assertPageAccess(user, ["finance.payroll.view"]);

  const run = await prisma.payrollRun.findUnique({
    where: { id },
    include: {
      items: {
        include: {
          employee: { select: { id: true, seq: true, fullName: true } },
        },
        orderBy: { employee: { seq: "asc" } },
      },
      createdBy: { select: { fullName: true } },
      approvedBy: { select: { fullName: true } },
      postedBy: { select: { fullName: true } },
    },
  });
  if (!run) notFound();
  const clearance = await sourceClearance(prisma, "payroll_run", run.id);

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const savedMessages: Record<string, string | undefined> = {
    payroll: t.finance.saved.payroll,
    payrollSubmitted: t.finance.saved.payrollSubmitted,
    approved: t.finance.saved.approved,
    rejected: t.finance.saved.rejected,
    recalculated: t.finance.saved.recalculated,
    payrollPosted: t.finance.saved.payrollPosted,
  };
  const savedMessage = query.saved ? savedMessages[query.saved] : undefined;

  const totals = run.items.reduce(
    (acc, item) => {
      acc.gross += toAmount(item.grossSalary);
      acc.paye += toAmount(item.paye);
      acc.nssfEmployee += toAmount(item.nssfEmployee);
      acc.recovery += toAmount(item.advanceRecovery);
      acc.otherDeductions += toAmount(item.otherDeductions);
      acc.net += toAmount(item.netSalary);
      acc.employerCost += toAmount(item.employerCost);
      return acc;
    },
    { gross: 0, paye: 0, nssfEmployee: 0, recovery: 0, otherDeductions: 0, net: 0, employerCost: 0 },
  );
  const deductions = totals.paye + totals.nssfEmployee + totals.recovery + totals.otherDeductions;

  const latestBand = await prisma.payrollTaxBand.findFirst({
    orderBy: { effectiveFrom: "desc" },
    select: { effectiveFrom: true },
  });
  const bands = latestBand
    ? await prisma.payrollTaxBand.findMany({
        where: { effectiveFrom: latestBand.effectiveFrom },
        orderBy: { sortOrder: "asc" },
      })
    : [];
  const settings = await prisma.financeSetting.findMany({
    where: { key: { in: ["NSSF_EMPLOYEE_RATE", "NSSF_EMPLOYER_RATE", "VAT_RATE"] } },
    orderBy: { key: "asc" },
  });

  const canSubmit = canDo(user, "finance.payroll.create");
  const canPost = clearance?.status === "CLEARED" && canDo(user, "finance.payroll.post");

  return (
    <div className="mx-auto max-w-[1300px] space-y-5">
      <ReportPrintHeader
        title={`${t.finance.payroll.detailTitle} ${payrollPeriodLabel(run.year, run.month, localeKey)}`}
        filters={[payrollNumber(run.seq, run.year, run.month), t.finance.statuses[run.status]]}
      />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.finance.eyebrow}
          title={`${t.finance.payroll.detailTitle} ${payrollPeriodLabel(run.year, run.month, localeKey)}`}
          description={payrollNumber(run.seq, run.year, run.month)}
          backHref="/finance/payroll"
          backLabel={t.finance.payroll.title}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={financeStatusKey(run.status)} label={t.finance.statuses[run.status]} />
              <PrintReportButton label={t.common.print} />
            </div>
          }
        />
      </div>

      {savedMessage ? <FlashToast>{savedMessage}</FlashToast> : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: t.finance.payroll.gross, value: totals.gross, tone: "text-navy" },
          { label: t.finance.payroll.deductions, value: deductions, tone: "text-danger" },
          { label: t.finance.payroll.net, value: totals.net, tone: "text-success" },
          { label: t.finance.payroll.employerCost, value: totals.employerCost, tone: "text-navy" },
        ].map((card) => (
          <section key={card.label} className="card p-4 sm:p-5">
            <p className="text-[12px] font-medium text-muted">{card.label}</p>
            <p className={`mt-1.5 text-[20px] font-bold leading-none ${card.tone}`}>{formatTzs(card.value)}</p>
          </section>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.finance.common.details}</h2>
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail label={t.finance.payroll.runNumber} value={<span className="font-mono text-[12px]">{payrollNumber(run.seq, run.year, run.month)}</span>} />
              <Detail label={t.finance.common.period} value={payrollPeriodLabel(run.year, run.month, localeKey)} />
              <Detail label={t.finance.common.createdBy} value={run.createdBy.fullName} />
              <Detail label={t.finance.common.submittedOn} value={run.submittedAt ? formatDayTime(run.submittedAt, localeKey) : null} />
              {run.approvedBy && run.approvedAt ? (
                <Detail
                  label={t.finance.common.approvedBy}
                  value={`${run.approvedBy.fullName} · ${formatDay(run.approvedAt, localeKey)}`}
                />
              ) : null}
              {run.postedBy && run.postedAt ? (
                <Detail
                  label={t.finance.common.posted}
                  value={`${run.postedBy.fullName} · ${formatDay(run.postedAt, localeKey)}`}
                />
              ) : null}
              {run.notes ? <Detail label={t.finance.common.notes} value={run.notes} /> : null}
            </dl>
            {run.decisionNote ? (
              <div className="border-t border-line px-5 py-3.5 sm:px-6">
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted">{t.finance.common.decisionNote}</p>
                <p className="mt-0.5 text-[12.5px] text-ink">{run.decisionNote}</p>
              </div>
            ) : null}
          </section>

          <section className="card overflow-hidden">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.finance.payroll.payslips}</h2>
            </div>
            {run.items.length === 0 ? (
              <p className="px-5 py-8 text-center text-[12.5px] text-muted">{t.finance.payroll.noItems}</p>
            ) : (
              <Table minWidth="min-w-[980px]">
                <thead>
                  <tr>
                    <Th>{t.finance.common.employee}</Th>
                    <Th align="right">{t.finance.payroll.gross}</Th>
                    <Th align="right">{t.finance.payroll.paye}</Th>
                    <Th align="right">{t.finance.payroll.nssfEmployee}</Th>
                    <Th align="right">{t.finance.payroll.advanceRecovery}</Th>
                    <Th align="right">{t.finance.payroll.netSalary}</Th>
                  </tr>
                </thead>
                <tbody>
                  {run.items.map((item) => (
                    <Tr key={item.id}>
                      <Td>
                        <Link
                          href={`/finance/payroll/${run.id}/${item.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {item.employee.fullName}
                        </Link>
                        <p className="mt-0.5 font-mono text-[11px] text-muted">{employeeNumber(item.employee.seq)}</p>
                      </Td>
                      <Td align="right" className="text-ink">{formatTzs(item.grossSalary)}</Td>
                      <Td align="right" className="text-muted">{formatTzs(item.paye)}</Td>
                      <Td align="right" className="text-muted">{formatTzs(item.nssfEmployee)}</Td>
                      <Td align="right" className="text-muted">{formatTzs(item.advanceRecovery)}</Td>
                      <Td align="right" className="font-semibold text-navy">{formatTzs(item.netSalary)}</Td>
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
              <ShieldCheck className="h-4 w-4 text-navy" aria-hidden />
              <h2 className="section-title">{t.finance.common.actions}</h2>
            </div>
            <div className="p-5">
              {run.status === "SUBMITTED" ? (
                <p className="mb-3 text-[12px] leading-5 text-muted">{t.finance.clearance.pending}</p>
              ) : null}
              {run.status === "APPROVED" && clearance?.status !== "CLEARED" ? (
                <p className="mb-3 text-[12px] leading-5 text-muted">{t.finance.clearance.pending}</p>
              ) : null}
              {run.status === "APPROVED" && clearance?.status === "CLEARED" ? (
                <p className="mb-3 text-[12px] leading-5 text-muted">{t.finance.payroll.awaitingPosting}</p>
              ) : null}
              <PayrollWorkflow
                t={t}
                runId={run.id}
                status={run.status}
                canSubmit={canSubmit}
                canPost={canPost}
              />
            </div>
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4">
              <div className="flex items-center gap-2">
                <Calculator className="h-4 w-4 text-orange-600" aria-hidden />
                <h2 className="section-title">{t.finance.payroll.reviewTitle}</h2>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-muted">{t.finance.payroll.reviewBody}</p>
            </div>
            <div className="space-y-4 p-5">
              {bands.length > 0 ? (
                <div>
                  <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.1em] text-muted">
                    {t.finance.payroll.paye}
                  </p>
                  <ul className="divide-y divide-line text-[12px]">
                    {bands.map((band) => (
                      <li key={band.id} className="flex items-center justify-between gap-2 py-2">
                        <span className="min-w-0">
                          <span className="block truncate font-medium text-ink">{band.label}</span>
                          <span className="text-[11px] text-muted">
                            {formatTzs(band.lowerBound)} – {band.upperBound ? formatTzs(band.upperBound) : "∞"} ·{" "}
                            {formatTzs(band.fixedAmount)} + {(toAmount(band.rate) * 100).toFixed(1)}%
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="text-[12px] text-muted">{t.finance.payroll.noItems}</p>
              )}
              {settings.length > 0 ? (
                <div className="border-t border-line pt-3">
                  <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.1em] text-muted">
                    {t.finance.payroll.employer}
                  </p>
                  <ul className="space-y-1.5 text-[12px]">
                    {settings.map((setting) => (
                      <li key={setting.id} className="flex items-center justify-between gap-2">
                        <span className="text-muted">{setting.label}</span>
                        <span className="font-semibold tabular-nums text-navy">
                          {(toAmount(setting.value) * 100).toFixed(2)}%
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </section>

          <ClearanceStatusCard
            clearance={clearance}
            t={t}
            locale={locale}
            canOpen={canDo(user, "finance.clearance.view")}
          />

          <Link
            href="/finance/payroll"
            className="card flex items-center justify-between px-5 py-3.5 text-[12.5px] font-semibold text-navy transition-colors hover:border-navy-200 print-hidden"
          >
            <span className="flex items-center gap-2">
              <Wallet className="h-4 w-4" aria-hidden />
              {t.finance.payroll.title}
            </span>
          </Link>
        </aside>
      </div>
    </div>
  );
}
