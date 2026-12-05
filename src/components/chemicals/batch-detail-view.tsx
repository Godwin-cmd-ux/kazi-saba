"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRightLeft, CalendarClock, Layers, ShieldCheck, TriangleAlert } from "lucide-react";
import type { Dictionary } from "@/i18n";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import { daysUntil, formatDay } from "@/lib/hr/format";
import { formatQty, quantityWithUnit, type ExpiryState } from "@/lib/chemicals/format";
import { desktopBridge } from "@/lib/desktop/bridge";
import {
  asString,
  computeStockPositions,
  expiryOf,
  toDateString,
  toNumber,
  type LocalRow,
} from "./local-rows";

export type BatchMovement = {
  id: string;
  createdAt: string;
  type: string;
  quantity: number;
  balanceAfter: number;
  createdByName: string | null;
};

export type BatchPendingIssue = {
  id: string;
  issueId: string;
  requestedFor: string;
  issueDate: string;
  quantity: number;
};

export type ChemicalBatchDetail = {
  id: string;
  batchNumber: string;
  supplierName: string | null;
  receivedAt: string;
  unitCostTzs: string | null;
  sdsVersion: string | null;
  expiryDate: string | null;
  expiry: ExpiryState;
  balance: number;
  reserved: number;
  available: number;
  chemical: {
    code: string;
    name: string;
    casNumber: string | null;
    hazardClass: string | null;
    baseUnit: string;
    reorderLevel: string | null;
    gclaRegistration: string | null;
    gclaPermitExpiry: string | null;
    sdsVersion: string | null;
    defaultLocationName: string | null;
  };
  locationName: string;
  movements: BatchMovement[];
  pendingIssues: BatchPendingIssue[];
};

function nullableString(value: unknown): string | null {
  const text = asString(value);
  return text.length > 0 ? text : null;
}

/** Rebuilds one batch's card from the local snapshot: ledger balance, pending
 * reservations, its movements and the issue lines still awaiting approval. */
function buildLocalBatch(
  tables: {
    batch: LocalRow;
    chemicals: LocalRow[];
    locations: LocalRow[];
    movements: LocalRow[];
    issues: LocalRow[];
    issueLines: LocalRow[];
    sales: LocalRow[];
  },
): ChemicalBatchDetail | null {
  const batchId = asString(tables.batch.id);
  if (!batchId) return null;
  const chemical = tables.chemicals.find(
    (row) => asString(row.id) === asString(tables.batch.chemicalId),
  );
  if (!chemical) return null;
  const locationsById = new Map(
    tables.locations.map((row) => [asString(row.id), asString(row.name)]),
  );
  const positions = computeStockPositions({
    movements: tables.movements,
    issueLines: tables.issueLines,
    issues: tables.issues,
    sales: tables.sales,
  });
  const position = positions.get(batchId) ?? { onHand: 0, reserved: 0, available: 0 };
  const expiryDate = toDateString(tables.batch.expiryDate);
  const issuesById = new Map(tables.issues.map((row) => [asString(row.id), row]));

  const movements = tables.movements
    .filter((row) => asString(row.batchId) === batchId)
    .sort((a, b) => (toDateString(b.createdAt) ?? "").localeCompare(toDateString(a.createdAt) ?? ""))
    .map<BatchMovement>((row) => ({
      id: asString(row.id),
      createdAt: toDateString(row.createdAt) ?? "",
      type: asString(row.type),
      quantity: toNumber(row.quantity),
      balanceAfter: toNumber(row.balanceAfter),
      // User rows are deliberately excluded from the snapshot.
      createdByName: null,
    }));

  const pendingIssues = tables.issueLines
    .filter((line) => {
      if (asString(line.batchId) !== batchId) return false;
      const issue = issuesById.get(asString(line.issueId));
      return issue ? asString(issue.status) === "PENDING" : false;
    })
    .sort((a, b) => (toDateString(b.createdAt) ?? "").localeCompare(toDateString(a.createdAt) ?? ""))
    .map<BatchPendingIssue>((line) => {
      const issue = issuesById.get(asString(line.issueId));
      return {
        id: asString(line.id),
        issueId: asString(line.issueId),
        requestedFor: asString(issue?.requestedFor),
        issueDate: toDateString(issue?.issueDate) ?? "",
        quantity: toNumber(line.quantity),
      };
    });

  return {
    id: batchId,
    batchNumber: asString(tables.batch.batchNumber),
    supplierName: nullableString(tables.batch.supplierName),
    receivedAt: toDateString(tables.batch.receivedAt) ?? "",
    unitCostTzs: nullableString(tables.batch.unitCostTzs),
    sdsVersion: nullableString(tables.batch.sdsVersion),
    expiryDate,
    expiry: expiryOf(expiryDate),
    balance: position.onHand,
    reserved: position.reserved,
    available: position.available,
    chemical: {
      code: asString(chemical.code),
      name: asString(chemical.name),
      casNumber: nullableString(chemical.casNumber),
      hazardClass: nullableString(chemical.hazardClass),
      baseUnit: asString(chemical.baseUnit) || "KG",
      reorderLevel: nullableString(chemical.reorderLevel),
      gclaRegistration: nullableString(chemical.gclaRegistration),
      gclaPermitExpiry: toDateString(chemical.gclaPermitExpiry),
      sdsVersion: nullableString(chemical.sdsVersion),
      defaultLocationName: nullableString(
        locationsById.get(asString(chemical.defaultLocationId)) ?? null,
      ),
    },
    locationName: locationsById.get(asString(tables.batch.locationId)) ?? "",
    movements,
    pendingIssues,
  };
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

export function ChemicalBatchView({
  t,
  localeKey,
  batch: serverBatch,
  printing,
  can,
}: {
  t: Dictionary;
  localeKey: string;
  batch: ChemicalBatchDetail;
  printing: boolean;
  can: { issue: boolean; sale: boolean; adjustment: boolean };
}) {
  const [batch, setBatch] = useState(serverBatch);

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    let cancelled = false;
    void (async () => {
      try {
        const [row, chemicals, locations, movements, issues, issueLines, sales] = await Promise.all([
          bridge.getRecord({ resource: "ChemicalBatch", id: serverBatch.id }),
          bridge.listRecords({ resource: "Chemical", limit: 5000 }),
          bridge.listRecords({ resource: "Location", limit: 500 }).catch(() => []),
          bridge.listRecords({
            resource: "ChemicalMovement",
            limit: 20000,
            where: { batchId: serverBatch.id },
          }),
          bridge.listRecords({ resource: "ChemicalIssue", limit: 5000 }),
          bridge.listRecords({
            resource: "ChemicalIssueLine",
            limit: 20000,
            where: { batchId: serverBatch.id },
          }),
          bridge.listRecords({
            resource: "ChemicalSale",
            limit: 20000,
            where: { batchId: serverBatch.id },
          }),
        ]);
        if (cancelled || !row) return;
        const local = buildLocalBatch({ batch: row, chemicals, locations, movements, issues, issueLines, sales });
        if (local) setBatch(local);
      } catch {
        // The server-rendered batch stays visible if the local profile is closed.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [serverBatch.id]);

  const unit = t.chemicals.units[batch.chemical.baseUnit as keyof typeof t.chemicals.units]
    ?? batch.chemical.baseUnit;
  const permitExpiry = batch.chemical.gclaPermitExpiry;
  const permitDays = permitExpiry ? daysUntil(new Date(permitExpiry)) : null;
  const permitStatus =
    permitDays === null
      ? { label: t.chemicals.batches.noPermit, tone: "neutral" as const, icon: TriangleAlert }
      : permitDays < 0
        ? { label: t.chemicals.batches.permitExpired, tone: "danger" as const, icon: TriangleAlert }
        : { label: t.chemicals.batches.permitActive, tone: "success" as const, icon: ShieldCheck };

  return (
    <div className="mx-auto max-w-[1150px] space-y-5">
      <ReportPageHeader
        printTitle={`${t.chemicals.batches.title}: ${batch.batchNumber}`}
        printLabel={t.common.print}
        printPeriod={batch.receivedAt ? formatDay(batch.receivedAt, localeKey) : undefined}
        printFilters={[
          `${batch.chemical.code} · ${batch.chemical.name}`,
          `${t.chemicals.stock.location}: ${batch.locationName}`,
        ]}
        eyebrow={`${batch.chemical.code} · ${batch.batchNumber}`}
        title={batch.chemical.name}
        description={t.chemicals.batches.body}
        backHref="/chemicals/stock"
        backLabel={t.chemicals.batches.backToList}
      />

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <div className="grid gap-4 sm:grid-cols-3">
            <section className="card card-pad">
              <p className="text-[11.5px] font-medium text-muted">{t.chemicals.batches.balance}</p>
              <p className="mt-1.5 text-[26px] font-bold leading-none tracking-tight text-navy">
                {formatQty(batch.balance, localeKey)}
                <span className="ml-1 text-[13px] font-semibold text-muted">{unit}</span>
              </p>
              <p className="mt-2 text-[11.5px] text-muted">{t.chemicals.batches.availableNow}</p>
            </section>
            <section className="card card-pad">
              <p className="text-[11.5px] font-medium text-muted">{t.chemicals.issues.available}</p>
              <p className="mt-1.5 text-[26px] font-bold leading-none tracking-tight text-success">
                {formatQty(batch.available, localeKey)}
                <span className="ml-1 text-[13px] font-semibold text-muted">{unit}</span>
              </p>
              <p className="mt-2 text-[11.5px] text-muted">
                {t.chemicals.batches.reserved}: {formatQty(batch.reserved, localeKey)} {unit}
              </p>
            </section>
            <section className="card card-pad">
              <p className="text-[11.5px] font-medium text-muted">{t.chemicals.stock.expiry}</p>
              <p className="mt-1.5 text-[15px] font-bold leading-tight text-navy">
                {batch.expiryDate
                  ? formatDay(batch.expiryDate, localeKey)
                  : t.chemicals.batches.noExpiry}
              </p>
              <div className="mt-2">
                {batch.expiry === "EXPIRED" ? (
                  <Badge tone="danger">{t.chemicals.batches.expired}</Badge>
                ) : batch.expiry === "EXPIRING" ? (
                  <Badge tone="orange">{t.chemicals.batches.expiringSoon}</Badge>
                ) : (
                  <Badge tone="success">{t.chemicals.stock.reorderOk}</Badge>
                )}
              </div>
            </section>
          </div>

          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.chemicals.batches.batchInfo}</h2>
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-3 sm:p-6">
              <Detail label={t.chemicals.stock.batch} value={batch.batchNumber} />
              <Detail label={t.chemicals.stock.location} value={batch.locationName} />
              <Detail label={t.chemicals.batches.supplier} value={batch.supplierName} />
              <Detail
                label={t.chemicals.batches.received}
                value={batch.receivedAt ? formatDay(batch.receivedAt, localeKey) : null}
              />
              <Detail
                label={t.chemicals.batches.unitCost}
                value={
                  batch.unitCostTzs !== null
                    ? `${formatQty(batch.unitCostTzs, localeKey, 2)} TZS`
                    : null
                }
              />
              <Detail label={t.chemicals.register.sds} value={batch.sdsVersion ?? batch.chemical.sdsVersion} />
            </dl>
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.chemicals.batches.chemicalInfo}</h2>
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-3 sm:p-6">
              <Detail label={t.chemicals.register.code} value={batch.chemical.code} />
              <Detail label={t.chemicals.register.cas} value={batch.chemical.casNumber} />
              <Detail label={t.chemicals.register.hazard} value={batch.chemical.hazardClass} />
              <Detail label={t.chemicals.register.unit} value={unit} />
              <Detail
                label={t.chemicals.register.reorder}
                value={
                  batch.chemical.reorderLevel !== null
                    ? quantityWithUnit(batch.chemical.reorderLevel, unit, localeKey)
                    : t.chemicals.stock.setReorder
                }
              />
              <Detail label={t.chemicals.register.gcla} value={batch.chemical.gclaRegistration} />
              <Detail
                label={t.chemicals.batches.permitExpiry}
                value={permitExpiry ? formatDay(permitExpiry, localeKey) : null}
              />
              <Detail label={t.chemicals.register.defaultLocation} value={batch.chemical.defaultLocationName} />
            </dl>
            <div className="border-t border-line px-5 py-3.5 sm:px-6">
              <Badge tone={permitStatus.tone}>{permitStatus.label}</Badge>
            </div>
          </section>

          <section className="card overflow-hidden">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.chemicals.batches.movementsTitle}</h2>
            </div>
            {batch.movements.length === 0 ? (
              <EmptyState icon={Layers} title={t.chemicals.batches.movementsEmpty} />
            ) : (
              <Table minWidth="min-w-[720px]">
                <thead>
                  <tr>
                    <Th>{t.chemicals.movements.date}</Th>
                    <Th>{t.chemicals.movements.type}</Th>
                    <Th align="right">{t.chemicals.movements.quantity}</Th>
                    <Th align="right">{t.chemicals.movements.balance}</Th>
                    <Th>{t.chemicals.movements.by}</Th>
                  </tr>
                </thead>
                <tbody>
                  {(printing ? batch.movements : batch.movements.slice(0, 25)).map((movement) => {
                    const inbound =
                      movement.type === "RECEIPT" || movement.type === "ADJUSTMENT_POSITIVE";
                    return (
                      <Tr key={movement.id}>
                        <Td className="whitespace-nowrap text-muted">
                          {movement.createdAt ? formatDay(movement.createdAt, localeKey) : "—"}
                        </Td>
                        <Td>
                          <Badge tone={inbound ? "success" : "neutral"}>
                            {t.chemicals.movements.types[
                              movement.type as keyof typeof t.chemicals.movements.types
                            ] ?? movement.type}
                          </Badge>
                        </Td>
                        <Td
                          align="right"
                          className={inbound ? "font-semibold text-success" : "font-semibold text-danger"}
                        >
                          {inbound ? "+" : "−"}
                          {formatQty(movement.quantity, localeKey)} {unit}
                        </Td>
                        <Td align="right" className="font-semibold text-navy">
                          {formatQty(movement.balanceAfter, localeKey)} {unit}
                        </Td>
                        <Td className="text-muted">{movement.createdByName ?? "—"}</Td>
                      </Tr>
                    );
                  })}
                </tbody>
              </Table>
            )}
          </section>
        </div>

        <aside className="space-y-5">
          <section className="card">
            <div className="border-b border-line px-5 py-4">
              <h2 className="section-title">{t.chemicals.batches.pendingIssues}</h2>
              <p className="mt-0.5 text-[11.5px] text-muted">{t.chemicals.issues.reservedHint}</p>
            </div>
            {batch.pendingIssues.length === 0 ? (
              <p className="px-5 py-6 text-center text-[12px] text-muted">
                {t.chemicals.overview.empty}
              </p>
            ) : (
              <ul className="divide-y divide-line px-5">
                {batch.pendingIssues.map((line) => (
                  <li key={line.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <Link
                        href={`/chemicals/issues/${line.issueId}`}
                        className="truncate text-[12.5px] font-semibold text-navy hover:text-orange-700 hover:underline"
                      >
                        {line.requestedFor}
                      </Link>
                      <p className="mt-0.5 text-[11px] text-muted">
                        {line.issueDate ? formatDay(line.issueDate, localeKey) : "—"}
                      </p>
                    </div>
                    <span className="shrink-0 text-[12px] font-bold tabular-nums text-warning">
                      {formatQty(line.quantity, localeKey)} {unit}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {can.issue || can.sale || can.adjustment ? (
            <section className="card print-hidden">
              <div className="border-b border-line px-5 py-4">
                <h2 className="section-title">{t.common.actions}</h2>
              </div>
              <div className="grid gap-2 p-4">
                {can.issue ? (
                  <Link
                    href="/chemicals/issues/new"
                    className={buttonClasses({ variant: "navy", className: "w-full" })}
                  >
                    <ArrowRightLeft className="h-4 w-4" aria-hidden />
                    {t.chemicals.batches.issue}
                  </Link>
                ) : null}
                {can.sale ? (
                  <Link
                    href={`/chemicals/sales/new?batchId=${batch.id}`}
                    className={buttonClasses({ variant: "secondary", className: "w-full" })}
                  >
                    <CalendarClock className="h-4 w-4" aria-hidden />
                    {t.chemicals.batches.sale}
                  </Link>
                ) : null}
                {can.adjustment ? (
                  <Link
                    href={`/chemicals/adjustments/new?batchId=${batch.id}`}
                    className={buttonClasses({ variant: "secondary", className: "w-full" })}
                  >
                    <Layers className="h-4 w-4" aria-hidden />
                    {t.chemicals.batches.adjustment}
                  </Link>
                ) : null}
              </div>
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
