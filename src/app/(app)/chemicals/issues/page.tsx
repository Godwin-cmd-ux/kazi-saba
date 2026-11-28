import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { ArrowRightLeft, Plus } from "lucide-react";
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
import { chemicalStatusKey, issueNumber } from "@/lib/chemicals/format";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.chemicals.issues.title };
}

const PAGE_SIZE = 12;
const STATUSES = ["PENDING", "APPROVED", "REJECTED"] as const;

export default async function IssuesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["chemical.issues.view"]);
  const printing = params.print === "1";

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const page = Math.max(1, Number(params.page) || 1);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const where: Prisma.ChemicalIssueWhereInput = statusParam ? { status: statusParam } : {};

  const [issues, total] = await Promise.all([
    prisma.chemicalIssue.findMany({
      where,
      include: {
        requestedBy: { select: { fullName: true } },
        _count: { select: { lines: true } },
      },
      orderBy: [{ issueDate: "desc" }, { createdAt: "desc" }],
      skip: printing ? 0 : (page - 1) * PAGE_SIZE,
      take: printing ? undefined : PAGE_SIZE,
    }),
    prisma.chemicalIssue.count({ where }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPageHeader
        printTitle={t.chemicals.issues.title}
        printLabel={t.common.print}
        printFilters={
          statusParam
            ? [`${t.chemicals.issues.filterStatus}: ${t.chemicals.issues.statuses[statusParam]}`]
            : []
        }
        eyebrow={t.chemicals.eyebrow}
        title={t.chemicals.issues.title}
        description={t.chemicals.issues.body}
        backHref="/chemicals"
        backLabel={t.chemicals.back}
        actions={
          canDo(user, "chemical.issues.create") ? (
            <Link href="/chemicals/issues/new" className={buttonClasses()}>
              <Plus className="h-4 w-4" aria-hidden />
              {t.chemicals.issues.new}
            </Link>
          ) : null
        }
      />

      <form method="get" className="card print-hidden flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
        <Select
          name="status"
          defaultValue={statusParam ?? ""}
          className="sm:w-56"
          aria-label={t.chemicals.issues.filterStatus}
        >
          <option value="">{t.chemicals.issues.allStatuses}</option>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {t.chemicals.issues.statuses[status]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/chemicals/issues" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {t.chemicals.issues.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {issues.length === 0 ? (
          <EmptyState icon={ArrowRightLeft} title={t.chemicals.issues.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[860px]">
                <thead>
                  <tr>
                    <Th>{t.chemicals.issues.number}</Th>
                    <Th>{t.chemicals.issues.date}</Th>
                    <Th>{t.chemicals.issues.requestedFor}</Th>
                    <Th align="right">{t.chemicals.receipts.totalLines}</Th>
                    <Th>{t.chemicals.receipts.createdBy}</Th>
                    <Th>{t.chemicals.issues.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {issues.map((issue) => (
                    <Tr key={issue.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link
                          href={`/chemicals/issues/${issue.id}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {issueNumber(issue.seq, issue.issueDate)}
                        </Link>
                      </Td>
                      <Td className="whitespace-nowrap text-muted">{formatDay(issue.issueDate, localeKey)}</Td>
                      <Td>
                        <Link
                          href={`/chemicals/issues/${issue.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {issue.requestedFor}
                        </Link>
                        {issue.purpose ? <p className="mt-0.5 text-[11px] text-muted">{issue.purpose}</p> : null}
                      </Td>
                      <Td align="right" className="font-semibold text-navy">
                        {issue._count.lines}
                      </Td>
                      <Td className="text-muted">{issue.requestedBy.fullName}</Td>
                      <Td>
                        <StatusBadge
                          status={chemicalStatusKey(issue.status)}
                          label={t.chemicals.issues.statuses[issue.status]}
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line print-hidden md:hidden">
              {issues.map((issue) => (
                <li key={issue.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/chemicals/issues/${issue.id}`}
                        className="truncate text-[13.5px] font-semibold text-navy"
                      >
                        {issue.requestedFor}
                      </Link>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {issueNumber(issue.seq, issue.issueDate)} · {formatDay(issue.issueDate, localeKey)}
                      </p>
                    </div>
                    <StatusBadge
                      status={chemicalStatusKey(issue.status)}
                      label={t.chemicals.issues.statuses[issue.status]}
                    />
                  </div>
                  <p className="mt-2 text-[11.5px] text-muted">
                    {issue.requestedBy.fullName} · {issue._count.lines}{" "}
                    {t.chemicals.receipts.totalLines.toLowerCase()}
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}

        {!printing ? (
          <Pagination
            page={page}
            totalPages={totalPages}
            basePath="/chemicals/issues"
            params={{ status: statusParam ?? "", page: String(page) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        ) : null}
      </section>
    </div>
  );
}
