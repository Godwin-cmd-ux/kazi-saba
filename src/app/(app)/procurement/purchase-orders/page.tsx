import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { ShoppingCart } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { formatDay, formatTzs } from "@/lib/hr/format";
import { procurementStatusKey, purchaseOrderNumber } from "@/lib/procurement/format";
import { buttonClasses } from "@/components/ui/button";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.procurement.purchaseOrders.title };
}

const PAGE_SIZE = 12;
const STATUSES = ["SUBMITTED", "APPROVED", "REJECTED"] as const;

export default async function PurchaseOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["procurement.purchase_orders.view"]);

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const printing = params.print === "1";
  const page = printing ? 1 : Math.max(1, Number(params.page) || 1);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const where: Prisma.PurchaseOrderWhereInput = statusParam ? { status: statusParam } : {};
  const p = t.procurement.purchaseOrders;

  const [orders, total] = await Promise.all([
    prisma.purchaseOrder.findMany({
      where,
      include: {
        supplier: { select: { name: true } },
        _count: { select: { receipts: true, invoices: true } },
      },
      orderBy: [{ orderDate: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: printing ? undefined : PAGE_SIZE,
    }),
    prisma.purchaseOrder.count({ where }),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPrintHeader
        title={p.title}
        filters={statusParam ? [p.statuses[statusParam]] : []}
      />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.procurement.eyebrow}
          title={p.title}
          description={p.body}
          backHref="/procurement"
          backLabel={t.procurement.back}
          actions={<PrintReportButton label={t.common.print} />}
        />
      </div>

      <form method="get" className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5 print-hidden">
        <Select name="status" defaultValue={statusParam ?? ""} className="sm:w-56" aria-label={p.filterStatus}>
          <option value="">{p.allStatuses}</option>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {p.statuses[status]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/procurement/purchase-orders" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {p.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {orders.length === 0 ? (
          <EmptyState icon={ShoppingCart} title={p.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[940px]">
                <thead>
                  <tr>
                    <Th>{p.number}</Th>
                    <Th>{p.supplier}</Th>
                    <Th>{p.orderDate}</Th>
                    <Th align="right">{p.total}</Th>
                    <Th align="right">{p.receipts}</Th>
                    <Th align="right">{p.invoices}</Th>
                    <Th>{p.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((order) => (
                    <Tr key={order.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link
                          href={`/procurement/purchase-orders/${order.id}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {purchaseOrderNumber(order.seq, order.orderDate)}
                        </Link>
                      </Td>
                      <Td>
                        <Link
                          href={`/procurement/purchase-orders/${order.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {order.supplier.name}
                        </Link>
                      </Td>
                      <Td className="whitespace-nowrap text-muted">{formatDay(order.orderDate, localeKey)}</Td>
                      <Td align="right" className="whitespace-nowrap font-semibold text-navy">
                        {formatTzs(order.total)}
                      </Td>
                      <Td align="right" className="text-muted">
                        {order._count.receipts}
                      </Td>
                      <Td align="right" className="text-muted">
                        {order._count.invoices}
                      </Td>
                      <Td>
                        <StatusBadge status={procurementStatusKey(order.status)} label={p.statuses[order.status]} />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {orders.map((order) => (
                <li key={order.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/procurement/purchase-orders/${order.id}`}
                        className="truncate text-[13.5px] font-semibold text-navy"
                      >
                        {order.supplier.name}
                      </Link>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {purchaseOrderNumber(order.seq, order.orderDate)} ·{" "}
                        {formatDay(order.orderDate, localeKey)}
                      </p>
                    </div>
                    <StatusBadge status={procurementStatusKey(order.status)} label={p.statuses[order.status]} />
                  </div>
                  <p className="mt-2 text-[11.5px] text-muted">{formatTzs(order.total)}</p>
                </li>
              ))}
            </ul>
          </>
        )}

        <div className="print-hidden">
          <Pagination
            page={page}
            totalPages={totalPages}
            basePath="/procurement/purchase-orders"
            params={{ status: statusParam ?? "", page: String(page) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        </div>
      </section>
    </div>
  );
}
