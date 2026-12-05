import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { stockSnapshot } from "@/lib/chemicals/ledger";
import { expiryState } from "@/lib/chemicals/format";
import {
  ChemicalStockView,
  STOCK_STATUSES,
  type StockFilters,
  type StockRow,
} from "@/components/chemicals/stock-view";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.chemicals.stock.title };
}

const PAGE_SIZE = 15;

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

  const statusParam = STOCK_STATUSES.includes(params.status as (typeof STOCK_STATUSES)[number])
    ? (params.status as (typeof STOCK_STATUSES)[number])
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

  const rows: StockRow[] = batches.map((batch) => {
    const onHand = balances.get(batch.id) ?? 0;
    const reserved = reservations.get(batch.id) ?? 0;
    return {
      batchId: batch.id,
      chemicalId: batch.chemical.id,
      chemicalName: batch.chemical.name,
      chemicalCode: batch.chemical.code,
      baseUnit: batch.chemical.baseUnit,
      reorderLevel:
        batch.chemical.reorderLevel === null ? null : batch.chemical.reorderLevel.toString(),
      batchNumber: batch.batchNumber,
      locationId: batch.locationId,
      locationName: batch.location.name,
      expiryDate: batch.expiryDate ? batch.expiryDate.toISOString() : null,
      receivedAt: batch.receivedAt ? batch.receivedAt.toISOString() : null,
      createdAt: batch.createdAt.toISOString(),
      onHand,
      reserved,
    };
  });

  const filtered = rows.filter((row) => {
    const belowReorder = row.reorderLevel !== null && row.onHand < Number(row.reorderLevel);
    const expiry = expiryState(row.expiryDate ? new Date(row.expiryDate) : null);
    switch (statusParam) {
      case "IN_STOCK":
        return row.onHand > 0;
      case "LOW":
        return row.onHand > 0 && belowReorder;
      case "EXPIRING":
        return row.onHand > 0 && expiry === "EXPIRING";
      case "EXPIRED":
        return row.onHand > 0 && expiry === "EXPIRED";
      default:
        return true;
    }
  });

  const page = Math.max(1, Number(params.page) || 1);
  const visible = printing ? filtered : filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const filters: StockFilters = {
    chemical: params.chemical ?? "",
    location: params.location ?? "",
    status: statusParam ?? "",
  };

  return (
    <ChemicalStockView
      t={t}
      locale={locale}
      initialRows={visible}
      initialTotal={filtered.length}
      initialChemicals={chemicals}
      initialLocations={locations}
      initialFilters={filters}
      initialPage={page}
      printMode={printing}
    />
  );
}
