import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ClipboardCheck, Receipt, Scale, Truck } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { FormAlert } from "@/components/ui/alert";
import { FlashToast } from "@/components/ui/flash-toast";
import { SupplierInvoiceDecision } from "@/components/procurement/supplier-invoice-decision";
import { SupplierInvoicePayForm } from "@/components/procurement/supplier-invoice-pay-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatDay, formatDayTime, formatTzs } from "@/lib/hr/format";
import { poMatchSnapshot } from "@/lib/procurement/match";
import {
  procurementStatusKey,
  purchaseOrderNumber,
  supplierInvoiceNumber,
} from "@/lib/procurement/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.procurement.invoices.title };
}

function Detail({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

export default async function SupplierInvoiceDetailPage({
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
  assertPageAccess(user, ["procurement.invoices.view"]);

  const invoice = await prisma.supplierInvoice.findUnique({
    where: { id },
    include: {
      po: { select: { id: true, seq: true, orderDate: true } },
      supplier: { select: { name: true } },
      submittedBy: { select: { fullName: true } },
      approvedBy: { select: { fullName: true } },
      paidBy: { select: { fullName: true } },
    },
  });
  if (!invoice) notFound();

  const snapshot = await poMatchSnapshot(prisma, invoice.poId);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const n = t.procurement.invoices;
  const savedMessage =
    query.saved === "created"
      ? n.created
      : query.saved === "approved"
        ? n.savedApproved
        : query.saved === "rejected"
          ? n.savedRejected
          : query.saved === "paid"
            ? n.savedPaid
            : null;
  const isPending = invoice.status === "SUBMITTED";
  const isCreator = invoice.submittedById === user.id;
  const canDecide = isPending && !isCreator && canDo(user, "procurement.invoices.approve");
  const canPay = invoice.status === "APPROVED" && canDo(user, "procurement.invoices.pay");

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <PageHeader
        eyebrow={t.procurement.eyebrow}
        title={invoice.invoiceNumber}
        description={`${supplierInvoiceNumber(invoice.seq)} · ${invoice.supplier.name}`}
        backHref="/procurement/invoices"
        backLabel={n.backToList}
      />

      {savedMessage ? <FlashToast>{savedMessage}</FlashToast> : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="section-title">{n.number}</h2>
                <p className="mt-0.5 font-mono text-[11.5px] text-muted">{supplierInvoiceNumber(invoice.seq)}</p>
              </div>
              <StatusBadge status={procurementStatusKey(invoice.status)} label={n.statuses[invoice.status]} />
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail
                label={n.po}
                value={
                  <Link
                    href={`/procurement/purchase-orders/${invoice.po.id}`}
                    className="font-mono text-[12px] text-navy hover:text-orange-700 hover:underline"
                  >
                    {purchaseOrderNumber(invoice.po.seq, invoice.po.orderDate)}
                  </Link>
                }
              />
              <Detail label={n.supplier} value={invoice.supplier.name} />
              <Detail label={n.invoiceNumber} value={invoice.invoiceNumber} />
              <Detail label={n.invoiceDate} value={formatDay(invoice.invoiceDate, localeKey)} />
              <Detail label={n.amount} value={formatTzs(invoice.amount)} />
              <Detail label={n.submittedBy} value={invoice.submittedBy.fullName} />
              <Detail label={n.notes} value={invoice.notes} />
            </dl>
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <div className="flex items-center gap-2">
                <Scale className="h-4 w-4 text-orange-600" aria-hidden />
                <h2 className="section-title">{n.matchTitle}</h2>
              </div>
              <p className="mt-1 text-[12.5px] leading-5 text-muted">{n.matchBody}</p>
            </div>
            <div className="space-y-3 p-5 sm:p-6">
              <dl className="grid gap-3 sm:grid-cols-2">
                <Detail label={n.poTotal} value={formatTzs(snapshot?.poTotal ?? 0)} />
                <Detail label={n.receivedValue} value={formatTzs(snapshot?.receivedValue ?? 0)} />
                <Detail label={n.invoicedSoFar} value={formatTzs(snapshot?.invoicedSoFar ?? 0)} />
                <Detail label={n.availableToInvoice} value={formatTzs(snapshot?.available ?? 0)} />
              </dl>
              {snapshot?.hasPostedReceipt ? (
                <Badge tone={(snapshot?.available ?? 0) >= -0.005 ? "success" : "danger"} dot>
                  {n.matchOk}
                </Badge>
              ) : (
                <FormAlert tone="error">{n.receiptsNeeded}</FormAlert>
              )}
            </div>
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <div className="flex items-center gap-2">
                <Receipt className="h-4 w-4 text-navy" aria-hidden />
                <h2 className="section-title">{n.payTitle}</h2>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-muted">{n.payBody}</p>
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail label={n.approvedBy} value={invoice.approvedBy?.fullName} />
              <Detail
                label={n.approvedOn}
                value={invoice.approvedAt ? formatDayTime(invoice.approvedAt, localeKey) : null}
              />
              <Detail label={n.paymentMethod} value={invoice.paymentMethod ? n.paymentMethods[invoice.paymentMethod] : null} />
              <Detail label={n.paymentReference} value={invoice.paymentReference} />
              <Detail label={n.paidBy} value={invoice.paidBy?.fullName} />
              <Detail label={n.paidAt} value={invoice.paidAt ? formatDayTime(invoice.paidAt, localeKey) : null} />
              <Detail label={n.rejectionNote} value={invoice.rejectionNote} />
            </dl>
          </section>
        </div>

        <aside className="space-y-5">
          <section className="card">
            <div className="border-b border-line px-5 py-4">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="h-4 w-4 text-orange-600" aria-hidden />
                <h2 className="section-title">{n.approveTitle}</h2>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-muted">{n.approveBody}</p>
            </div>
            <div className="space-y-3 p-5">
              {isPending ? (
                isCreator ? (
                  <FormAlert tone="error">{n.selfApprove}</FormAlert>
                ) : canDecide ? (
                  <SupplierInvoiceDecision t={t} invoiceId={invoice.id} />
                ) : (
                  <p className="text-[12.5px] text-muted">{t.procurement.validation.notAllowed}</p>
                )
              ) : (
                <dl className="grid gap-4">
                  <Detail
                    label={n.status}
                    value={<StatusBadge status={procurementStatusKey(invoice.status)} label={n.statuses[invoice.status]} />}
                  />
                  <Detail label={n.approvedBy} value={invoice.approvedBy?.fullName} />
                  <Detail
                    label={n.approvedOn}
                    value={invoice.approvedAt ? formatDayTime(invoice.approvedAt, localeKey) : null}
                  />
                  <Detail label={n.rejectionNote} value={invoice.rejectionNote} />
                </dl>
              )}
            </div>
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4">
              <div className="flex items-center gap-2">
                <Truck className="h-4 w-4 text-navy" aria-hidden />
                <h2 className="section-title">{n.payTitle}</h2>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-muted">{n.payBody}</p>
            </div>
            <div className="space-y-3 p-5">
              {invoice.status === "PAID" ? (
                <Badge tone="success" dot>
                  {n.statuses.PAID}
                </Badge>
              ) : invoice.status === "APPROVED" ? (
                canPay ? (
                  <SupplierInvoicePayForm t={t} invoiceId={invoice.id} />
                ) : (
                  <p className="text-[12.5px] text-muted">{t.procurement.validation.notAllowed}</p>
                )
              ) : (
                <p className="text-[12.5px] text-muted">{n.approveBody}</p>
              )}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
