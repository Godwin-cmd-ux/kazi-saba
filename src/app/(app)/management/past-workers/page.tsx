import type { Metadata } from "next";
import Link from "next/link";
import { Archive, Eye, Search } from "lucide-react";
import type { Prisma } from "@prisma/client";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Input } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { FlashToast } from "@/components/ui/flash-toast";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { employeeNumber, formatDay } from "@/lib/hr/format";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.past.title };
}

const PAGE_SIZE = 12;

export default async function PastWorkersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; saved?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertPageAccess(user, ["management.employees.view"]);

  const q = (params.q ?? "").trim();
  const page = Math.max(1, Number(params.page) || 1);
  const print = params.print === "1";
  const seqMatch =
    /^ks[- ]?emp[- ]?0*(\d+)$/i.exec(q)?.[1] ?? (/^0*\d+$/.test(q) ? q.replace(/^0+/, "") : null);

  const where: Prisma.EmployeeWhereInput = { status: "ARCHIVED" };
  if (q) {
    where.OR = [
      { fullName: { contains: q, mode: "insensitive" } },
      { phone: { contains: q } },
      ...(seqMatch ? [{ seq: Number(seqMatch) }] : []),
    ];
  }

  const [employees, total] = await Promise.all([
    prisma.employee.findMany({
      where,
      include: { department: true, position: true },
      orderBy: [{ archivedAt: "desc" }, { fullName: "asc" }],
      skip: print ? 0 : (page - 1) * PAGE_SIZE,
      take: print ? undefined : PAGE_SIZE,
    }),
    prisma.employee.count({ where }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPrintHeader title={t.management.past.title} filters={q ? [`${t.management.fields.search}: ${q}`] : []} />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.management.eyebrow}
          title={t.management.past.title}
          description={t.management.past.body}
          actions={<PrintReportButton label={t.common.print} />}
        />
      </div>

      {params.saved === "archived" ? <div className="print-hidden"><FlashToast>{t.management.employees.archived}</FlashToast></div> : null}

      <div className="print-hidden rounded-xl border border-line bg-canvas/70 px-4 py-3">
        <p className="text-[12px] leading-5 text-muted">{t.management.past.notMixNote}</p>
      </div>

      <form method="get" className="card print-hidden flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted/60"
            aria-hidden
          />
          <Input
            name="q"
            defaultValue={q}
            placeholder={t.management.fields.search}
            className="pl-9"
            aria-label={t.management.fields.search}
          />
        </div>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/management/past-workers" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
      </form>

      <section className="card overflow-hidden">
        <div className="border-b border-line px-5 py-3.5">
          <p className="text-[12.5px] text-muted">
            <span className="font-semibold text-navy">{total}</span> {t.management.past.title}
          </p>
        </div>

        {employees.length === 0 ? (
          <EmptyState icon={Archive} title={t.management.past.empty} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table>
                <thead>
                  <tr>
                    <Th>{t.management.employees.number}</Th>
                    <Th>{t.management.fields.fullName}</Th>
                    <Th>{t.management.fields.department}</Th>
                    <Th>{t.management.past.archivedOn}</Th>
                    <Th>{t.management.past.reason}</Th>
                    <Th>{t.management.fields.status}</Th>
                    <Th align="right" className="print-hidden">{t.common.actions}</Th>
                  </tr>
                </thead>
                <tbody>
                  {employees.map((employee) => (
                    <Tr key={employee.id}>
                      <Td className="font-mono text-[11.5px] text-muted">{employeeNumber(employee.seq)}</Td>
                      <Td>
                        <Link
                          href={`/management/employees/${employee.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {employee.fullName}
                        </Link>
                      </Td>
                      <Td>{locale === "sw" ? employee.department.nameSw : employee.department.name}</Td>
                      <Td className="whitespace-nowrap text-muted">
                        {employee.archivedAt ? formatDay(employee.archivedAt, localeKey) : "—"}
                      </Td>
                      <Td className="max-w-[260px] truncate text-muted">{employee.archiveReason ?? "—"}</Td>
                      <Td>
                        <StatusBadge status="archived" label={t.management.statuses.ARCHIVED} />
                      </Td>
                      <Td align="right" className="print-hidden">
                        <Link
                          href={`/management/employees/${employee.id}`}
                          className={buttonClasses({ variant: "ghost", size: "sm" })}
                        >
                          <Eye className="h-4 w-4" aria-hidden />
                          {t.management.past.view}
                        </Link>
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {employees.map((employee) => (
                <li key={employee.id}>
                  <Link href={`/management/employees/${employee.id}`} className="block px-5 py-4 hover:bg-canvas/50">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-[13.5px] font-semibold text-navy">{employee.fullName}</p>
                        <p className="mt-0.5 text-[11.5px] text-muted">
                          {employeeNumber(employee.seq)} ·{" "}
                          {locale === "sw" ? employee.department.nameSw : employee.department.name}
                        </p>
                      </div>
                      <StatusBadge status="archived" label={t.management.statuses.ARCHIVED} />
                    </div>
                    {employee.archivedAt ? (
                      <p className="mt-2 text-[11px] text-muted">
                        {t.management.past.archivedOn}: {formatDay(employee.archivedAt, localeKey)}
                      </p>
                    ) : null}
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}

        {!print ? <Pagination
          page={page}
          totalPages={totalPages}
          basePath="/management/past-workers"
          params={{ q, page: String(page) }}
          previousLabel={t.common.previous}
          nextLabel={t.common.next}
        /> : null}
      </section>
    </div>
  );
}
