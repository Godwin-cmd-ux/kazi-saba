import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { FileText, FlaskConical, Plus } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatDay } from "@/lib/hr/format";
import {
  elutionNumber,
  engineeringStatusKey,
  formatElutionDateTime,
  formatGrams,
  formatHours,
} from "@/lib/engineering/format";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.engineering.elution.title };
}

const PAGE_SIZE = 12;
const STATUSES = ["ESTIMATED", "VERIFIED"] as const;

export default async function ElutionPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertPageAccess(user, ["engineering.elution.view"]);

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const page = Math.max(1, Number(params.page) || 1);
  const print = params.print === "1";
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  const where: Prisma.ElutionJobWhereInput = statusParam ? { status: statusParam } : {};
  const reportHref = statusParam
    ? `/engineering/elution/report?status=${encodeURIComponent(statusParam)}`
    : "/engineering/elution/report";

  const [jobs, total] = await Promise.all([
    prisma.elutionJob.findMany({
      where,
      include: {
        machine: { select: { code: true, name: true } },
        responsibleEmployee: { select: { fullName: true } },
      },
      orderBy: [{ jobDate: "desc" }, { createdAt: "desc" }],
      skip: print ? 0 : (page - 1) * PAGE_SIZE,
      take: print ? undefined : PAGE_SIZE,
    }),
    prisma.elutionJob.count({ where }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPageHeader
        eyebrow={t.engineering.eyebrow}
        title={t.engineering.elution.title}
        printTitle={t.engineering.elution.title}
        printLabel={t.common.print}
        printFilters={statusParam ? [`${t.engineering.elution.filterStatus}: ${t.engineering.elution.statuses[statusParam]}`] : []}
        description={t.engineering.elution.body}
        backHref="/engineering"
        backLabel={t.engineering.back}
        actions={
          <>
            <Link href={reportHref} className={buttonClasses({ variant: "secondary" })}>
              <FileText className="h-4 w-4" aria-hidden />
              {t.engineering.elution.report}
            </Link>
            {canDo(user, "engineering.elution.create") ? (
              <Link href="/engineering/elution/new" className={buttonClasses()}>
                <Plus className="h-4 w-4" aria-hidden />
                {t.engineering.elution.new}
              </Link>
            ) : null}
          </>
        }
      />

      <form method="get" className="card print-hidden flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
        <Select
          name="status"
          defaultValue={statusParam ?? ""}
          className="sm:w-56"
          aria-label={t.engineering.elution.filterStatus}
        >
          <option value="">{t.engineering.elution.allStatuses}</option>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {t.engineering.elution.statuses[status]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/engineering/elution" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {t.engineering.elution.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {jobs.length === 0 ? (
          <EmptyState icon={FlaskConical} title={t.engineering.elution.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[1180px]">
                <thead>
                  <tr>
                    <Th>{t.engineering.elution.number}</Th>
                    <Th>{t.engineering.elution.jobDate}</Th>
                    <Th>{t.engineering.elution.customer}</Th>
                    <Th>{t.engineering.elution.machine}</Th>
                    <Th>{t.engineering.elution.startedAt}</Th>
                    <Th>{t.engineering.elution.endedAt}</Th>
                    <Th align="right">{t.engineering.elution.totalHours}</Th>
                    <Th>{t.engineering.elution.responsible}</Th>
                    <Th align="right">{t.engineering.elution.estimated}</Th>
                    <Th align="right">{t.engineering.elution.actual}</Th>
                    <Th>{t.engineering.elution.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {jobs.map((job) => (
                    <Tr key={job.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link
                          href={`/engineering/elution/${job.id}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {elutionNumber(job.seq, job.jobDate)}
                        </Link>
                      </Td>
                      <Td className="whitespace-nowrap text-muted">{formatDay(job.jobDate, localeKey)}</Td>
                      <Td>
                        <Link
                          href={`/engineering/elution/${job.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {job.customerName}
                        </Link>
                      </Td>
                      <Td className="text-muted">{job.machine.code}</Td>
                      <Td className="whitespace-nowrap text-[12px] text-muted">
                        {job.startedAt ? formatElutionDateTime(job.startedAt, localeKey) : "—"}
                      </Td>
                      <Td className="whitespace-nowrap text-[12px] text-muted">
                        {job.endedAt ? formatElutionDateTime(job.endedAt, localeKey) : "—"}
                      </Td>
                      <Td align="right" className="font-semibold tabular-nums">
                        {formatHours(job.totalHours, localeKey)}
                      </Td>
                      <Td className="text-[12.5px]">{job.responsibleEmployee?.fullName ?? "—"}</Td>
                      <Td align="right">{formatGrams(job.estimatedProduct, localeKey)}</Td>
                      <Td align="right" className="font-semibold">
                        {job.actualVerifiedOutput ? formatGrams(job.actualVerifiedOutput, localeKey) : "—"}
                      </Td>
                      <Td>
                        <StatusBadge
                          status={engineeringStatusKey(job.status)}
                          label={t.engineering.elution.statuses[job.status]}
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {jobs.map((job) => (
                <li key={job.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/engineering/elution/${job.id}`}
                        className="truncate text-[13.5px] font-semibold text-navy"
                      >
                        {job.customerName}
                      </Link>
                      <p className="mt-0.5 text-[11.5px] text-muted">
                        {job.machine.code} · {formatDay(job.jobDate, localeKey)}
                      </p>
                    </div>
                    <StatusBadge
                      status={engineeringStatusKey(job.status)}
                      label={t.engineering.elution.statuses[job.status]}
                    />
                  </div>
                  <p className="mt-2 flex items-center justify-between gap-2 text-[11.5px]">
                    <span className="text-muted">{t.engineering.elution.estimated}</span>
                    <span className="font-semibold tabular-nums text-navy">
                      {formatGrams(job.estimatedProduct, localeKey)}
                    </span>
                  </p>
                  {job.actualVerifiedOutput ? (
                    <p className="mt-1 flex items-center justify-between gap-2 text-[11.5px]">
                      <span className="text-muted">{t.engineering.elution.actual}</span>
                      <span className="font-semibold tabular-nums text-success">
                        {formatGrams(job.actualVerifiedOutput, localeKey)}
                      </span>
                    </p>
                  ) : null}
                  <dl className="mt-3 space-y-1.5 border-t border-line pt-3 text-[11.5px]">
                    <div className="flex items-start justify-between gap-3">
                      <dt className="text-muted">{t.engineering.elution.startedAt}</dt>
                      <dd className="text-right font-medium">
                        {job.startedAt ? formatElutionDateTime(job.startedAt, localeKey) : "—"}
                      </dd>
                    </div>
                    <div className="flex items-start justify-between gap-3">
                      <dt className="text-muted">{t.engineering.elution.endedAt}</dt>
                      <dd className="text-right font-medium">
                        {job.endedAt ? formatElutionDateTime(job.endedAt, localeKey) : "—"}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <dt className="text-muted">{t.engineering.elution.totalHours}</dt>
                      <dd className="font-semibold tabular-nums">{formatHours(job.totalHours, localeKey)}</dd>
                    </div>
                    <div className="flex items-start justify-between gap-3">
                      <dt className="text-muted">{t.engineering.elution.responsible}</dt>
                      <dd className="text-right font-medium">{job.responsibleEmployee?.fullName ?? "—"}</dd>
                    </div>
                  </dl>
                </li>
              ))}
            </ul>
          </>
        )}

        {!print ? (
          <Pagination
            page={page}
            totalPages={totalPages}
            basePath="/engineering/elution"
            params={{ status: statusParam ?? "", page: String(page) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        ) : null}
      </section>
    </div>
  );
}
