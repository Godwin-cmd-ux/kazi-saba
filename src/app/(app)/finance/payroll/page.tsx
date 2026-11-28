import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Wallet } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatTzs } from "@/lib/hr/format";
import { financeStatusKey, payrollNumber, payrollPeriodLabel, toAmount } from "@/lib/finance/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.finance.payroll.title };
}

export default async function PayrollPage({
  searchParams,
}: {
  searchParams: Promise<{ print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  const printing = params.print === "1";
  assertPageAccess(user, ["finance.payroll.view"]);

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const runs = await prisma.payrollRun.findMany({
    include: {
      items: { select: { grossSalary: true, netSalary: true } },
    },
    orderBy: [{ year: "desc" }, { month: "desc" }],
    take: printing ? undefined : 24,
  });

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPrintHeader title={t.finance.payroll.title} />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.finance.eyebrow}
          title={t.finance.payroll.title}
          description={t.finance.payroll.body}
          backHref="/finance"
          backLabel={t.finance.back}
          actions={
            <>
              <PrintReportButton label={t.common.print} />
              {canDo(user, "finance.payroll.create") ? (
                <Link href="/finance/payroll/new" className={buttonClasses()}>
                  <Plus className="h-4 w-4" aria-hidden />
                  {t.finance.payroll.new}
                </Link>
              ) : null}
            </>
          }
        />
      </div>

      <section className="card overflow-hidden">
        {runs.length === 0 ? (
          <EmptyState icon={Wallet} title={t.finance.payroll.empty} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[980px]">
                <thead>
                  <tr>
                    <Th>{t.finance.payroll.runNumber}</Th>
                    <Th>{t.finance.common.period}</Th>
                    <Th align="right">{t.finance.payroll.employeesCount}</Th>
                    <Th align="right">{t.finance.payroll.gross}</Th>
                    <Th align="right">{t.finance.payroll.net}</Th>
                    <Th>{t.finance.common.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {runs.map((run) => {
                    const gross = run.items.reduce((sum, item) => sum + toAmount(item.grossSalary), 0);
                    const net = run.items.reduce((sum, item) => sum + toAmount(item.netSalary), 0);
                    return (
                      <Tr key={run.id}>
                        <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                          <Link
                            href={`/finance/payroll/${run.id}`}
                            className="hover:text-orange-700 hover:underline"
                          >
                            {payrollNumber(run.seq, run.year, run.month)}
                          </Link>
                        </Td>
                        <Td>
                          <Link
                            href={`/finance/payroll/${run.id}`}
                            className="font-semibold text-navy hover:text-orange-700 hover:underline"
                          >
                            {payrollPeriodLabel(run.year, run.month, localeKey)}
                          </Link>
                        </Td>
                        <Td align="right" className="text-muted">{run.items.length}</Td>
                        <Td align="right" className="text-muted">{formatTzs(gross)}</Td>
                        <Td align="right" className="font-semibold text-navy">{formatTzs(net)}</Td>
                        <Td>
                          <StatusBadge status={financeStatusKey(run.status)} label={t.finance.statuses[run.status]} />
                        </Td>
                      </Tr>
                    );
                  })}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {runs.map((run) => {
                const net = run.items.reduce((sum, item) => sum + toAmount(item.netSalary), 0);
                return (
                  <li key={run.id} className="px-5 py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Link href={`/finance/payroll/${run.id}`} className="text-[13.5px] font-semibold text-navy">
                          {payrollPeriodLabel(run.year, run.month, localeKey)}
                        </Link>
                        <p className="mt-0.5 font-mono text-[11px] text-muted">
                          {payrollNumber(run.seq, run.year, run.month)}
                        </p>
                      </div>
                      <StatusBadge status={financeStatusKey(run.status)} label={t.finance.statuses[run.status]} />
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[12px]">
                      <Badge tone="neutral">
                        {run.items.length} {t.finance.payroll.employeesCount}
                      </Badge>
                      <span className="font-semibold tabular-nums text-navy">{formatTzs(net)}</span>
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
