import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { ArrowRightLeft } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { formatDayTime } from "@/lib/hr/format";
import { formatQty } from "@/lib/chemicals/format";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.chemicals.movements.title };
}

const PAGE_SIZE = 20;
const TYPES = ["RECEIPT", "ISSUE", "SALE", "ADJUSTMENT_POSITIVE", "ADJUSTMENT_NEGATIVE"] as const;

const sourcePath = (sourceType: string, sourceId: string): string | null => {
  switch (sourceType) {
    case "receipt":
      return `/chemicals/receipts/${sourceId}`;
    case "issue":
      return `/chemicals/issues/${sourceId}`;
    case "sale":
      return `/chemicals/sales/${sourceId}`;
    case "adjustment":
      return `/chemicals/adjustments/${sourceId}`;
    default:
      return null;
  }
};

export default async function MovementsPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; chemical?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["chemical.movements.view"]);
  const printing = params.print === "1";

  const typeParam = TYPES.includes(params.type as (typeof TYPES)[number])
    ? (params.type as (typeof TYPES)[number])
    : undefined;
  const page = Math.max(1, Number(params.page) || 1);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  const where: Prisma.ChemicalMovementWhereInput = {};
  if (typeParam) where.type = typeParam;
  if (params.chemical) where.chemicalId = params.chemical;

  const [chemicals, movements, total] = await Promise.all([
    prisma.chemical.findMany({ orderBy: { name: "asc" }, select: { id: true, code: true, name: true } }),
    prisma.chemicalMovement.findMany({
      where,
      include: {
        chemical: { select: { code: true, name: true, baseUnit: true } },
        batch: { select: { id: true, batchNumber: true } },
        createdBy: { select: { fullName: true } },
      },
      orderBy: [{ createdAt: "desc" }, { seq: "desc" }],
      skip: printing ? 0 : (page - 1) * PAGE_SIZE,
      take: printing ? undefined : PAGE_SIZE,
    }),
    prisma.chemicalMovement.count({ where }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto max-w-[1300px] space-y-5">
      <ReportPageHeader
        printTitle={t.chemicals.movements.title}
        printLabel={t.common.print}
        printFilters={[
          ...(typeParam ? [`${t.chemicals.movements.filterType}: ${t.chemicals.movements.types[typeParam]}`] : []),
          ...(params.chemical
            ? [
                `${t.chemicals.movements.filterChemical}: ${
                  chemicals.find((chemical) => chemical.id === params.chemical)?.name ?? params.chemical
                }`,
              ]
            : []),
        ]}
        eyebrow={t.chemicals.eyebrow}
        title={t.chemicals.movements.title}
        description={t.chemicals.movements.body}
        backHref="/chemicals"
        backLabel={t.chemicals.back}
      />

      <form method="get" className="card print-hidden grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto] lg:items-end sm:p-5">
        <div>
          <label htmlFor="type" className="mb-1 block text-[11.5px] font-semibold text-muted">
            {t.chemicals.movements.filterType}
          </label>
          <Select id="type" name="type" defaultValue={typeParam ?? ""}>
            <option value="">{t.chemicals.movements.allTypes}</option>
            {TYPES.map((type) => (
              <option key={type} value={type}>
                {t.chemicals.movements.types[type]}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <label htmlFor="chemical" className="mb-1 block text-[11.5px] font-semibold text-muted">
            {t.chemicals.movements.filterChemical}
          </label>
          <Select id="chemical" name="chemical" defaultValue={params.chemical ?? ""}>
            <option value="">{t.chemicals.movements.allChemicals}</option>
            {chemicals.map((chemical) => (
              <option key={chemical.id} value={chemical.id}>
                {chemical.code} · {chemical.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/chemicals/movements" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
      </form>

      <section className="card overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-3.5">
          <p className="text-[12px] text-muted">
            <span className="font-semibold text-navy">{total}</span> {t.chemicals.movements.totalRecords}
          </p>
        </div>

        {movements.length === 0 ? (
          <EmptyState icon={ArrowRightLeft} title={t.chemicals.movements.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[1080px]">
                <thead>
                  <tr>
                    <Th>{t.chemicals.movements.date}</Th>
                    <Th>{t.chemicals.movements.type}</Th>
                    <Th>{t.chemicals.movements.chemical}</Th>
                    <Th>{t.chemicals.movements.batch}</Th>
                    <Th align="right">{t.chemicals.movements.quantity}</Th>
                    <Th align="right">{t.chemicals.movements.balance}</Th>
                    <Th>{t.chemicals.movements.source}</Th>
                    <Th>{t.chemicals.movements.by}</Th>
                  </tr>
                </thead>
                <tbody>
                  {movements.map((movement) => {
                    const inbound =
                      movement.type === "RECEIPT" || movement.type === "ADJUSTMENT_POSITIVE";
                    const href = sourcePath(movement.sourceType, movement.sourceId);
                    return (
                      <Tr key={movement.id}>
                        <Td className="whitespace-nowrap text-muted">
                          {formatDayTime(movement.createdAt, localeKey)}
                        </Td>
                        <Td>
                          <Badge tone={inbound ? "success" : "neutral"}>
                            {t.chemicals.movements.types[movement.type]}
                          </Badge>
                        </Td>
                        <Td>
                          <span className="font-semibold text-navy">{movement.chemical.name}</span>
                          <p className="mt-0.5 font-mono text-[10.5px] text-muted">{movement.chemical.code}</p>
                        </Td>
                        <Td>
                          <Link
                            href={`/chemicals/batches/${movement.batchId}`}
                            className="font-mono text-[11.5px] text-muted hover:text-orange-700 hover:underline"
                          >
                            {movement.batch.batchNumber}
                          </Link>
                        </Td>
                        <Td align="right" className={inbound ? "font-semibold text-success" : "font-semibold text-danger"}>
                          {inbound ? "+" : "−"}
                          {formatQty(movement.quantity, localeKey)} {t.chemicals.units[movement.chemical.baseUnit]}
                        </Td>
                        <Td align="right" className="font-semibold text-navy">
                          {formatQty(movement.balanceAfter, localeKey)} {t.chemicals.units[movement.chemical.baseUnit]}
                        </Td>
                        <Td>
                          {href ? (
                            <Link
                              href={href}
                              className="text-[12px] font-semibold text-orange-700 hover:underline"
                            >
                              {t.chemicals.movements.viewSource}
                            </Link>
                          ) : (
                            <span className="text-muted">—</span>
                          )}
                        </Td>
                        <Td className="text-muted">{movement.createdBy?.fullName ?? "—"}</Td>
                      </Tr>
                    );
                  })}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line print-hidden md:hidden">
              {movements.map((movement) => {
                const inbound =
                  movement.type === "RECEIPT" || movement.type === "ADJUSTMENT_POSITIVE";
                const href = sourcePath(movement.sourceType, movement.sourceId);
                return (
                  <li key={movement.id} className="px-5 py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-semibold text-navy">{movement.chemical.name}</p>
                        <p className="mt-0.5 text-[11px] text-muted">
                          {movement.batch.batchNumber} · {formatDayTime(movement.createdAt, localeKey)}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 text-[13px] font-bold tabular-nums ${
                          inbound ? "text-success" : "text-danger"
                        }`}
                      >
                        {inbound ? "+" : "−"}
                        {formatQty(movement.quantity, localeKey)}{" "}
                        {t.chemicals.units[movement.chemical.baseUnit]}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-muted">
                      <Badge tone={inbound ? "success" : "neutral"}>
                        {t.chemicals.movements.types[movement.type]}
                      </Badge>
                      <span>
                        {t.chemicals.movements.balance}: {formatQty(movement.balanceAfter, localeKey)}
                      </span>
                      {href ? (
                        <Link href={href} className="font-semibold text-orange-700 hover:underline">
                          {t.chemicals.movements.viewSource}
                        </Link>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}

        {!printing ? (
          <Pagination
            page={page}
            totalPages={totalPages}
            basePath="/chemicals/movements"
            params={{ type: typeParam ?? "", chemical: params.chemical ?? "", page: String(page) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        ) : null}
      </section>
    </div>
  );
}
