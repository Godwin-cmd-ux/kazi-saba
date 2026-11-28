import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { FileText } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Field, Input, Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { buttonClasses } from "@/components/ui/button";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { formatDay } from "@/lib/hr/format";
import {
  currentElutionMonth,
  elutionMonthRange,
  elutionNumber,
  engineeringStatusKey,
  formatElutionDateTime,
  formatGrams,
  formatHours,
} from "@/lib/engineering/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.engineering.elution.reportTitle };
}

const STATUSES = ["ESTIMATED", "VERIFIED"] as const;

export default async function ElutionReportPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; status?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["engineering.elution.view"]);

  const x = t.engineering.elution;
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const month = params.month?.trim() || currentElutionMonth();
  const range = elutionMonthRange(month);
  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const where: Prisma.ElutionJobWhereInput = {
    ...(range ? { jobDate: { gte: range.start, lt: range.end } } : {}),
    ...(statusParam ? { status: statusParam } : {}),
  };
  const jobs = range
    ? await prisma.elutionJob.findMany({
        where,
        include: {
          machine: { select: { code: true, name: true } },
          responsibleEmployee: { select: { fullName: true } },
          verifiedBy: { select: { fullName: true } },
        },
        orderBy: [{ jobDate: "asc" }, { startedAt: "asc" }, { seq: "asc" }],
      })
    : [];
  const totalHours = jobs.reduce((sum, job) => sum + Number(job.totalHours ?? 0), 0);
  const hoursIncomplete = jobs.some((job) => job.totalHours === null);
  const period = range
    ? new Intl.DateTimeFormat(localeKey, { month: "long", year: "numeric", timeZone: "UTC" }).format(range.start)
    : month;
  const filterLabels = [
    `${x.month}: ${period}`,
    ...(statusParam ? [`${x.status}: ${x.statuses[statusParam]}`] : []),
  ];

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <ReportPrintHeader title={x.reportTitle} period={period} filters={filterLabels} />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.engineering.eyebrow}
          title={x.reportTitle}
          description={x.startMonthNote}
          backHref="/engineering/elution"
          backLabel={x.backToList}
          actions={range ? <PrintReportButton label={t.common.print} /> : null}
        />
      </div>

      <form method="get" className="card print-hidden grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[190px_190px_auto_auto] lg:items-end lg:p-5">
        <Field label={x.month} htmlFor="month" required error={range ? undefined : x.invalidMonth}>
          <Input id="month" name="month" type="month" defaultValue={month} required invalid={!range} />
        </Field>
        <Field label={x.status} htmlFor="status">
          <Select id="status" name="status" defaultValue={statusParam ?? ""}>
            <option value="">{x.allStatuses}</option>
            {STATUSES.map((status) => (
              <option key={status} value={status}>{x.statuses[status]}</option>
            ))}
          </Select>
        </Field>
        <button type="submit" className={buttonClasses({ variant: "navy" })}>{t.common.apply}</button>
        <Link href="/engineering/elution/report" className={buttonClasses({ variant: "secondary" })}>{t.common.clear}</Link>
      </form>

      {range ? (
        <section className="grid gap-3 sm:grid-cols-2">
          <div className="card flex items-center justify-between gap-4 p-5">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted">{x.totalJobs}</p>
              <p className="mt-1 text-[26px] font-bold tabular-nums text-navy">{jobs.length}</p>
            </div>
            <FileText className="h-7 w-7 text-orange-600" aria-hidden />
          </div>
          <div className="card p-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted">{x.totalHours}</p>
            <p className="mt-1 text-[26px] font-bold tabular-nums text-navy">{formatHours(totalHours, localeKey)}</p>
            {hoursIncomplete ? <p className="mt-1 text-[11px] text-muted">{x.hoursExcludedNote}</p> : null}
          </div>
        </section>
      ) : null}

      <section className="card overflow-hidden">
        {jobs.length === 0 ? (
          <EmptyState icon={FileText} title={range ? x.noResults : x.invalidMonth} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[1180px]">
                <thead>
                  <tr>
                    <Th>{x.number}</Th>
                    <Th>{x.customer}</Th>
                    <Th>{x.machine}</Th>
                    <Th>{x.startedAt}</Th>
                    <Th>{x.endedAt}</Th>
                    <Th align="right">{x.totalHours}</Th>
                    <Th>{x.responsible}</Th>
                    <Th align="right">{x.estimated}</Th>
                    <Th align="right">{x.actual}</Th>
                    <Th>{x.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {jobs.map((job) => (
                    <Tr key={job.id}>
                      <Td className="whitespace-nowrap align-top">
                        <Link href={`/engineering/elution/${job.id}`} className="font-mono text-[11px] font-semibold text-navy hover:text-orange-700 hover:underline">
                          {elutionNumber(job.seq, job.jobDate)}
                        </Link>
                        <p className="mt-1 text-[10.5px] text-muted">{formatDay(job.jobDate, localeKey)}</p>
                      </Td>
                      <Td className="align-top">
                        <p className="font-semibold text-navy">{job.customerName}</p>
                        {job.customerContact ? <p className="mt-0.5 text-[11px] text-muted">{job.customerContact}</p> : null}
                        {job.notes ? (
                          <p className="mt-1 max-w-[240px] text-[10.5px] text-muted">
                            <span className="font-semibold">{x.notes}: </span>{job.notes}
                          </p>
                        ) : null}
                      </Td>
                      <Td className="align-top">
                        <p className="font-semibold">{job.machine.code}</p>
                        <p className="mt-0.5 text-[11px] text-muted">{job.machine.name}</p>
                      </Td>
                      <Td className="whitespace-nowrap align-top text-[11.5px]">
                        {job.startedAt ? formatElutionDateTime(job.startedAt, localeKey) : "—"}
                      </Td>
                      <Td className="whitespace-nowrap align-top text-[11.5px]">
                        {job.endedAt ? formatElutionDateTime(job.endedAt, localeKey) : "—"}
                      </Td>
                      <Td align="right" className="align-top font-semibold tabular-nums">
                        <span title={job.totalHours === null ? x.legacyHours : undefined}>
                          {formatHours(job.totalHours, localeKey)}
                        </span>
                      </Td>
                      <Td className="align-top text-[12px]">{job.responsibleEmployee?.fullName ?? "—"}</Td>
                      <Td align="right" className="align-top">{formatGrams(job.estimatedProduct, localeKey)}</Td>
                      <Td align="right" className="align-top font-semibold">
                        {job.actualVerifiedOutput !== null ? formatGrams(job.actualVerifiedOutput, localeKey) : "—"}
                      </Td>
                      <Td className="align-top">
                        <StatusBadge status={engineeringStatusKey(job.status)} label={x.statuses[job.status]} />
                        {job.verifiedAt ? (
                          <p className="mt-1 text-[10.5px] text-muted">
                            {x.verifiedBy}: {job.verifiedBy?.fullName ?? "—"}<br />
                            {formatElutionDateTime(job.verifiedAt, localeKey)}
                          </p>
                        ) : null}
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {jobs.map((job) => (
                <li key={job.id} className="space-y-3 px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link href={`/engineering/elution/${job.id}`} className="block truncate text-[13.5px] font-semibold text-navy">
                        {job.customerName}
                      </Link>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">{elutionNumber(job.seq, job.jobDate)}</p>
                    </div>
                    <StatusBadge status={engineeringStatusKey(job.status)} label={x.statuses[job.status]} />
                  </div>
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-[11.5px]">
                    <div><dt className="text-muted">{x.machine}</dt><dd className="font-medium">{job.machine.code} · {job.machine.name}</dd></div>
                    <div><dt className="text-muted">{x.responsible}</dt><dd className="font-medium">{job.responsibleEmployee?.fullName ?? "—"}</dd></div>
                    <div><dt className="text-muted">{x.startedAt}</dt><dd className="font-medium">{job.startedAt ? formatElutionDateTime(job.startedAt, localeKey) : "—"}</dd></div>
                    <div><dt className="text-muted">{x.endedAt}</dt><dd className="font-medium">{job.endedAt ? formatElutionDateTime(job.endedAt, localeKey) : "—"}</dd></div>
                    <div><dt className="text-muted">{x.totalHours}</dt><dd className="font-semibold tabular-nums">{formatHours(job.totalHours, localeKey)}</dd></div>
                    <div><dt className="text-muted">{x.jobDate}</dt><dd className="font-medium">{formatDay(job.jobDate, localeKey)}</dd></div>
                    <div><dt className="text-muted">{x.estimated}</dt><dd className="font-semibold tabular-nums">{formatGrams(job.estimatedProduct, localeKey)}</dd></div>
                    <div><dt className="text-muted">{x.actual}</dt><dd className="font-semibold tabular-nums">{job.actualVerifiedOutput !== null ? formatGrams(job.actualVerifiedOutput, localeKey) : "—"}</dd></div>
                  </dl>
                  {job.customerContact ? <p className="text-[11.5px] text-muted"><span className="font-semibold text-ink">{x.contact}: </span>{job.customerContact}</p> : null}
                  {job.notes ? <p className="text-[11.5px] text-muted"><span className="font-semibold text-ink">{x.notes}: </span>{job.notes}</p> : null}
                  {job.verifiedAt ? <p className="text-[11px] text-muted">{x.verifiedBy}: {job.verifiedBy?.fullName ?? "—"} · {formatElutionDateTime(job.verifiedAt, localeKey)}</p> : null}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
