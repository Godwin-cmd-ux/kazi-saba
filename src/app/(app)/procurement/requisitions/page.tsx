import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { ClipboardList, Plus } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatDay, formatTzs } from "@/lib/hr/format";
import { procurementStatusKey, requisitionNumber } from "@/lib/procurement/format";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.procurement.requisitions.title };
}

const PAGE_SIZE = 12;
const STATUSES = ["SUBMITTED", "APPROVED", "REJECTED"] as const;

export default async function RequisitionsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["procurement.requisitions.view"]);

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const page = Math.max(1, Number(params.page) || 1);
  const print = params.print === "1";
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const where: Prisma.RequisitionWhereInput = statusParam ? { status: statusParam } : {};
  const r = t.procurement.requisitions;

  const [requisitions, total] = await Promise.all([
    prisma.requisition.findMany({
      where,
      include: {
        department: { select: { name: true, nameSw: true } },
        _count: { select: { lines: true } },
      },
      orderBy: [{ requestDate: "desc" }, { createdAt: "desc" }],
      skip: print ? 0 : (page - 1) * PAGE_SIZE,
      take: print ? undefined : PAGE_SIZE,
    }),
    prisma.requisition.count({ where }),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filterLabels = statusParam ? [`${r.filterStatus}: ${r.statuses[statusParam]}`] : [];

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPrintHeader title={r.title} filters={filterLabels} />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.procurement.eyebrow}
          title={r.title}
          description={r.body}
          backHref="/procurement"
          backLabel={t.procurement.back}
          actions={
            <>
              <PrintReportButton label={t.common.print} />
              {canDo(user, "procurement.requisitions.create") ? (
                <Link href="/procurement/requisitions/new" className={buttonClasses()}>
                  <Plus className="h-4 w-4" aria-hidden />
                  {r.new}
                </Link>
              ) : null}
            </>
          }
        />
      </div>

      <form method="get" className="card print-hidden flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
        <Select name="status" defaultValue={statusParam ?? ""} className="sm:w-56" aria-label={r.filterStatus}>
          <option value="">{r.allStatuses}</option>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {r.statuses[status]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/procurement/requisitions" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {r.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {requisitions.length === 0 ? (
          <EmptyState icon={ClipboardList} title={r.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[900px]">
                <thead>
                  <tr>
                    <Th>{r.number}</Th>
                    <Th>{r.requestDate}</Th>
                    <Th>{r.purpose}</Th>
                    <Th>{r.department}</Th>
                    <Th align="right">{r.estimatedTotal}</Th>
                    <Th>{r.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {requisitions.map((requisition) => (
                    <Tr key={requisition.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link
                          href={`/procurement/requisitions/${requisition.id}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {requisitionNumber(requisition.seq, requisition.requestDate)}
                        </Link>
                      </Td>
                      <Td className="whitespace-nowrap text-muted">
                        {formatDay(requisition.requestDate, localeKey)}
                      </Td>
                      <Td>
                        <Link
                          href={`/procurement/requisitions/${requisition.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {requisition.purpose}
                        </Link>
                        <p className="mt-0.5 text-[11px] text-muted">
                          {requisition._count.lines} × {r.lines.toLowerCase()}
                        </p>
                      </Td>
                      <Td className="text-muted">
                        {requisition.department
                          ? locale === "sw"
                            ? requisition.department.nameSw
                            : requisition.department.name
                          : "—"}
                      </Td>
                      <Td align="right" className="whitespace-nowrap font-semibold text-navy">
                        {formatTzs(requisition.estimatedTotal)}
                      </Td>
                      <Td>
                        <StatusBadge
                          status={procurementStatusKey(requisition.status)}
                          label={r.statuses[requisition.status]}
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {requisitions.map((requisition) => (
                <li key={requisition.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/procurement/requisitions/${requisition.id}`}
                        className="truncate text-[13.5px] font-semibold text-navy"
                      >
                        {requisition.purpose}
                      </Link>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {requisitionNumber(requisition.seq, requisition.requestDate)} ·{" "}
                        {formatDay(requisition.requestDate, localeKey)}
                      </p>
                    </div>
                    <StatusBadge
                      status={procurementStatusKey(requisition.status)}
                      label={r.statuses[requisition.status]}
                    />
                  </div>
                  <p className="mt-2 text-[11.5px] text-muted">{formatTzs(requisition.estimatedTotal)}</p>
                </li>
              ))}
            </ul>
          </>
        )}

        {!print ? (
          <Pagination
            page={page}
            totalPages={totalPages}
            basePath="/procurement/requisitions"
            params={{ status: statusParam ?? "", page: String(page) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        ) : null}
      </section>
    </div>
  );
}
