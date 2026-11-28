import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowRightLeft, CalendarClock, Layers, ShieldCheck, TriangleAlert } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { daysUntil, formatDay } from "@/lib/hr/format";
import { batchBalance, batchReservations } from "@/lib/chemicals/ledger";
import { expiryState, formatQty, quantityWithUnit } from "@/lib/chemicals/format";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.chemicals.batches.title };
}

function Detail({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

export default async function ChemicalBatchPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ print?: string }>;
}) {
  const [{ t, locale }, user, { id }, query] = await Promise.all([
    getDictionary(),
    requireUser(),
    params,
    searchParams,
  ]);
  assertPageAccess(user, ["chemical.inventory.view"]);
  const printing = query.print === "1";

  const batch = await prisma.chemicalBatch.findUnique({
    where: { id },
    include: {
      chemical: { include: { defaultLocation: { select: { name: true } } } },
      location: { select: { name: true } },
    },
  });
  if (!batch) notFound();

  const [balance, reservations, movements, pendingIssues] = await Promise.all([
    batchBalance(prisma, batch.id),
    batchReservations(prisma, [batch.id]),
    prisma.chemicalMovement.findMany({
      where: { batchId: batch.id },
      include: { createdBy: { select: { fullName: true } } },
      orderBy: { createdAt: "desc" },
      take: printing ? undefined : 25,
    }),
    prisma.chemicalIssueLine.findMany({
      where: { batchId: batch.id, issue: { status: "PENDING" } },
      include: { issue: { select: { id: true, seq: true, issueDate: true, requestedFor: true } } },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const reserved = reservations.get(batch.id) ?? 0;
  const available = Math.max(0, balance - reserved);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const unit = t.chemicals.units[batch.chemical.baseUnit];
  const expiry = expiryState(batch.expiryDate);

  const permitExpiry = batch.chemical.gclaPermitExpiry;
  const permitDays = permitExpiry ? daysUntil(permitExpiry) : null;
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
        printPeriod={formatDay(batch.receivedAt, localeKey)}
        printFilters={[
          `${batch.chemical.code} · ${batch.chemical.name}`,
          `${t.chemicals.stock.location}: ${batch.location.name}`,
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
                {formatQty(balance, localeKey)}
                <span className="ml-1 text-[13px] font-semibold text-muted">{unit}</span>
              </p>
              <p className="mt-2 text-[11.5px] text-muted">{t.chemicals.batches.availableNow}</p>
            </section>
            <section className="card card-pad">
              <p className="text-[11.5px] font-medium text-muted">{t.chemicals.issues.available}</p>
              <p className="mt-1.5 text-[26px] font-bold leading-none tracking-tight text-success">
                {formatQty(available, localeKey)}
                <span className="ml-1 text-[13px] font-semibold text-muted">{unit}</span>
              </p>
              <p className="mt-2 text-[11.5px] text-muted">
                {t.chemicals.batches.reserved}: {formatQty(reserved, localeKey)} {unit}
              </p>
            </section>
            <section className="card card-pad">
              <p className="text-[11.5px] font-medium text-muted">{t.chemicals.stock.expiry}</p>
              <p className="mt-1.5 text-[15px] font-bold leading-tight text-navy">
                {batch.expiryDate ? formatDay(batch.expiryDate, localeKey) : t.chemicals.batches.noExpiry}
              </p>
              <div className="mt-2">
                {expiry === "EXPIRED" ? (
                  <Badge tone="danger">{t.chemicals.batches.expired}</Badge>
                ) : expiry === "EXPIRING" ? (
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
              <Detail label={t.chemicals.stock.location} value={batch.location.name} />
              <Detail label={t.chemicals.batches.supplier} value={batch.supplierName} />
              <Detail label={t.chemicals.batches.received} value={formatDay(batch.receivedAt, localeKey)} />
              <Detail
                label={t.chemicals.batches.unitCost}
                value={batch.unitCostTzs !== null ? `${formatQty(batch.unitCostTzs, localeKey, 2)} TZS` : null}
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
              <Detail label={t.chemicals.register.defaultLocation} value={batch.chemical.defaultLocation?.name} />
            </dl>
            <div className="border-t border-line px-5 py-3.5 sm:px-6">
              <Badge tone={permitStatus.tone}>{permitStatus.label}</Badge>
            </div>
          </section>

          <section className="card overflow-hidden">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.chemicals.batches.movementsTitle}</h2>
            </div>
            {movements.length === 0 ? (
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
                  {movements.map((movement) => {
                    const inbound =
                      movement.type === "RECEIPT" || movement.type === "ADJUSTMENT_POSITIVE";
                    return (
                      <Tr key={movement.id}>
                        <Td className="whitespace-nowrap text-muted">{formatDay(movement.createdAt, localeKey)}</Td>
                        <Td>
                          <Badge tone={inbound ? "success" : "neutral"}>
                            {t.chemicals.movements.types[movement.type as keyof typeof t.chemicals.movements.types]}
                          </Badge>
                        </Td>
                        <Td align="right" className={inbound ? "font-semibold text-success" : "font-semibold text-danger"}>
                          {inbound ? "+" : "−"}
                          {formatQty(movement.quantity, localeKey)} {unit}
                        </Td>
                        <Td align="right" className="font-semibold text-navy">
                          {formatQty(movement.balanceAfter, localeKey)} {unit}
                        </Td>
                        <Td className="text-muted">{movement.createdBy?.fullName ?? "—"}</Td>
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
            {pendingIssues.length === 0 ? (
              <p className="px-5 py-6 text-center text-[12px] text-muted">{t.chemicals.overview.empty}</p>
            ) : (
              <ul className="divide-y divide-line px-5">
                {pendingIssues.map((line) => (
                  <li key={line.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <Link
                        href={`/chemicals/issues/${line.issue.id}`}
                        className="truncate text-[12.5px] font-semibold text-navy hover:text-orange-700 hover:underline"
                      >
                        {line.issue.requestedFor}
                      </Link>
                      <p className="mt-0.5 text-[11px] text-muted">{formatDay(line.issue.issueDate, localeKey)}</p>
                    </div>
                    <span className="shrink-0 text-[12px] font-bold tabular-nums text-warning">
                      {formatQty(line.quantity, localeKey)} {unit}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card print-hidden">
            <div className="border-b border-line px-5 py-4">
              <h2 className="section-title">{t.common.actions}</h2>
            </div>
            <div className="grid gap-2 p-4">
              {canDo(user, "chemical.issues.create") ? (
                <Link
                  href="/chemicals/issues/new"
                  className={buttonClasses({ variant: "navy", className: "w-full" })}
                >
                  <ArrowRightLeft className="h-4 w-4" aria-hidden />
                  {t.chemicals.batches.issue}
                </Link>
              ) : null}
              {canDo(user, "chemical.sales.create") ? (
                <Link
                  href={`/chemicals/sales/new?batchId=${batch.id}`}
                  className={buttonClasses({ variant: "secondary", className: "w-full" })}
                >
                  <CalendarClock className="h-4 w-4" aria-hidden />
                  {t.chemicals.batches.sale}
                </Link>
              ) : null}
              {canDo(user, "chemical.adjustments.create") ? (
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
        </aside>
      </div>
    </div>
  );
}
