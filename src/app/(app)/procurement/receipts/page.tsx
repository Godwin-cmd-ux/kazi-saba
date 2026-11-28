import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { Truck } from "lucide-react";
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
import { formatDay } from "@/lib/hr/format";
import { goodsReceiptNumber, procurementStatusKey } from "@/lib/procurement/format";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.procurement.receipts.title };
}

const PAGE_SIZE = 12;
const STATUSES = ["PENDING", "POSTED"] as const;

export default async function ReceiptsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["procurement.receipts.view"]);

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const page = Math.max(1, Number(params.page) || 1);
  const print = params.print === "1";
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const where: Prisma.GoodsReceiptWhereInput = statusParam ? { status: statusParam } : {};
  const r = t.procurement.receipts;

  const [receipts, total] = await Promise.all([
    prisma.goodsReceipt.findMany({
      where,
      include: {
        po: { select: { seq: true, orderDate: true, supplier: { select: { name: true } } } },
        _count: { select: { lines: true } },
      },
      orderBy: [{ receivedAt: "desc" }, { createdAt: "desc" }],
      skip: print ? 0 : (page - 1) * PAGE_SIZE,
      take: print ? undefined : PAGE_SIZE,
    }),
    prisma.goodsReceipt.count({ where }),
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
          actions={
            <>
              <PrintReportButton label={t.common.print} />
              {canDo(user, "procurement.receipts.create") ? (
                <Link href="/procurement/receipts/new" className={buttonClasses()}>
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
          <Link href="/procurement/receipts" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {r.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {receipts.length === 0 ? (
          <EmptyState icon={Truck} title={r.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[860px]">
                <thead>
                  <tr>
                    <Th>{r.number}</Th>
                    <Th>{r.supplier}</Th>
                    <Th>{r.receivedAt}</Th>
                    <Th>{r.deliveryNote}</Th>
                    <Th align="right">{r.lines}</Th>
                    <Th>{r.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {receipts.map((receipt) => (
                    <Tr key={receipt.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link
                          href={`/procurement/receipts/${receipt.id}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {goodsReceiptNumber(receipt.seq, receipt.receivedAt)}
                        </Link>
                      </Td>
                      <Td>
                        <Link
                          href={`/procurement/receipts/${receipt.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {receipt.po.supplier.name}
                        </Link>
                        <p className="mt-0.5 font-mono text-[10.5px] text-muted">
                          {t.procurement.purchaseOrders.number}
                        </p>
                      </Td>
                      <Td className="whitespace-nowrap text-muted">{formatDay(receipt.receivedAt, localeKey)}</Td>
                      <Td className="text-muted">{receipt.deliveryNoteRef ?? "—"}</Td>
                      <Td align="right" className="font-semibold text-navy">
                        {receipt._count.lines}
                      </Td>
                      <Td>
                        <StatusBadge
                          status={procurementStatusKey(receipt.status)}
                          label={r.statuses[receipt.status]}
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {receipts.map((receipt) => (
                <li key={receipt.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/procurement/receipts/${receipt.id}`}
                        className="truncate text-[13.5px] font-semibold text-navy"
                      >
                        {receipt.po.supplier.name}
                      </Link>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {goodsReceiptNumber(receipt.seq, receipt.receivedAt)} ·{" "}
                        {formatDay(receipt.receivedAt, localeKey)}
                      </p>
                    </div>
                    <StatusBadge
                      status={procurementStatusKey(receipt.status)}
                      label={r.statuses[receipt.status]}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}

        {!print ? (
          <Pagination
            page={page}
            totalPages={totalPages}
            basePath="/procurement/receipts"
            params={{ status: statusParam ?? "", page: String(page) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        ) : null}
      </section>
    </div>
  );
}
