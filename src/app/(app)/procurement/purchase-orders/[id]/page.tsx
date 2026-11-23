import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ClipboardCheck, Receipt, ShoppingCart, Truck } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { FormAlert } from "@/components/ui/alert";
import { FlashToast } from "@/components/ui/flash-toast";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { PurchaseOrderDecision } from "@/components/procurement/purchase-order-decision";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatDay, formatDayTime, formatTzs } from "@/lib/hr/format";
import {
  goodsReceiptNumber,
  procurementStatusKey,
  purchaseOrderNumber,
  supplierInvoiceNumber,
} from "@/lib/procurement/format";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.procurement.purchaseOrders.title };
}

function Detail({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

export default async function PurchaseOrderDetailPage({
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
  assertPageAccess(user, ["procurement.purchase_orders.view"]);

  const po = await prisma.purchaseOrder.findUnique({
    where: { id },
    include: {
      supplier: { select: { name: true } },
      requisition: { select: { id: true, purpose: true } },
      createdBy: { select: { fullName: true } },
      approvedBy: { select: { fullName: true } },
      lines: { orderBy: { sortOrder: "asc" } },
      receipts: { orderBy: { receivedAt: "desc" } },
      invoices: { orderBy: { invoiceDate: "desc" } },
    },
  });
  if (!po) notFound();

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const p = t.procurement.purchaseOrders;
  const savedMessage =
    query.saved === "created"
      ? p.savedCreated
      : query.saved === "approved"
        ? p.savedApproved
        : query.saved === "rejected"
          ? p.savedRejected
          : null;
  const isPending = po.status === "SUBMITTED";
  const isCreator = po.createdById === user.id;
  const canDecide = isPending && !isCreator && canDo(user, "procurement.purchase_orders.approve");
  const approved = po.status === "APPROVED";

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <PageHeader
        eyebrow={t.procurement.eyebrow}
        title={po.supplier.name}
        description={`${purchaseOrderNumber(po.seq, po.orderDate)} · ${formatDay(po.orderDate, localeKey)}`}
        backHref="/procurement/purchase-orders"
        backLabel={p.backToList}
      />

      {savedMessage ? <FlashToast>{savedMessage}</FlashToast> : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="section-title">{p.number}</h2>
                <p className="mt-0.5 font-mono text-[11.5px] text-muted">
                  {purchaseOrderNumber(po.seq, po.orderDate)}
                </p>
              </div>
              <StatusBadge status={procurementStatusKey(po.status)} label={p.statuses[po.status]} />
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail
                label={p.requisition}
                value={
                  <Link
                    href={`/procurement/requisitions/${po.requisition.id}`}
                    className="text-navy hover:text-orange-700 hover:underline"
                  >
                    {po.requisition.purpose}
                  </Link>
                }
              />
              <Detail label={p.createdBy} value={po.createdBy.fullName} />
              <Detail label={p.expectedDate} value={po.expectedDate ? formatDay(po.expectedDate, localeKey) : null} />
              <Detail label={p.notes} value={po.notes} />
              <Detail label={p.approvedBy} value={po.approvedBy?.fullName} />
              <Detail label={p.approvedOn} value={po.approvedAt ? formatDayTime(po.approvedAt, localeKey) : null} />
            </dl>
          </section>

          <section className="card overflow-hidden">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{p.linesTitle}</h2>
            </div>
            <Table minWidth="min-w-[760px]">
              <thead>
                <tr>
                  <Th>{t.procurement.requisitions.lineDescription}</Th>
                  <Th align="right">{t.procurement.requisitions.lineQuantity}</Th>
                  <Th align="right">{t.procurement.requisitions.lineUnitPrice}</Th>
                  <Th align="right">{t.procurement.requisitions.lineTotal}</Th>
                </tr>
              </thead>
              <tbody>
                {po.lines.map((line) => (
                  <Tr key={line.id}>
                    <Td className="font-semibold text-navy">{line.description}</Td>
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
            <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-3 sm:px-6">
              <span className="text-[12px] font-medium text-muted">{p.total}</span>
              <span className="text-[14px] font-semibold text-navy">{formatTzs(po.total)}</span>
            </div>
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <div className="flex items-center gap-2">
                <Truck className="h-4 w-4 text-navy" aria-hidden />
                <h2 className="section-title">{p.receipts}</h2>
              </div>
            </div>
            {po.receipts.length === 0 ? (
              <p className="px-5 py-5 text-[12.5px] text-muted">{t.procurement.receipts.noResults}</p>
            ) : (
              <ul className="divide-y divide-line">
                {po.receipts.map((receipt) => (
                  <li key={receipt.id} className="flex items-center justify-between gap-3 px-5 py-3 sm:px-6">
                    <Link
                      href={`/procurement/receipts/${receipt.id}`}
                      className="font-mono text-[11.5px] text-navy hover:text-orange-700 hover:underline"
                    >
                      {goodsReceiptNumber(receipt.seq, receipt.receivedAt)}
                    </Link>
                    <div className="flex items-center gap-3">
                      <span className="text-[11.5px] text-muted">{formatDay(receipt.receivedAt, localeKey)}</span>
                      <StatusBadge
                        status={procurementStatusKey(receipt.status)}
                        label={t.procurement.receipts.statuses[receipt.status]}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <div className="flex items-center gap-2">
                <Receipt className="h-4 w-4 text-navy" aria-hidden />
                <h2 className="section-title">{p.invoices}</h2>
              </div>
            </div>
            {po.invoices.length === 0 ? (
              <p className="px-5 py-5 text-[12.5px] text-muted">{t.procurement.invoices.noResults}</p>
            ) : (
              <ul className="divide-y divide-line">
                {po.invoices.map((invoice) => (
                  <li key={invoice.id} className="flex items-center justify-between gap-3 px-5 py-3 sm:px-6">
                    <div className="min-w-0">
                      <Link
                        href={`/procurement/invoices/${invoice.id}`}
                        className="font-semibold text-navy hover:text-orange-700 hover:underline"
                      >
                        {invoice.invoiceNumber}
                      </Link>
                      <p className="mt-0.5 font-mono text-[10.5px] text-muted">
                        {supplierInvoiceNumber(invoice.seq)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="whitespace-nowrap text-[12px] font-semibold text-navy">
                        {formatTzs(invoice.amount)}
                      </span>
                      <StatusBadge
                        status={procurementStatusKey(invoice.status)}
                        label={t.procurement.invoices.statuses[invoice.status]}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="space-y-5">
          <section className="card">
            <div className="border-b border-line px-5 py-4">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="h-4 w-4 text-orange-600" aria-hidden />
                <h2 className="section-title">{p.approveTitle}</h2>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-muted">{p.approveBody}</p>
            </div>
            <div className="space-y-3 p-5">
              {isPending ? (
                isCreator ? (
                  <FormAlert tone="error">{p.selfApprove}</FormAlert>
                ) : canDecide ? (
                  <PurchaseOrderDecision t={t} poId={po.id} />
                ) : (
                  <p className="text-[12.5px] text-muted">{t.procurement.validation.notAllowed}</p>
                )
              ) : (
                <dl className="grid gap-4">
                  <Detail
                    label={p.status}
                    value={<StatusBadge status={procurementStatusKey(po.status)} label={p.statuses[po.status]} />}
                  />
                  <Detail label={p.approvedBy} value={po.approvedBy?.fullName} />
                  <Detail label={p.approvedOn} value={po.approvedAt ? formatDayTime(po.approvedAt, localeKey) : null} />
                  <Detail label={p.rejectionNote} value={po.rejectionNote} />
                </dl>
              )}
            </div>
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4">
              <div className="flex items-center gap-2">
                <ShoppingCart className="h-4 w-4 text-navy" aria-hidden />
                <h2 className="section-title">{p.receipts}</h2>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-muted">
                {approved ? p.approveBody : p.awaitingApprovalNote}
              </p>
            </div>
            {approved ? (
              <div className="space-y-2 p-5">
                {canDo(user, "procurement.receipts.create") ? (
                  <Link
                    href={`/procurement/receipts/new?po=${po.id}`}
                    className={buttonClasses({ variant: "navy", className: "w-full" })}
                  >
                    {p.createReceipt}
                  </Link>
                ) : null}
                {canDo(user, "procurement.invoices.create") ? (
                  <Link
                    href={`/procurement/invoices/new?po=${po.id}`}
                    className={buttonClasses({ variant: "secondary", className: "w-full" })}
                  >
                    {p.createInvoice}
                  </Link>
                ) : null}
              </div>
            ) : null}
          </section>
        </aside>
      </div>
    </div>
  );
}
