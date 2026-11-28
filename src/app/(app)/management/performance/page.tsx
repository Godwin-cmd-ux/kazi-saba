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
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertDepartmentAccess, assertPageAccess, canDo, canUseEmployeeWorkflows } from "@/lib/hr/access";
import { formatDay, hrStatusKey, reportNumber } from "@/lib/hr/format";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.performance.title };
}

const PAGE_SIZE = 12;

export default async function PerformancePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; department?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertDepartmentAccess(user, "management");
  assertPageAccess(user, ["management.performance.view"]);

  const q = (params.q ?? "").trim();
  const statusParam = ["DRAFT", "SUBMITTED", "REVIEWED", "APPROVED", "RETURNED"].includes(params.status ?? "")
    ? params.status!
    : "";
  const departmentId = params.department ?? "";
  const page = Math.max(1, Number(params.page) || 1);
  const print = params.print === "1";

  const where: Prisma.DailyPerformanceReportWhereInput = {};
  if (["DRAFT", "SUBMITTED", "REVIEWED", "APPROVED", "RETURNED"].includes(statusParam)) {
    where.status = statusParam as "DRAFT" | "SUBMITTED" | "REVIEWED" | "APPROVED" | "RETURNED";
  }
  if (departmentId) where.departmentId = departmentId;
  if (q) {
    where.OR = [
      { workCompleted: { contains: q, mode: "insensitive" } },
      { department: { name: { contains: q, mode: "insensitive" } } },
      { employee: { fullName: { contains: q, mode: "insensitive" } } },
    ];
  }

  const [reports, total, departments] = await Promise.all([
    prisma.dailyPerformanceReport.findMany({
      where,
      include: {
        department: true,
        employee: { select: { fullName: true } },
        submittedBy: { select: { id: true, fullName: true } },
      },
      orderBy: [{ reportDate: "desc" }, { createdAt: "desc" }],
      skip: print ? 0 : (page - 1) * PAGE_SIZE,
      take: print ? undefined : PAGE_SIZE,
    }),
    prisma.dailyPerformanceReport.count({ where }),
    prisma.department.findMany({ orderBy: { sortOrder: "asc" } }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const filterLabels = [
    q ? `${t.common.search}: ${q}` : "",
    departmentId
      ? `${t.management.performance.department}: ${locale === "sw" ? departments.find((item) => item.id === departmentId)?.nameSw : departments.find((item) => item.id === departmentId)?.name}`
      : "",
    statusParam
      ? `${t.management.fields.status}: ${t.management.performance.statuses[statusParam as "DRAFT" | "SUBMITTED" | "REVIEWED" | "APPROVED" | "RETURNED"]}`
      : "",
  ].filter((label): label is string => Boolean(label));

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <ReportPageHeader
        eyebrow={t.management.eyebrow}
        title={t.management.performance.title}
        printTitle={t.management.performance.title}
        printLabel={t.common.print}
        printFilters={filterLabels}
        description={t.management.performance.body}
        actions={
          <>
            {canUseEmployeeWorkflows(user) ? (
              <Link href="/workflows/performance" className={buttonClasses({ variant: "secondary" })}>
                <Eye className="h-4 w-4" aria-hidden />
                {t.management.performance.myReports}
              </Link>
            ) : null}
            <Link href="/management/performance/summary" className={buttonClasses({ variant: "secondary" })}>
              {t.management.performance.summaryTitle}
            </Link>
            {canDo(user, "management.performance.submit") ? (
              <Link href="/management/performance/new" className={buttonClasses()}>
                <Plus className="h-4 w-4" aria-hidden />
                {t.management.performance.new}
              </Link>
            ) : null}
          </>
        }
      />

      <form method="get" className="print-hidden card flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:p-5">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted/60"
            aria-hidden
          />
          <Input
            name="q"
            defaultValue={q}
            placeholder={t.common.search}
            className="pl-9"
            aria-label={t.common.search}
          />
        </div>
        <Select name="department" defaultValue={departmentId} className="lg:w-56" aria-label={t.management.performance.department}>
          <option value="">{t.management.fields.allDepartments}</option>
          {departments.map((department) => (
            <option key={department.id} value={department.id}>
              {locale === "sw" ? department.nameSw : department.name}
            </option>
          ))}
        </Select>
        <Select name="status" defaultValue={statusParam} className="lg:w-44" aria-label={t.management.fields.status}>
          <option value="">{t.management.fields.allStatuses}</option>
          {(["DRAFT", "SUBMITTED", "REVIEWED", "APPROVED", "RETURNED"] as const).map((status) => (
            <option key={status} value={status}>
              {t.management.performance.statuses[status]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/management/performance" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
      </form>

      <section className="card overflow-hidden">
        <div className="border-b border-line px-5 py-3.5">
          <p className="text-[12.5px] text-muted">
            <span className="font-semibold text-navy">{total}</span> {t.management.performance.reportsCount}
          </p>
        </div>

        {reports.length === 0 ? (
          <EmptyState icon={ClipboardCheck} title={t.management.performance.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table>
                <thead>
                  <tr>
                    <Th>{t.management.performance.reportDate}</Th>
                    <Th>{t.management.leave.employee}</Th>
                    <Th>{t.management.performance.department}</Th>
                    <Th>{t.management.performance.submittedBy}</Th>
                    <Th>{t.management.performance.submittedAt}</Th>
                    <Th className="hidden print:table-cell">{t.management.performance.workCompleted}</Th>
                    <Th>{t.management.fields.status}</Th>
                    <Th align="right" className="print-hidden">{t.common.actions}</Th>
                  </tr>
                </thead>
                <tbody>
                  {reports.map((report) => (
                    <Tr key={report.id}>
                      <Td>
                        <Link
                          href={`/management/performance/${report.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {formatDay(report.reportDate, localeKey)}
                        </Link>
                        <span className="block font-mono text-[10.5px] text-muted">
                          {reportNumber(report.seq, report.reportDate)}
                        </span>
                      </Td>
                      <Td className="text-muted">{report.employee?.fullName ?? "—"}</Td>
                      <Td>{locale === "sw" ? report.department.nameSw : report.department.name}</Td>
                      <Td className="text-muted">{report.submittedBy?.fullName ?? "—"}</Td>
                      <Td className="whitespace-nowrap text-muted">
                        {report.submittedAt ? formatDay(report.submittedAt, localeKey) : "—"}
                      </Td>
                      <Td className="hidden max-w-[260px] print:table-cell">{report.workCompleted}</Td>
                      <Td>
                        <StatusBadge
                          status={hrStatusKey(report.status)}
                          label={t.management.performance.statuses[report.status]}
                        />
                      </Td>
                      <Td align="right" className="print-hidden">
                        <div className="flex items-center justify-end gap-1">
                          {(report.status === "DRAFT" || report.status === "RETURNED") &&
                          report.submittedById === user.id &&
                          canDo(user, "management.performance.submit") ? (
                            <Link
                              href={`/management/performance/${report.id}/edit`}
                              className={buttonClasses({ variant: "ghost", size: "sm" })}
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden />
                              {report.status === "RETURNED" ? t.management.performance.edit : t.management.performance.editDraft}
                            </Link>
                          ) : null}
                          <Link
                            href={`/management/performance/${report.id}`}
                            className={buttonClasses({ variant: "ghost", size: "sm" })}
                          >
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
                  <Link href={`/management/performance/${report.id}`} className="block px-5 py-4 hover:bg-canvas/50">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-semibold text-navy">
                          {formatDay(report.reportDate, localeKey)}
                        </p>
                        <p className="mt-0.5 text-[11.5px] text-muted">
                          {locale === "sw" ? report.department.nameSw : report.department.name}
                        </p>
                        {report.employee ? <p className="text-[11px] text-muted">{report.employee.fullName}</p> : null}
                      </div>
                      <StatusBadge
                        status={hrStatusKey(report.status)}
                        label={t.management.performance.statuses[report.status]}
                      />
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
            totalPages={totalPages}
            basePath="/management/performance"
            params={{ q, status: statusParam, department: departmentId, page: String(page) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        ) : null}
      </section>
    </div>
  );
}
