import type { Metadata } from "next";
import {
  InventoryView,
  type InventoryLotRow,
  type InventoryMovementRow,
} from "@/components/gold/inventory-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { locationBalances, totalCustody } from "@/lib/gold/ledger";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.gold.inventory.title };
}

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["gold.inventory.view"]);
  const printing = params.print === "1";

  const [custody, locations, lots, movements] = await Promise.all([
    totalCustody(prisma),
    prisma.location.findMany({
      where: { department: { code: "GOLD" } },
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true },
    }),
    prisma.goldLot.findMany({
      include: {
        location: { select: { name: true } },
        purchase: {
          select: { id: true, seq: true, purchaseDate: true, kyc: { select: { legalName: true } } },
        },
      },
      orderBy: [{ receivedAt: "desc" }],
      take: printing ? undefined : 20,
    }),
    prisma.goldMovement.findMany({
      include: {
        location: { select: { name: true } },
        lot: { select: { seq: true } },
      },
      orderBy: [{ movedAt: "desc" }, { createdAt: "desc" }],
      take: printing ? undefined : 20,
    }),
  ]);

  const balances = await locationBalances(
    prisma,
    locations.map((location) => location.id),
  );
  const lotCount = await prisma.goldLot.count();

  const viewLots: InventoryLotRow[] = lots.map((lot) => ({
    id: lot.id,
    seq: lot.seq,
    purchaseId: lot.purchase.id,
    purchaseSeq: lot.purchase.seq,
    purchaseDate: lot.purchase.purchaseDate.toISOString(),
    sellerName: lot.purchase.kyc.legalName,
    locationName: lot.location.name,
    receivedAt: lot.receivedAt.toISOString(),
    purity: Number(lot.purity),
    fineWeight: Number(lot.fineWeight),
    status: lot.status,
  }));

  const viewMovements: InventoryMovementRow[] = movements.map((movement) => ({
    id: movement.id,
    type: movement.type,
    movedAt: movement.movedAt.toISOString(),
    locationName: movement.location.name,
    lotSeq: movement.lot?.seq ?? null,
    fineWeight: Number(movement.fineWeight),
  }));

  return (
    <InventoryView
      t={t}
      locale={locale}
      initialCustody={custody}
      initialLotCount={lotCount}
      initialLocations={locations}
      initialBalances={locations.map((location) => ({
        id: location.id,
        fine: balances.get(location.id)?.fine ?? 0,
        gross: balances.get(location.id)?.gross ?? 0,
      }))}
      initialLots={viewLots}
      initialMovements={viewMovements}
      printMode={printing}
    />
  );
}
