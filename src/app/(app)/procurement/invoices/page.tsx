import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { Receipt } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatDay, formatTzs } from "@/lib/hr/format";
import { procurementStatusKey, supplierInvoiceNumber } from "@/lib/procurement/format";
import { buttonClasses } from "@/components/ui/button";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.procurement.invoices.title };
}

const PAGE_SIZE = 12;
const STATUSES = ["SUBMITTED", "APPROVED", "REJECTED", "PAID"] as const;

export default async function SupplierInvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["procurement.invoices.view"]);

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const printing = params.print === "1";
  const page = printing ? 1 : Math.max(1, Number(params.page) || 1);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const where: Prisma.SupplierInvoiceWhereInput = statusParam ? { status: statusParam } : {};
  const n = t.procurement.invoices;

  const [invoices, total] = await Promise.all([
    prisma.supplierInvoice.findMany({
      where,
      include: { supplier: { select: { name: true } } },
      orderBy: [{ invoiceDate: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: printing ? undefined : PAGE_SIZE,
    }),
    prisma.supplierInvoice.count({ where }),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <ReportPrintHeader
        title={n.title}
        filters={statusParam ? [n.statuses[statusParam]] : []}
      />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.procurement.eyebrow}
          title={n.title}
          description={n.body}
          backHref="/procurement"
          backLabel={t.procurement.back}
          actions={
            <>
              <PrintReportButton label={t.common.print} />
              {canDo(user, "procurement.invoices.create") ? (
                <Link href="/procurement/invoices/new" className={buttonClasses()}>
                  {n.new}
                </Link>
              ) : null}
            </>
          }
        />
      </div>

      <form method="get" className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5 print-hidden">
        <Select name="status" defaultValue={statusParam ?? ""} className="sm:w-56" aria-label={n.filterStatus}>
          <option value="">{n.allStatuses}</option>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {n.statuses[status]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/procurement/invoices" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {n.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {invoices.length === 0 ? (
          <EmptyState icon={Receipt} title={n.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[940px]">
                <thead>
                  <tr>
                    <Th>{n.invoiceNumber}</Th>
                    <Th>{n.supplier}</Th>
                    <Th>{n.invoiceDate}</Th>
                    <Th align="right">{n.amount}</Th>
                    <Th>{n.number}</Th>
                    <Th>{n.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.map((invoice) => (
                    <Tr key={invoice.id}>
                      <Td>
                        <Link
                          href={`/procurement/invoices/${invoice.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {invoice.invoiceNumber}
                        </Link>
                        <p className="mt-0.5 font-mono text-[10.5px] text-muted">
                          {supplierInvoiceNumber(invoice.seq)}
                        </p>
                      </Td>
                      <Td className="text-muted">{invoice.supplier.name}</Td>
                      <Td className="whitespace-nowrap text-muted">{formatDay(invoice.invoiceDate, localeKey)}</Td>
                      <Td align="right" className="whitespace-nowrap font-semibold text-navy">
                        {formatTzs(invoice.amount)}
                      </Td>
                      <Td className="font-mono text-[10.5px] text-muted">{supplierInvoiceNumber(invoice.seq)}</Td>
                      <Td>
                        <StatusBadge
                          status={procurementStatusKey(invoice.status)}
                          label={n.statuses[invoice.status]}
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {invoices.map((invoice) => (
                <li key={invoice.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/procurement/invoices/${invoice.id}`}
                        className="truncate text-[13.5px] font-semibold text-navy"
                      >
                        {invoice.invoiceNumber}
                      </Link>
                      <p className="mt-0.5 text-[11px] text-muted">
                        {invoice.supplier.name} · {formatDay(invoice.invoiceDate, localeKey)}
                      </p>
                    </div>
                    <StatusBadge
                      status={procurementStatusKey(invoice.status)}
                      label={n.statuses[invoice.status]}
                    />
                  </div>
                  <p className="mt-2 text-[11.5px] font-semibold text-navy">{formatTzs(invoice.amount)}</p>
                </li>
              ))}
            </ul>
          </>
        )}

        <div className="print-hidden">
          <Pagination
            page={page}
            totalPages={totalPages}
            basePath="/procurement/invoices"
            params={{ status: statusParam ?? "", page: String(page) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        </div>
      </section>
    </div>
  );
}
