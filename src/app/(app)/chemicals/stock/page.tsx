import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { Layers } from "lucide-react";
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
import { formatDay } from "@/lib/hr/format";
import { stockSnapshot } from "@/lib/chemicals/ledger";
import { expiryState, formatQty } from "@/lib/chemicals/format";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.chemicals.stock.title };
}

const PAGE_SIZE = 15;
const STATUSES = ["IN_STOCK", "LOW", "EXPIRING", "EXPIRED"] as const;
type StockStatus = (typeof STATUSES)[number];

const statusLabels: Record<StockStatus, "statusInStock" | "statusLow" | "statusExpiring" | "statusExpired"> = {
  IN_STOCK: "statusInStock",
  LOW: "statusLow",
  EXPIRING: "statusExpiring",
  EXPIRED: "statusExpired",
};

export default async function ChemicalStockPage({
  searchParams,
}: {
  searchParams: Promise<{ chemical?: string; location?: string; status?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["chemical.inventory.view"]);
  const printing = params.print === "1";

  const statusParam = STATUSES.includes(params.status as StockStatus)
    ? (params.status as StockStatus)
    : undefined;

  const where: Prisma.ChemicalBatchWhereInput = {};
  if (params.chemical) where.chemicalId = params.chemical;
  if (params.location) where.locationId = params.location;

  const [chemicals, locations, batches] = await Promise.all([
    prisma.chemical.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, code: true, name: true },
    }),
    prisma.location.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.chemicalBatch.findMany({
      where,
      include: {
        chemical: { select: { id: true, code: true, name: true, baseUnit: true, reorderLevel: true } },
        location: { select: { name: true } },
      },
      orderBy: [{ receivedAt: "desc" }, { createdAt: "desc" }],
    }),
  ]);

  const { balances, reservations } = await stockSnapshot(
    prisma,
    batches.map((batch) => batch.id),
  );

  const rows = batches
    .map((batch) => {
      const onHand = balances.get(batch.id) ?? 0;
      const reserved = reservations.get(batch.id) ?? 0;
      const available = Math.max(0, onHand - reserved);
      const belowReorder =
        batch.chemical.reorderLevel !== null && onHand < Number(batch.chemical.reorderLevel);
      return {
        batch,
        onHand,
        reserved,
        available,
        belowReorder,
        expiry: expiryState(batch.expiryDate),
      };
    })
    .filter((row) => {
      switch (statusParam) {
        case "IN_STOCK":
          return row.onHand > 0;
        case "LOW":
          return row.onHand > 0 && row.belowReorder;
        case "EXPIRING":
          return row.onHand > 0 && row.expiry === "EXPIRING";
        case "EXPIRED":
          return row.onHand > 0 && row.expiry === "EXPIRED";
        default:
          return true;
      }
    });

  const page = Math.max(1, Number(params.page) || 1);
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const visible = printing ? rows : rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  return (
    <div className="mx-auto max-w-[1300px] space-y-5">
      <ReportPageHeader
        printTitle={t.chemicals.stock.title}
        printLabel={t.common.print}
        printFilters={[
          ...(params.chemical
            ? [
                `${t.chemicals.stock.filterChemical}: ${
                  chemicals.find((chemical) => chemical.id === params.chemical)?.name ?? params.chemical
                }`,
              ]
            : []),
          ...(params.location
            ? [
                `${t.chemicals.stock.filterLocation}: ${
                  locations.find((location) => location.id === params.location)?.name ?? params.location
                }`,
              ]
            : []),
          ...(statusParam
            ? [`${t.chemicals.stock.filterStatus}: ${t.chemicals.stock[statusLabels[statusParam]]}`]
            : []),
        ]}
        eyebrow={t.chemicals.eyebrow}
        title={t.chemicals.stock.title}
        description={t.chemicals.stock.body}
        backHref="/chemicals"
        backLabel={t.chemicals.back}
      />

      <form method="get" className="card print-hidden grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto] lg:items-end sm:p-5">
        <div>
          <label htmlFor="chemical" className="mb-1 block text-[11.5px] font-semibold text-muted">
            {t.chemicals.stock.filterChemical}
          </label>
          <Select id="chemical" name="chemical" defaultValue={params.chemical ?? ""}>
            <option value="">{t.chemicals.stock.allChemicals}</option>
            {chemicals.map((chemical) => (
              <option key={chemical.id} value={chemical.id}>
                {chemical.code} · {chemical.name}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <label htmlFor="location" className="mb-1 block text-[11.5px] font-semibold text-muted">
            {t.chemicals.stock.filterLocation}
          </label>
          <Select id="location" name="location" defaultValue={params.location ?? ""}>
            <option value="">{t.chemicals.stock.allLocations}</option>
            {locations.map((location) => (
              <option key={location.id} value={location.id}>
                {location.name}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <label htmlFor="status" className="mb-1 block text-[11.5px] font-semibold text-muted">
            {t.chemicals.stock.filterStatus}
          </label>
          <Select id="status" name="status" defaultValue={statusParam ?? ""}>
            <option value="">{t.chemicals.stock.statusAll}</option>
            {STATUSES.map((status) => (
              <option key={status} value={status}>
                {t.chemicals.stock[statusLabels[status]]}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/chemicals/stock" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
      </form>

      <section className="card overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-3.5">
          <p className="text-[12px] text-muted">
            <span className="font-semibold text-navy">{rows.length}</span> {t.chemicals.stock.totalBatches}
          </p>
        </div>

        {rows.length === 0 ? (
          <EmptyState icon={Layers} title={t.chemicals.stock.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[960px]">
                <thead>
                  <tr>
                    <Th>{t.chemicals.stock.chemical}</Th>
                    <Th>{t.chemicals.stock.batch}</Th>
                    <Th>{t.chemicals.stock.location}</Th>
                    <Th align="right">{t.chemicals.stock.available}</Th>
                    <Th align="right">{t.chemicals.stock.reserved}</Th>
                    <Th>{t.chemicals.stock.expiry}</Th>
                    <Th align="right">{t.chemicals.stock.reorder}</Th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((row) => {
                    const unit = t.chemicals.units[row.batch.chemical.baseUnit];
                    return (
                      <Tr key={row.batch.id}>
                        <Td>
                          <Link
                            href={`/chemicals/batches/${row.batch.id}`}
                            className="font-semibold text-navy hover:text-orange-700 hover:underline"
                          >
                            {row.batch.chemical.name}
                          </Link>
                          <p className="mt-0.5 font-mono text-[11px] text-muted">{row.batch.chemical.code}</p>
                        </Td>
                        <Td className="font-mono text-[11.5px] text-muted">{row.batch.batchNumber}</Td>
                        <Td className="text-muted">{row.batch.location.name}</Td>
                        <Td align="right">
                          <div className="flex items-center justify-end gap-2">
                            {row.belowReorder ? <Badge tone="warning">{t.chemicals.stock.belowReorder}</Badge> : null}
                            <span className="font-semibold text-navy">
                              {formatQty(row.onHand, localeKey)} {unit}
                            </span>
                          </div>
                        </Td>
                        <Td align="right" className="text-muted">
                          {row.reserved > 0 ? `${formatQty(row.reserved, localeKey)} ${unit}` : "—"}
                        </Td>
                        <Td>
                          {row.expiry === "NONE" ? (
                            <span className="text-muted">{t.chemicals.stock.noExpiry}</span>
                          ) : row.expiry === "EXPIRED" ? (
                            <Badge tone="danger">{t.chemicals.stock.expired}</Badge>
                          ) : row.expiry === "EXPIRING" ? (
                            <Badge tone="orange">{t.chemicals.stock.expiringSoon}</Badge>
                          ) : (
                            <span className="text-muted">{formatDay(row.batch.expiryDate!, localeKey)}</span>
                          )}
                        </Td>
                        <Td align="right" className="text-muted">
                          {row.batch.chemical.reorderLevel !== null
                            ? `${formatQty(row.batch.chemical.reorderLevel, localeKey)} ${unit}`
                            : t.chemicals.stock.setReorder}
                        </Td>
                      </Tr>
                    );
                  })}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line print-hidden md:hidden">
              {visible.map((row) => {
                const unit = t.chemicals.units[row.batch.chemical.baseUnit];
                return (
                  <li key={row.batch.id} className="px-5 py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Link
                          href={`/chemicals/batches/${row.batch.id}`}
                          className="truncate text-[13.5px] font-semibold text-navy"
                        >
                          {row.batch.chemical.name}
                        </Link>
                        <p className="mt-0.5 text-[11.5px] text-muted">
                          {row.batch.batchNumber} · {row.batch.location.name}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        {row.belowReorder ? <Badge tone="warning">{t.chemicals.stock.belowReorder}</Badge> : null}
                        <span className="text-[13px] font-bold tabular-nums text-navy">
                          {formatQty(row.onHand, localeKey)} {unit}
                        </span>
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-muted">
                      <span>
                        {t.chemicals.stock.reserved}: {formatQty(row.reserved, localeKey)} {unit}
                      </span>
                      <span>
                        {t.chemicals.stock.expiry}:{" "}
                        {row.expiry === "NONE"
                          ? t.chemicals.stock.noExpiry
                          : row.expiry === "EXPIRED"
                            ? t.chemicals.stock.expired
                            : row.expiry === "EXPIRING"
                              ? t.chemicals.stock.expiringSoon
                              : formatDay(row.batch.expiryDate!, localeKey)}
                      </span>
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
            basePath="/chemicals/stock"
            params={{
              chemical: params.chemical ?? "",
              location: params.location ?? "",
              status: statusParam ?? "",
              page: String(page),
            }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        ) : null}
      </section>
    </div>
  );
}
