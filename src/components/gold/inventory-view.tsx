"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Boxes, Scale, Vault } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { StatCard } from "@/components/ui/stat-card";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { StatusBadge, Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import type { Dictionary } from "@/i18n";
import { formatDay, formatDayTime } from "@/lib/hr/format";
import {
  formatGrams,
  formatPurity,
  goldStatusKey,
  lotNumber,
  purchaseNumber,
} from "@/lib/gold/format";
import { desktopBridge } from "@/lib/desktop/bridge";

export type InventoryLocationRow = { id: string; name: string; code: string };
export type InventoryBalanceRow = { id: string; fine: number; gross: number };
export type InventoryLotRow = {
  id: string;
  seq: number | null;
  purchaseId: string;
  purchaseSeq: number | null;
  purchaseDate: string;
  sellerName: string;
  locationName: string;
  receivedAt: string;
  purity: number;
  fineWeight: number;
  status: string;
};
export type InventoryMovementRow = {
  id: string;
  type: string;
  movedAt: string;
  locationName: string;
  lotSeq: number | null;
  fineWeight: number;
};

const MOVEMENT_SIGN: Record<string, 1 | -1> = {
  RECEIPT: 1,
  TRANSFER_IN: 1,
  SALE: -1,
  TRANSFER_OUT: -1,
};

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function toNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function roundGrams(value: number): number {
  return Math.round((value + Number.EPSILON) * 1_000) / 1_000;
}

type LocalInventory = {
  custody: { fine: number; gross: number };
  lotCount: number;
  locations: InventoryLocationRow[];
  balances: InventoryBalanceRow[];
  lots: InventoryLotRow[];
  movements: InventoryMovementRow[];
};

/** Rebuilds the custody view from the local snapshot rows. */
export function buildLocalInventory(rows: {
  departments: Record<string, unknown>[];
  locations: Record<string, unknown>[];
  lots: Record<string, unknown>[];
  movements: Record<string, unknown>[];
  purchases: Record<string, unknown>[];
  kycs: Record<string, unknown>[];
}): LocalInventory {
  const goldDepartmentIds = new Set(
    rows.departments.filter((row) => asString(row.code) === "GOLD").map((row) => asString(row.id)),
  );
  const custodyLocations = rows.locations.filter((row) =>
    goldDepartmentIds.has(asString(row.departmentId)),
  );
  const locationNames = new Map(
    custodyLocations.map((row) => [asString(row.id), asString(row.name)]),
  );
  const sellerNames = new Map(rows.kycs.map((row) => [asString(row.id), asString(row.legalName)]));
  const purchaseById = new Map(rows.purchases.map((row) => [asString(row.id), row]));
  const lotSeqById = new Map<string, number | null>(
    rows.lots.map((row) => [
      asString(row.id),
      typeof row.seq === "number" ? row.seq : null,
    ]),
  );

  const balances = new Map<string, { fine: number; gross: number }>();
  let totalFine = 0;
  let totalGross = 0;
  for (const movement of rows.movements) {
    const locationId = asString(movement.locationId);
    if (!locationId) continue;
    const sign = MOVEMENT_SIGN[asString(movement.type)] ?? 0;
    const fine = sign * toNumber(movement.fineWeight);
    const gross = sign * toNumber(movement.grossWeight);
    const current = balances.get(locationId) ?? { fine: 0, gross: 0 };
    balances.set(locationId, {
      fine: roundGrams(current.fine + fine),
      gross: roundGrams(current.gross + gross),
    });
    totalFine = roundGrams(totalFine + fine);
    totalGross = roundGrams(totalGross + gross);
  }

  const locations = custodyLocations
    .map((row) => ({
      id: asString(row.id),
      name: asString(row.name),
      code: asString(row.code),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const lots = rows.lots
    .map((row) => {
      const purchase = purchaseById.get(asString(row.purchaseId));
      return {
        id: asString(row.id),
        seq: typeof row.seq === "number" ? row.seq : null,
        purchaseId: asString(row.purchaseId),
        purchaseSeq: purchase && typeof purchase.seq === "number" ? purchase.seq : null,
        purchaseDate: purchase ? asString(purchase.purchaseDate) : "",
        sellerName: purchase ? (sellerNames.get(asString(purchase.kycId)) ?? "—") : "—",
        locationName: locationNames.get(asString(row.locationId)) ?? "—",
        receivedAt: asString(row.receivedAt),
        purity: toNumber(row.purity),
        fineWeight: toNumber(row.fineWeight),
        status: asString(row.status) || "AVAILABLE",
      };
    })
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt) || b.id.localeCompare(a.id));

  const movements = rows.movements
    .map((row) => ({
      id: asString(row.id),
      type: asString(row.type),
      movedAt: asString(row.movedAt),
      locationName: locationNames.get(asString(row.locationId)) ?? "—",
      lotSeq: lotSeqById.get(asString(row.lotId)) ?? null,
      fineWeight: toNumber(row.fineWeight),
    }))
    .sort((a, b) => b.movedAt.localeCompare(a.movedAt) || b.id.localeCompare(a.id));

  return {
    custody: { fine: totalFine, gross: totalGross },
    lotCount: rows.lots.length,
    locations,
    balances: locations.map((location) => ({
      id: location.id,
      fine: balances.get(location.id)?.fine ?? 0,
      gross: balances.get(location.id)?.gross ?? 0,
    })),
    lots,
    movements,
  };
}

export function InventoryView({
  t,
  locale,
  initialCustody,
  initialLotCount,
  initialLocations,
  initialBalances,
  initialLots,
  initialMovements,
  printMode,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialCustody: { fine: number; gross: number };
  initialLotCount: number;
  initialLocations: InventoryLocationRow[];
  initialBalances: InventoryBalanceRow[];
  initialLots: InventoryLotRow[];
  initialMovements: InventoryMovementRow[];
  printMode: boolean;
}) {
  const inv = t.gold.inventory;
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const [local, setLocal] = useState<LocalInventory | null>(null);

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    // An empty snapshot must not blank custody the server already rendered;
    // keep the server figures and look again until the local mirror fills.
    const keepServerRows =
      initialLotCount > 0 ||
      initialLots.length > 0 ||
      initialMovements.length > 0 ||
      initialCustody.fine !== 0 ||
      initialCustody.gross !== 0;
    let cancelled = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const [departments, locations, lots, movements, purchases, kycs] = await Promise.all([
          bridge.listRecords({ resource: "Department", limit: 200 }),
          bridge.listRecords({ resource: "Location", limit: 500 }),
          bridge.listRecords({ resource: "GoldLot", limit: 20_000 }),
          bridge.listRecords({ resource: "GoldMovement", limit: 20_000 }),
          bridge.listRecords({ resource: "GoldPurchase", limit: 20_000 }),
          bridge.listRecords({ resource: "SellerKyc", limit: 5_000 }),
        ]);
        if (cancelled) return;
        if (lots.length === 0 && movements.length === 0 && keepServerRows) {
          attempts += 1;
          if (attempts < 100) timer = setTimeout(() => void load(), 3000);
          return;
        }
        setLocal(
          buildLocalInventory({ departments, locations, lots, movements, purchases, kycs }),
        );
      } catch {
        // Keep the server-rendered inventory when no local profile is open.
      }
    };
    void load();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [initialCustody.fine, initialCustody.gross, initialLotCount, initialLots.length, initialMovements.length]);

  const custody = local?.custody ?? initialCustody;
  const lotCount = local?.lotCount ?? initialLotCount;
  const locations = local?.locations ?? initialLocations;
  const balanceMap = new Map((local?.balances ?? initialBalances).map((row) => [row.id, row]));
  const lots = local ? (printMode ? local.lots : local.lots.slice(0, 20)) : initialLots;
  const movements = local
    ? printMode
      ? local.movements
      : local.movements.slice(0, 20)
    : initialMovements;

  return (
    <div className="mx-auto max-w-[1250px] space-y-5">
      <ReportPageHeader
        printTitle={inv.title}
        printLabel={t.common.print}
        eyebrow={t.gold.eyebrow}
        title={inv.title}
        description={inv.body}
        backHref="/gold"
        backLabel={t.gold.back}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          icon={Vault}
          label={inv.totalFine}
          value={`${formatGrams(custody.fine, localeKey)} g`}
          tone="navy"
        />
        <StatCard
          icon={Scale}
          label={inv.totalGross}
          value={`${formatGrams(custody.gross, localeKey)} g`}
          tone="success"
        />
        <StatCard icon={Boxes} label={inv.totalLots} value={lotCount} tone="orange" />
      </div>

      <section className="card">
        <div className="border-b border-line px-5 py-4 sm:px-6">
          <h2 className="section-title">{inv.byLocation}</h2>
        </div>
        {locations.length === 0 ? (
          <p className="px-5 py-8 text-center text-[12.5px] text-muted">{inv.noLots}</p>
        ) : (
          <ul className="divide-y divide-line">
            {locations.map((location) => {
              const balance = balanceMap.get(location.id) ?? { fine: 0, gross: 0 };
              return (
                <li
                  key={location.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 sm:px-6"
                >
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-navy">{location.name}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-muted">{location.code}</p>
                  </div>
                  <div className="flex items-center gap-5 text-right">
                    <div>
                      <p className="text-[11px] uppercase tracking-wide text-muted">{inv.fine}</p>
                      <p className="text-[13px] font-bold tabular-nums text-navy">
                        {formatGrams(balance.fine, localeKey)} g
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-wide text-muted">{inv.gross}</p>
                      <p className="text-[13px] font-semibold tabular-nums text-ink">
                        {formatGrams(balance.gross, localeKey)} g
                      </p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="card overflow-hidden">
        <div className="border-b border-line px-5 py-4 sm:px-6">
          <h2 className="section-title">{inv.lotsTitle}</h2>
          <p className="mt-0.5 text-[11.5px] text-muted">{inv.lotsBody}</p>
        </div>
        {lots.length === 0 ? (
          <EmptyState icon={Boxes} title={inv.noLots} />
        ) : (
          <div className="overflow-x-auto">
            <Table minWidth="min-w-[900px]">
              <thead>
                <tr>
                  <Th>{inv.lotNumber}</Th>
                  <Th>{inv.source}</Th>
                  <Th>{inv.location}</Th>
                  <Th>{inv.receivedOn}</Th>
                  <Th align="right">{inv.purity}</Th>
                  <Th align="right">{inv.fine}</Th>
                  <Th>{inv.status}</Th>
                </tr>
              </thead>
              <tbody>
                {lots.map((lot) => (
                  <Tr key={lot.id}>
                    <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                      {lot.seq ? lotNumber(lot.seq) : "—"}
                    </Td>
                    <Td>
                      <Link
                        href={`/gold/purchases/${lot.purchaseId}`}
                        className="font-semibold text-navy hover:text-orange-700 hover:underline"
                      >
                        {lot.sellerName}
                      </Link>
                      <p className="mt-0.5 font-mono text-[10.5px] text-muted">
                        {lot.purchaseSeq && lot.purchaseDate
                          ? purchaseNumber(lot.purchaseSeq, new Date(lot.purchaseDate))
                          : "—"}
                      </p>
                    </Td>
                    <Td className="text-muted">{lot.locationName}</Td>
                    <Td className="whitespace-nowrap text-muted">
                      {formatDay(lot.receivedAt, localeKey)}
                    </Td>
                    <Td align="right" className="text-muted">
                      {formatPurity(lot.purity, localeKey)}
                    </Td>
                    <Td align="right" className="font-semibold text-navy">
                      {formatGrams(lot.fineWeight, localeKey)} g
                    </Td>
                    <Td>
                      <StatusBadge
                        status={goldStatusKey(lot.status)}
                        label={inv.lotStatuses[lot.status as keyof typeof inv.lotStatuses] ?? lot.status}
                      />
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </div>
        )}
      </section>

      <section className="card overflow-hidden">
        <div className="border-b border-line px-5 py-4 sm:px-6">
          <h2 className="section-title">{inv.movementsTitle}</h2>
          <p className="mt-0.5 text-[11.5px] text-muted">{inv.movementsBody}</p>
        </div>
        {movements.length === 0 ? (
          <p className="px-5 py-8 text-center text-[12.5px] text-muted">{inv.noMovements}</p>
        ) : (
          <ul className="divide-y divide-line">
            {movements.map((movement) => {
              const inbound = movement.type === "RECEIPT" || movement.type === "TRANSFER_IN";
              return (
                <li
                  key={movement.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 sm:px-6"
                >
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-ink">
                      {t.gold.register.types[movement.type as keyof typeof t.gold.register.types] ??
                        movement.type}
                      {movement.lotSeq ? (
                        <span className="ml-2 font-mono text-[10.5px] font-normal text-muted">
                          {lotNumber(movement.lotSeq)}
                        </span>
                      ) : null}
                    </p>
                    <p className="mt-0.5 text-[11.5px] text-muted">
                      {movement.locationName} · {formatDayTime(movement.movedAt, localeKey)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={inbound ? "success" : "danger"}>
                      {inbound ? t.gold.register.directions.IN : t.gold.register.directions.OUT}
                    </Badge>
                    <span
                      className={`text-[12.5px] font-bold tabular-nums ${inbound ? "text-success" : "text-danger"}`}
                    >
                      {inbound ? "+" : "−"}
                      {formatGrams(movement.fineWeight, localeKey)} g
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
