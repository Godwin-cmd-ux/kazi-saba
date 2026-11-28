import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { ClipboardList, Plus } from "lucide-react";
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
import { chemicalStatusKey, receiptNumber } from "@/lib/chemicals/format";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.chemicals.receipts.title };
}

const PAGE_SIZE = 12;
const STATUSES = ["PENDING", "POSTED", "CANCELLED"] as const;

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
  assertPageAccess(user, ["chemical.receipts.view"]);
  const printing = params.print === "1";

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const page = Math.max(1, Number(params.page) || 1);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const where: Prisma.ChemicalReceiptWhereInput = statusParam ? { status: statusParam } : {};

  const [receipts, total] = await Promise.all([
    prisma.chemicalReceipt.findMany({
      where,
      include: {
        createdBy: { select: { fullName: true } },
        _count: { select: { lines: true } },
      },
      orderBy: [{ receivedDate: "desc" }, { createdAt: "desc" }],
      skip: printing ? 0 : (page - 1) * PAGE_SIZE,
      take: printing ? undefined : PAGE_SIZE,
    }),
    prisma.chemicalReceipt.count({ where }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPageHeader
        printTitle={t.chemicals.receipts.title}
        printLabel={t.common.print}
        printFilters={
          statusParam
            ? [`${t.chemicals.receipts.filterStatus}: ${t.chemicals.receipts.statuses[statusParam]}`]
            : []
        }
        eyebrow={t.chemicals.eyebrow}
        title={t.chemicals.receipts.title}
        description={t.chemicals.receipts.body}
        backHref="/chemicals"
        backLabel={t.chemicals.back}
        actions={
          canDo(user, "chemical.receipts.create") ? (
            <Link href="/chemicals/receipts/new" className={buttonClasses()}>
              <Plus className="h-4 w-4" aria-hidden />
              {t.chemicals.receipts.new}
            </Link>
          ) : null
        }
      />

      <form method="get" className="card print-hidden flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
        <Select
          name="status"
          defaultValue={statusParam ?? ""}
          className="sm:w-56"
          aria-label={t.chemicals.receipts.filterStatus}
        >
          <option value="">{t.chemicals.receipts.allStatuses}</option>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {t.chemicals.receipts.statuses[status]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/chemicals/receipts" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {t.chemicals.receipts.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {receipts.length === 0 ? (
          <EmptyState icon={ClipboardList} title={t.chemicals.receipts.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[900px]">
                <thead>
                  <tr>
                    <Th>{t.chemicals.receipts.number}</Th>
                    <Th>{t.chemicals.receipts.date}</Th>
                    <Th>{t.chemicals.receipts.supplier}</Th>
                    <Th>{t.chemicals.receipts.deliveryNote}</Th>
                    <Th align="right">{t.chemicals.receipts.totalLines}</Th>
                    <Th>{t.chemicals.receipts.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {receipts.map((receipt) => (
                    <Tr key={receipt.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link
                          href={`/chemicals/receipts/${receipt.id}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {receiptNumber(receipt.seq, receipt.receivedDate)}
                        </Link>
                      </Td>
                      <Td className="whitespace-nowrap text-muted">{formatDay(receipt.receivedDate, localeKey)}</Td>
                      <Td>
                        <Link
                          href={`/chemicals/receipts/${receipt.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {receipt.supplierName}
                        </Link>
                        <p className="mt-0.5 text-[11px] text-muted">{receipt.createdBy.fullName}</p>
                      </Td>
                      <Td className="text-muted">{receipt.deliveryNoteRef ?? "—"}</Td>
                      <Td align="right" className="font-semibold text-navy">
                        {receipt._count.lines}
                      </Td>
                      <Td>
                        <StatusBadge
                          status={chemicalStatusKey(receipt.status)}
                          label={t.chemicals.receipts.statuses[receipt.status]}
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line print-hidden md:hidden">
              {receipts.map((receipt) => (
                <li key={receipt.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/chemicals/receipts/${receipt.id}`}
                        className="truncate text-[13.5px] font-semibold text-navy"
                      >
                        {receipt.supplierName}
                      </Link>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {receiptNumber(receipt.seq, receipt.receivedDate)} ·{" "}
                        {formatDay(receipt.receivedDate, localeKey)}
                      </p>
                    </div>
                    <StatusBadge
                      status={chemicalStatusKey(receipt.status)}
                      label={t.chemicals.receipts.statuses[receipt.status]}
                    />
                  </div>
                  <p className="mt-2 text-[11.5px] text-muted">
                    {receipt._count.lines} {t.chemicals.receipts.totalLines.toLowerCase()}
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
            basePath="/chemicals/receipts"
            params={{ status: statusParam ?? "", page: String(page) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        ) : null}
      </section>
    </div>
  );
}
