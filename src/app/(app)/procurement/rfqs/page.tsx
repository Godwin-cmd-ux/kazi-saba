import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { FileText } from "lucide-react";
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
import { assertPageAccess } from "@/lib/hr/access";
import { formatDay } from "@/lib/hr/format";
import { procurementStatusKey, rfqNumber } from "@/lib/procurement/format";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.procurement.rfqs.title };
}

const PAGE_SIZE = 12;
const STATUSES = ["OPEN", "AWARDED", "CANCELLED"] as const;

export default async function RfqsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["procurement.rfq.view"]);

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const page = Math.max(1, Number(params.page) || 1);
  const print = params.print === "1";
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const where: Prisma.RfqWhereInput = statusParam ? { status: statusParam } : {};
  const r = t.procurement.rfqs;

  const [rfqs, total] = await Promise.all([
    prisma.rfq.findMany({
      where,
      include: {
        requisition: { select: { purpose: true } },
        _count: { select: { quotations: true } },
      },
      orderBy: [{ issuedAt: "desc" }, { createdAt: "desc" }],
      skip: print ? 0 : (page - 1) * PAGE_SIZE,
      take: print ? undefined : PAGE_SIZE,
    }),
    prisma.rfq.count({ where }),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filterLabels = statusParam ? [`${r.filterStatus}: ${r.statuses[statusParam]}`] : [];

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <ReportPrintHeader title={r.title} filters={filterLabels} />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.procurement.eyebrow}
          title={r.title}
          description={r.body}
          backHref="/procurement"
          backLabel={t.procurement.back}
          actions={<PrintReportButton label={t.common.print} />}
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
          <Link href="/procurement/rfqs" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {r.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {rfqs.length === 0 ? (
          <EmptyState icon={FileText} title={r.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[880px]">
                <thead>
                  <tr>
                    <Th>{r.number}</Th>
                    <Th>{r.requisition}</Th>
                    <Th>{r.issuedAt}</Th>
                    <Th>{r.deadline}</Th>
                    <Th align="right">{r.quotations}</Th>
                    <Th>{r.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {rfqs.map((rfq) => (
                    <Tr key={rfq.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link href={`/procurement/rfqs/${rfq.id}`} className="hover:text-orange-700 hover:underline">
                          {rfqNumber(rfq.seq, rfq.issuedAt)}
                        </Link>
                      </Td>
                      <Td>
                        <Link
                          href={`/procurement/rfqs/${rfq.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {rfq.requisition.purpose}
                        </Link>
                      </Td>
                      <Td className="whitespace-nowrap text-muted">{formatDay(rfq.issuedAt, localeKey)}</Td>
                      <Td className="whitespace-nowrap text-muted">
                        {rfq.deadline ? formatDay(rfq.deadline, localeKey) : "—"}
                      </Td>
                      <Td align="right" className="font-semibold text-navy">
                        {rfq._count.quotations}
                      </Td>
                      <Td>
                        <StatusBadge status={procurementStatusKey(rfq.status)} label={r.statuses[rfq.status]} />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {rfqs.map((rfq) => (
                <li key={rfq.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link href={`/procurement/rfqs/${rfq.id}`} className="truncate text-[13.5px] font-semibold text-navy">
                        {rfq.requisition.purpose}
                      </Link>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {rfqNumber(rfq.seq, rfq.issuedAt)} · {formatDay(rfq.issuedAt, localeKey)}
                      </p>
                    </div>
                    <StatusBadge status={procurementStatusKey(rfq.status)} label={r.statuses[rfq.status]} />
                  </div>
                  <p className="mt-2 text-[11.5px] text-muted">
                    {rfq._count.quotations} × {r.quotations.toLowerCase()}
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}

        {!print ? (
          <Pagination
            page={page}
            totalPages={totalPages}
            basePath="/procurement/rfqs"
            params={{ status: statusParam ?? "", page: String(page) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        ) : null}
      </section>
    </div>
  );
}
