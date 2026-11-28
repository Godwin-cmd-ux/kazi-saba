import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ReportPageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { employeeNumber, formatTzs } from "@/lib/hr/format";
import {
  financeStatusKey,
  payrollNumber,
  payrollPeriodLabel,
  salaryAdvanceNumber,
} from "@/lib/finance/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.finance.payroll.itemTitle };
}

function Line({
  label,
  value,
  tone = "text-ink",
  strong = false,
}: {
  label: string;
  value: React.ReactNode;
  tone?: string;
  strong?: boolean;
}) {
  return (
    <div className={`flex items-center justify-between gap-3 py-2 text-[13px] ${strong ? "font-semibold" : ""}`}>
      <span className={strong ? "text-navy" : "text-muted"}>{label}</span>
      <span className={`tabular-nums ${tone}`}>{value}</span>
    </div>
  );
}

export default async function PayslipPage({
  params,
}: {
  params: Promise<{ id: string; itemId: string }>;
}) {
  const [{ t, locale }, user, { id, itemId }] = await Promise.all([
    getDictionary(),
    requireUser(),
    params,
  ]);
  assertPageAccess(user, ["finance.payroll.view"]);

  const item = await prisma.payrollItem.findUnique({
    where: { id: itemId },
    include: {
      run: true,
      employee: {
        select: {
          id: true,
          seq: true,
          fullName: true,
          phone: true,
          department: { select: { name: true, nameSw: true } },
          position: { select: { title: true, titleSw: true } },
        },
      },
      recoveries: {
        include: { advance: { select: { id: true, seq: true, requestDate: true } } },
      },
    },
  });
  if (!item || item.runId !== id) notFound();

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const earnings = [
    { label: t.finance.payroll.basicSalary, value: item.basicSalary },
    { label: t.finance.payroll.taxableAllowances, value: item.taxableAllowances },
    { label: t.finance.payroll.nonTaxableAllowances, value: item.nonTaxableAllowances },
    { label: t.finance.payroll.overtime, value: item.overtime },
    { label: t.finance.payroll.bonus, value: item.bonus },
    { label: t.finance.payroll.otherEarnings, value: item.otherEarnings },
  ].filter((row) => Number(row.value.toString()) !== 0 || row.label === t.finance.payroll.basicSalary);

  return (
    <div className="mx-auto max-w-[900px] space-y-5">
      <ReportPageHeader
        eyebrow={t.finance.eyebrow}
        title={t.finance.payroll.itemTitle}
        description={`${item.employee.fullName} · ${payrollPeriodLabel(item.run.year, item.run.month, localeKey)}`}
        backHref={`/finance/payroll/${item.run.id}`}
        backLabel={payrollPeriodLabel(item.run.year, item.run.month, localeKey)}
        printTitle={t.finance.payroll.itemTitle}
        printLabel={t.common.print}
        printPeriod={payrollPeriodLabel(item.run.year, item.run.month, localeKey)}
        printFilters={[
          item.employee.fullName,
          employeeNumber(item.employee.seq),
          payrollNumber(item.run.seq, item.run.year, item.run.month),
        ]}
        actions={<StatusBadge status={financeStatusKey(item.run.status)} label={t.finance.statuses[item.run.status]} />}
      />

      <div className="grid gap-5 md:grid-cols-2">
        <section className="card">
          <div className="border-b border-line px-5 py-4 sm:px-6">
            <h2 className="section-title">{t.finance.common.employee}</h2>
          </div>
          <dl className="space-y-2 p-5 text-[13px] sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted">{t.finance.common.employee}</dt>
              <dd className="font-semibold text-navy">{item.employee.fullName}</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted">{t.finance.salaryAdvances.number}</dt>
              <dd className="font-mono text-[11.5px] text-muted">{employeeNumber(item.employee.seq)}</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted">{t.finance.common.department}</dt>
              <dd className="text-ink">
                {locale === "sw" ? item.employee.department.nameSw : item.employee.department.name}
              </dd>
            </div>
            {item.employee.position ? (
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted">{t.finance.payroll.run}</dt>
                <dd className="text-ink">
                  {locale === "sw" ? item.employee.position.titleSw : item.employee.position.title}
                </dd>
              </div>
            ) : null}
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted">{t.finance.payroll.runNumber}</dt>
              <dd className="font-mono text-[11.5px] text-muted">
                {payrollNumber(item.run.seq, item.run.year, item.run.month)}
              </dd>
            </div>
          </dl>
        </section>

        <section className="card">
          <div className="border-b border-line px-5 py-4 sm:px-6">
            <h2 className="section-title">{t.finance.payroll.net}</h2>
          </div>
          <div className="p-5 sm:p-6">
            <Line label={t.finance.payroll.grossSalary} value={formatTzs(item.grossSalary)} strong tone="text-navy" />
            <div className="my-2 border-t border-line" />
            <Line label={t.finance.payroll.paye} value={`−${formatTzs(item.paye)}`} tone="text-danger" />
            <Line label={t.finance.payroll.nssfEmployee} value={`−${formatTzs(item.nssfEmployee)}`} tone="text-danger" />
            <Line label={t.finance.payroll.advanceRecovery} value={`−${formatTzs(item.advanceRecovery)}`} tone="text-danger" />
            <Line label={t.finance.payroll.otherDeductions} value={`−${formatTzs(item.otherDeductions)}`} tone="text-danger" />
            <div className="my-2 border-t border-line" />
            <Line label={t.finance.payroll.netSalary} value={formatTzs(item.netSalary)} strong tone="text-success" />
            <div className="mt-3 rounded-lg bg-canvas px-4 py-3 text-[12px] text-muted">
              <div className="flex items-center justify-between gap-3">
                <span>{t.finance.payroll.nssfEmployer}</span>
                <span className="font-semibold tabular-nums text-ink">{formatTzs(item.nssfEmployer)}</span>
              </div>
              <div className="mt-1.5 flex items-center justify-between gap-3">
                <span>{t.finance.payroll.employerCost}</span>
                <span className="font-semibold tabular-nums text-ink">{formatTzs(item.employerCost)}</span>
              </div>
            </div>
          </div>
        </section>
      </div>

      <section className="card">
        <div className="border-b border-line px-5 py-4 sm:px-6">
          <h2 className="section-title">{t.finance.payroll.grossSalary}</h2>
        </div>
        <div className="p-5 sm:p-6">
          {earnings.map((row) => (
            <Line key={row.label} label={row.label} value={formatTzs(row.value)} />
          ))}
          <div className="my-2 border-t border-line" />
          <Line label={t.finance.payroll.grossSalary} value={formatTzs(item.grossSalary)} strong tone="text-navy" />
        </div>
      </section>

      {item.recoveries.length > 0 ? (
        <section className="card">
          <div className="border-b border-line px-5 py-4 sm:px-6">
            <h2 className="section-title">{t.finance.salaryAdvances.recoveryTitle}</h2>
          </div>
          <ul className="divide-y divide-line px-5 py-2 sm:px-6">
            {item.recoveries.map((recovery) => (
              <li key={recovery.id} className="flex items-center justify-between gap-3 py-3 text-[12.5px]">
                <Link
                  href={`/finance/salary-advances/${recovery.advance.id}`}
                  className="font-mono text-[11.5px] text-navy hover:text-orange-700 hover:underline"
                >
                  {salaryAdvanceNumber(recovery.advance.seq, recovery.advance.requestDate)}
                </Link>
                <span className="font-semibold tabular-nums text-navy">{formatTzs(recovery.amount)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
