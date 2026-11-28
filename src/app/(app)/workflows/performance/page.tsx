import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardCheck, Eye, Pencil, Plus, Search } from "lucide-react";
import type { Prisma } from "@prisma/client";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Input, Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { FlashToast } from "@/components/ui/flash-toast";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertEmployeeWorkflowAccess, canDo } from "@/lib/hr/access";
import { formatDay, hrStatusKey, reportNumber } from "@/lib/hr/format";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.performance.title };
}

export default async function MyPerformanceReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; page?: string; saved?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertEmployeeWorkflowAccess(user, "workflows.performance.view");

  const q = (params.q ?? "").trim();
  const statusParam = ["DRAFT", "SUBMITTED", "REVIEWED", "RETURNED", "APPROVED"].includes(params.status ?? "")
    ? params.status!
    : "";
  const page = Math.max(1, Number(params.page) || 1);
  const print = params.print === "1";
  const pageSize = 12;
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const where: Prisma.DailyPerformanceReportWhereInput = { employeeId: user.employee!.id };
  if (statusParam) where.status = statusParam as "DRAFT" | "SUBMITTED" | "REVIEWED" | "RETURNED" | "APPROVED";
  if (q) where.OR = [{ workCompleted: { contains: q, mode: "insensitive" } }];

  const [reports, total] = await Promise.all([
    prisma.dailyPerformanceReport.findMany({
      where,
      include: { department: true },
      orderBy: [{ reportDate: "desc" }, { createdAt: "desc" }],
      skip: print ? 0 : (page - 1) * pageSize,
      take: print ? undefined : pageSize,
    }),
    prisma.dailyPerformanceReport.count({ where }),
  ]);

  const filterLabels = [
    q ? `${t.common.search}: ${q}` : "",
    statusParam
      ? `${t.management.fields.status}: ${t.management.performance.statuses[statusParam as "DRAFT" | "SUBMITTED" | "REVIEWED" | "APPROVED" | "RETURNED"]}`
      : "",
  ].filter(Boolean);

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPageHeader
        eyebrow={t.management.eyebrow}
        title={t.management.performance.title}
        printTitle={t.management.performance.title}
        printLabel={t.common.print}
        printFilters={filterLabels}
        description={t.management.performance.body}
        actions={
          canDo(user, "workflows.performance.submit") ? (
            <Link href="/workflows/performance/new" className={buttonClasses()}>
              <Plus className="h-4 w-4" aria-hidden />
              {t.management.performance.new}
            </Link>
          ) : null
        }
      />
      {params.saved === "draft" ? <FlashToast>{t.management.performance.draftSaved}</FlashToast> : null}
      {params.saved === "submit" ? <FlashToast>{t.management.performance.submittedConfirm}</FlashToast> : null}
      {params.saved === "review" ? <FlashToast>{t.management.saved}</FlashToast> : null}

      <form method="get" className="print-hidden card flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <Input name="q" defaultValue={q} placeholder={t.common.search} className="pl-9" aria-label={t.common.search} />
        </div>
        <Select name="status" defaultValue={statusParam} className="sm:w-52" aria-label={t.management.fields.status}>
          <option value="">{t.management.fields.allStatuses}</option>
          {(["DRAFT", "SUBMITTED", "REVIEWED", "APPROVED", "RETURNED"] as const).map((status) => (
            <option key={status} value={status}>{t.management.performance.statuses[status]}</option>
          ))}
        </Select>
        <button type="submit" className={buttonClasses({ variant: "navy" })}>{t.common.apply}</button>
        <Link href="/workflows/performance" className={buttonClasses({ variant: "secondary" })}>{t.common.clear}</Link>
      </form>

      <section className="card overflow-hidden">
        {reports.length === 0 ? (
          <EmptyState icon={ClipboardCheck} title={t.management.performance.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table>
                <thead>
                  <tr>
                    <Th>{t.management.performance.reportDate}</Th>
                    <Th>{t.management.performance.department}</Th>
                    <Th>{t.management.performance.submittedAt}</Th>
                    <Th>{t.management.performance.reviewedAt}</Th>
                    <Th className="hidden print:table-cell">{t.management.performance.workCompleted}</Th>
                    <Th>{t.management.fields.status}</Th>
                    <Th align="right" className="print-hidden">{t.common.actions}</Th>
                  </tr>
                </thead>
                <tbody>
                  {reports.map((report) => (
                    <Tr key={report.id}>
                      <Td>
                        <Link href={`/workflows/performance/${report.id}`} className="font-semibold text-navy hover:text-orange-700 hover:underline">
                          {formatDay(report.reportDate, localeKey)}
                        </Link>
                        <span className="block font-mono text-[10.5px] text-muted">{reportNumber(report.seq, report.reportDate)}</span>
                      </Td>
                      <Td>{locale === "sw" ? report.department.nameSw : report.department.name}</Td>
                      <Td className="text-muted">{report.submittedAt ? formatDay(report.submittedAt, localeKey) : "—"}</Td>
                      <Td className="text-muted">{report.reviewedAt ? formatDay(report.reviewedAt, localeKey) : "—"}</Td>
                      <Td className="hidden max-w-[260px] print:table-cell">{report.workCompleted}</Td>
                      <Td><StatusBadge status={hrStatusKey(report.status)} label={t.management.performance.statuses[report.status]} /></Td>
                      <Td align="right" className="print-hidden">
                        <div className="flex justify-end gap-1">
                          {(report.status === "DRAFT" || report.status === "RETURNED") && canDo(user, "workflows.performance.submit") ? (
                            <Link href={`/workflows/performance/${report.id}/edit`} className={buttonClasses({ variant: "ghost", size: "sm" })}>
                              <Pencil className="h-3.5 w-3.5" aria-hidden />
                              {report.status === "RETURNED" ? t.management.performance.resubmit : t.management.performance.editDraft}
                            </Link>
                          ) : null}
                          <Link href={`/workflows/performance/${report.id}`} className={buttonClasses({ variant: "ghost", size: "sm" })}>
                            <Eye className="h-4 w-4" aria-hidden />
                            {t.common.open}
                          </Link>
                        </div>
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>
            <ul className="divide-y divide-line md:hidden print:hidden">
              {reports.map((report) => (
                <li key={report.id}>
                  <Link href={`/workflows/performance/${report.id}`} className="block px-5 py-4 hover:bg-canvas/50">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-[13px] font-semibold text-navy">{formatDay(report.reportDate, localeKey)}</p>
                        <p className="mt-1 text-[11.5px] text-muted">{locale === "sw" ? report.department.nameSw : report.department.name}</p>
                      </div>
                      <StatusBadge status={hrStatusKey(report.status)} label={t.management.performance.statuses[report.status]} />
                    </div>
                    <p className="mt-2 line-clamp-2 text-[11.5px] leading-5 text-muted">{report.workCompleted}</p>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
        {!print ? (
          <Pagination
            page={page}
            totalPages={Math.max(1, Math.ceil(total / pageSize))}
            basePath="/workflows/performance"
            params={{ q, status: statusParam, page: String(page) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        ) : null}
      </section>
    </div>
  );
}
