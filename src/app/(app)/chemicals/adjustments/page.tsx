import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { Layers, Plus } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatDay } from "@/lib/hr/format";
import { adjustmentNumber, chemicalStatusKey, formatQty } from "@/lib/chemicals/format";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.chemicals.adjustments.title };
}

const PAGE_SIZE = 12;
const STATUSES = ["PENDING", "APPROVED", "REJECTED"] as const;

export default async function AdjustmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["chemical.adjustments.view"]);
  const printing = params.print === "1";

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const page = Math.max(1, Number(params.page) || 1);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const where: Prisma.ChemicalAdjustmentWhereInput = statusParam ? { status: statusParam } : {};

  const [adjustments, total] = await Promise.all([
    prisma.chemicalAdjustment.findMany({
      where,
      include: {
        requestedBy: { select: { fullName: true } },
        batch: { include: { chemical: { select: { code: true, name: true, baseUnit: true } } } },
      },
      orderBy: [{ adjustmentDate: "desc" }, { createdAt: "desc" }],
      skip: printing ? 0 : (page - 1) * PAGE_SIZE,
      take: printing ? undefined : PAGE_SIZE,
    }),
    prisma.chemicalAdjustment.count({ where }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPageHeader
        printTitle={t.chemicals.adjustments.title}
        printLabel={t.common.print}
        printFilters={
          statusParam
            ? [`${t.chemicals.adjustments.filterStatus}: ${t.chemicals.adjustments.statuses[statusParam]}`]
            : []
        }
        eyebrow={t.chemicals.eyebrow}
        title={t.chemicals.adjustments.title}
        description={t.chemicals.adjustments.body}
        backHref="/chemicals"
        backLabel={t.chemicals.back}
        actions={
          canDo(user, "chemical.adjustments.create") ? (
            <Link href="/chemicals/adjustments/new" className={buttonClasses()}>
              <Plus className="h-4 w-4" aria-hidden />
              {t.chemicals.adjustments.new}
            </Link>
          ) : null
        }
      />

      <form method="get" className="card print-hidden flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
        <Select
          name="status"
          defaultValue={statusParam ?? ""}
          className="sm:w-56"
          aria-label={t.chemicals.adjustments.filterStatus}
        >
          <option value="">{t.chemicals.adjustments.allStatuses}</option>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {t.chemicals.adjustments.statuses[status]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/chemicals/adjustments" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {t.chemicals.adjustments.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {adjustments.length === 0 ? (
          <EmptyState icon={Layers} title={t.chemicals.adjustments.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[940px]">
                <thead>
                  <tr>
                    <Th>{t.chemicals.adjustments.number}</Th>
                    <Th>{t.chemicals.adjustments.date}</Th>
                    <Th>{t.chemicals.adjustments.batch}</Th>
                    <Th>{t.chemicals.adjustments.type}</Th>
                    <Th align="right">{t.chemicals.adjustments.quantity}</Th>
                    <Th>{t.chemicals.adjustments.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {adjustments.map((adjustment) => (
                    <Tr key={adjustment.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link
                          href={`/chemicals/adjustments/${adjustment.id}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {adjustmentNumber(adjustment.seq, adjustment.adjustmentDate)}
                        </Link>
                      </Td>
                      <Td className="whitespace-nowrap text-muted">
                        {formatDay(adjustment.adjustmentDate, localeKey)}
                      </Td>
                      <Td>
                        <Link
                          href={`/chemicals/adjustments/${adjustment.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {adjustment.batch.chemical.name}
                        </Link>
                        <p className="mt-0.5 font-mono text-[10.5px] text-muted">
                          {adjustment.batch.batchNumber} · {adjustment.requestedBy.fullName}
                        </p>
                      </Td>
                      <Td>
                        <Badge tone={adjustment.type === "POSITIVE" ? "success" : "danger"}>
                          {t.chemicals.adjustments.types[adjustment.type]}
                        </Badge>
                      </Td>
                      <Td align="right" className="font-semibold text-navy">
                        {formatQty(adjustment.quantity, localeKey)}{" "}
                        {t.chemicals.units[adjustment.batch.chemical.baseUnit]}
                      </Td>
                      <Td>
                        <StatusBadge
                          status={chemicalStatusKey(adjustment.status)}
                          label={t.chemicals.adjustments.statuses[adjustment.status]}
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line print-hidden md:hidden">
              {adjustments.map((adjustment) => (
                <li key={adjustment.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/chemicals/adjustments/${adjustment.id}`}
                        className="truncate text-[13.5px] font-semibold text-navy"
                      >
                        {adjustment.batch.chemical.name}
                      </Link>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {adjustmentNumber(adjustment.seq, adjustment.adjustmentDate)} ·{" "}
                        {formatDay(adjustment.adjustmentDate, localeKey)}
                      </p>
                    </div>
                    <StatusBadge
                      status={chemicalStatusKey(adjustment.status)}
                      label={t.chemicals.adjustments.statuses[adjustment.status]}
                    />
                  </div>
                  <p className="mt-2 text-[11.5px] text-muted">
                    {t.chemicals.adjustments.types[adjustment.type]}:{" "}
                    <span className="font-semibold text-navy">
                      {formatQty(adjustment.quantity, localeKey)}{" "}
                      {t.chemicals.units[adjustment.batch.chemical.baseUnit]}
                    </span>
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
            basePath="/chemicals/adjustments"
            params={{ status: statusParam ?? "", page: String(page) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        ) : null}
      </section>
    </div>
  );
}
