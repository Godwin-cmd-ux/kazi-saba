import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { FileText, ShoppingCart } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { FlashToast } from "@/components/ui/flash-toast";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { QuotationForm } from "@/components/procurement/quotation-form";
import { AwardForm } from "@/components/procurement/award-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatDay, formatTzs } from "@/lib/hr/format";
import {
  procurementStatusKey,
  purchaseOrderNumber,
  rfqNumber,
} from "@/lib/procurement/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.procurement.rfqs.title };
}

function Detail({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

export default async function RfqDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const [{ t, locale }, user, { id }, query] = await Promise.all([
    getDictionary(),
    requireUser(),
    params,
    searchParams,
  ]);
  assertPageAccess(user, ["procurement.rfq.view"]);

  const rfq = await prisma.rfq.findUnique({
    where: { id },
    include: {
      requisition: { include: { lines: { orderBy: { sortOrder: "asc" } } } },
      createdBy: { select: { fullName: true } },
      quotations: {
        include: { supplier: { select: { name: true } }, lines: { orderBy: { sortOrder: "asc" } } },
        orderBy: { receivedAt: "asc" },
      },
      purchaseOrder: { select: { id: true, seq: true, orderDate: true, status: true } },
    },
  });
  if (!rfq) notFound();

  const isOpen = rfq.status === "OPEN";
  const canQuote = isOpen && canDo(user, "procurement.quotations.submit");
  const canAward =
    isOpen &&
    canDo(user, "procurement.quotations.evaluate") &&
    canDo(user, "procurement.purchase_orders.create");
  const quotedSupplierIds = rfq.quotations.map((quotation) => quotation.supplierId);
  const suppliers = canQuote
    ? await prisma.supplier.findMany({
        where: { isActive: true, id: { notIn: quotedSupplierIds } },
        orderBy: { name: "asc" },
        select: { id: true, name: true },
      })
    : [];

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const r = t.procurement.rfqs;
  const savedMessage =
    query.saved === "created"
      ? t.procurement.requisitions.savedRfq
      : query.saved === "quotation"
        ? r.quotationSaved
        : null;

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <ReportPrintHeader
        title={r.title}
        period={formatDay(rfq.issuedAt, localeKey)}
        filters={[rfqNumber(rfq.seq, rfq.issuedAt), r.statuses[rfq.status]]}
      />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.procurement.eyebrow}
          title={rfq.requisition.purpose}
          description={`${rfqNumber(rfq.seq, rfq.issuedAt)} · ${formatDay(rfq.issuedAt, localeKey)}`}
          backHref="/procurement/rfqs"
          backLabel={r.backToList}
          actions={<PrintReportButton label={t.common.print} />}
        />
      </div>

      {savedMessage ? <div className="print-hidden"><FlashToast>{savedMessage}</FlashToast></div> : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="section-title">{r.number}</h2>
                <p className="mt-0.5 font-mono text-[11.5px] text-muted">
                  {rfqNumber(rfq.seq, rfq.issuedAt)}
                </p>
              </div>
              <StatusBadge status={procurementStatusKey(rfq.status)} label={r.statuses[rfq.status]} />
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail
                label={r.requisition}
                value={
                  <Link
                    href={`/procurement/requisitions/${rfq.requisitionId}`}
                    className="text-navy hover:text-orange-700 hover:underline"
                  >
                    {rfq.requisition.purpose}
                  </Link>
                }
              />
              <Detail label={r.createdBy} value={rfq.createdBy.fullName} />
              <Detail label={r.issuedAt} value={formatDay(rfq.issuedAt, localeKey)} />
              <Detail label={r.deadline} value={rfq.deadline ? formatDay(rfq.deadline, localeKey) : null} />
              <Detail label={r.notes} value={rfq.notes} />
            </dl>
          </section>

          <section className="card overflow-hidden">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{r.linesTitle}</h2>
            </div>
            <Table minWidth="min-w-[700px]">
              <thead>
                <tr>
                  <Th>{t.procurement.requisitions.lineDescription}</Th>
                  <Th align="right">{t.procurement.requisitions.lineQuantity}</Th>
                  <Th>{t.procurement.requisitions.lineUnit}</Th>
                  <Th align="right">{t.procurement.requisitions.lineUnitPrice}</Th>
                </tr>
              </thead>
              <tbody>
                {rfq.requisition.lines.map((line) => (
                  <Tr key={line.id}>
                    <Td className="font-semibold text-navy">{line.description}</Td>
                    <Td align="right" className="text-muted">
                      {Number(line.quantity.toString())}
                    </Td>
                    <Td className="text-muted">{line.unit ?? "—"}</Td>
                    <Td align="right" className="whitespace-nowrap text-muted">
                      {formatTzs(line.estimatedUnitPrice)}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{r.quotationsTitle}</h2>
            </div>
            {rfq.quotations.length === 0 ? (
              <p className="px-5 py-6 text-[12.5px] text-muted">{r.noQuotations}</p>
            ) : (
              <ul className="divide-y divide-line">
                {rfq.quotations.map((quotation) => (
                  <li key={quotation.id} className="space-y-3 px-5 py-4 sm:px-6">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-[13.5px] font-semibold text-navy">{quotation.supplier.name}</p>
                        <p className="mt-0.5 text-[11px] text-muted">
                          {r.receivedAt}: {formatDay(quotation.receivedAt, localeKey)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[13px] font-semibold text-navy">{formatTzs(quotation.total)}</span>
                        <StatusBadge
                          status={procurementStatusKey(quotation.status)}
                          label={r.quotationStatuses[quotation.status]}
                        />
                      </div>
                    </div>
                    <div className="overflow-hidden rounded-lg border border-line">
                      <Table minWidth="min-w-[560px]">
                        <thead>
                          <tr>
                            <Th>{t.procurement.requisitions.lineDescription}</Th>
                            <Th align="right">{t.procurement.requisitions.lineQuantity}</Th>
                            <Th align="right">{t.procurement.requisitions.lineUnitPrice}</Th>
                            <Th align="right">{t.procurement.requisitions.lineTotal}</Th>
                          </tr>
                        </thead>
                        <tbody>
                          {quotation.lines.map((line) => (
                            <Tr key={line.id}>
                              <Td className="text-navy">{line.description}</Td>
                              <Td align="right" className="text-muted">
                                {Number(line.quantity.toString())}
                              </Td>
                              <Td align="right" className="whitespace-nowrap text-muted">
                                {formatTzs(line.unitPrice)}
                              </Td>
                              <Td align="right" className="whitespace-nowrap font-semibold text-navy">
                                {formatTzs(line.lineTotal)}
                              </Td>
                            </Tr>
                          ))}
                        </tbody>
                      </Table>
                    </div>
                    {quotation.notes ? <p className="text-[12px] text-muted">{quotation.notes}</p> : null}
                    {canAward && quotation.status === "RECEIVED" ? (
                      <div className="print-hidden rounded-lg border border-line bg-canvas/40 p-3">
                        <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.1em] text-muted">
                          {r.awardTitle}
                        </p>
                        <AwardForm t={t} rfqId={rfq.id} quotationId={quotation.id} />
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="space-y-5">
          {rfq.purchaseOrder ? (
            <section className="card">
              <div className="border-b border-line px-5 py-4">
                <div className="flex items-center gap-2">
                  <ShoppingCart className="h-4 w-4 text-success" aria-hidden />
                  <h2 className="section-title">{t.procurement.purchaseOrders.title}</h2>
                </div>
                <p className="mt-1 text-[12px] leading-5 text-muted">{r.awardBody}</p>
              </div>
              <div className="p-5">
                <Link
                  href={`/procurement/purchase-orders/${rfq.purchaseOrder.id}`}
                  className="block rounded-lg border border-line bg-canvas/60 px-3 py-2 text-[12.5px] font-semibold text-navy hover:border-orange-200"
                >
                  {purchaseOrderNumber(rfq.purchaseOrder.seq, rfq.purchaseOrder.orderDate)}
                </Link>
              </div>
            </section>
          ) : null}

          {canQuote ? (
            <section className="card print-hidden">
              <div className="border-b border-line px-5 py-4">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-orange-600" aria-hidden />
                  <h2 className="section-title">{r.recordTitle}</h2>
                </div>
                <p className="mt-1 text-[12px] leading-5 text-muted">{r.recordBody}</p>
              </div>
              <div className="p-5">
                {suppliers.length === 0 ? (
                  <p className="text-[12.5px] text-muted">
                    {rfq.quotations.length > 0 ? r.allQuoted : t.procurement.suppliers.noResults}
                  </p>
                ) : (
                  <QuotationForm
                    t={t}
                    rfqId={rfq.id}
                    requisitionLines={rfq.requisition.lines.map((line) => ({
                      description: line.description,
                      quantity: Number(line.quantity.toString()),
                    }))}
                    suppliers={suppliers.map((supplier) => ({ id: supplier.id, label: supplier.name }))}
                  />
                )}
              </div>
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
