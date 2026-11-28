import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FileText, FlaskConical, ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { StatusBadge } from "@/components/ui/badge";
import { FlashToast } from "@/components/ui/flash-toast";
import { SalePaymentForm } from "@/components/finance/sale-forms";
import { ClearanceStatusCard } from "@/components/finance/clearance-status";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatDay, formatTzs } from "@/lib/hr/format";
import { financeStatusKey, invoiceNumber, toAmount } from "@/lib/finance/format";
import { sourceClearance } from "@/lib/finance/clearance";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.finance.sales.detailTitle };
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-line break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

const quantity = (value: { toString(): string }) =>
  new Intl.NumberFormat("en-TZ", { maximumFractionDigits: 3 }).format(Number(value.toString()));

export default async function SaleDetailPage({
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
  assertPageAccess(user, ["finance.sales.view"]);

  const sale = await prisma.financeSale.findUnique({
    where: { id },
    include: {
      lines: { orderBy: { sortOrder: "asc" } },
      payments: { orderBy: { paidAt: "desc" }, include: { receivedBy: { select: { fullName: true } } } },
      createdBy: { select: { fullName: true } },
      approvedBy: { select: { fullName: true } },
    },
  });
  if (!sale) notFound();
  const [clearance, ...paymentClearances] = await Promise.all([
    sourceClearance(
      prisma,
      sale.sourceType ?? "finance_sale",
      sale.sourceType ? sale.sourceId ?? sale.id : sale.id,
    ),
    ...sale.payments.map((payment) => sourceClearance(prisma, "sale_payment", payment.id)),
  ]);
  const clearanceByPayment = new Map(
    sale.payments.map((payment, index) => [payment.id, paymentClearances[index]]),
  );

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const savedMessages: Record<string, string | undefined> = {
    sale: t.finance.saved.sale,
    payment: t.finance.saved.payment,
    posted: t.finance.saved.salePosted,
    rejected: t.finance.saved.rejected,
  };
  const savedMessage = query.saved ? savedMessages[query.saved] : undefined;

  const outstanding = Math.max(0, toAmount(sale.total) - toAmount(sale.paidAmount));
  const canPay = canDo(user, "finance.sales.create");
  const canOpenClearance = canDo(user, "finance.clearance.view");

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPrintHeader
        title={`${t.finance.sales.detailTitle} ${invoiceNumber(sale.seq, sale.saleDate)}`}
        filters={[sale.customerName, t.finance.statuses[sale.status]]}
      />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.finance.eyebrow}
          title={`${t.finance.sales.detailTitle} ${invoiceNumber(sale.seq, sale.saleDate)}`}
          description={sale.customerName}
          backHref="/finance/sales"
          backLabel={t.finance.sales.title}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={financeStatusKey(sale.status)} label={t.finance.statuses[sale.status]} />
              <PrintReportButton label={t.common.print} />
            </div>
          }
        />
      </div>

      {savedMessage ? <FlashToast>{savedMessage}</FlashToast> : null}

      {sale.sourceType === "chemical_sale" ? (
        <div className="flex items-start gap-3 rounded-xl border border-[#cfe2f5] bg-[#eaf2fb] px-4 py-3">
          <FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-[#1d5f9e]" aria-hidden />
          <div>
            <p className="text-[12.5px] font-semibold text-[#1d5f9e]">{t.finance.sales.linkedChemical}</p>
            <p className="mt-0.5 text-[12px] leading-5 text-[#1d5f9e]/80">{t.finance.sales.sourceNote}</p>
          </div>
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.finance.common.details}</h2>
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail label={t.finance.sales.number} value={<span className="font-mono text-[12px]">{invoiceNumber(sale.seq, sale.saleDate)}</span>} />
              <Detail label={t.finance.sales.saleDate} value={formatDay(sale.saleDate, localeKey)} />
              <Detail label={t.finance.common.customer} value={sale.customerName} />
              <Detail label={t.finance.sales.customerPhone} value={sale.customerPhone} />
              <Detail label={t.finance.sales.taxTreatment} value={t.finance.taxTreatments[sale.taxTreatment]} />
              <Detail label={t.finance.sales.requestedBy} value={sale.createdBy.fullName} />
              {sale.approvedBy && sale.approvedAt ? (
                <Detail
                  label={t.finance.common.approvedBy}
                  value={`${sale.approvedBy.fullName} · ${formatDay(sale.approvedAt, localeKey)}`}
                />
              ) : null}
              {sale.notes ? <Detail label={t.finance.common.notes} value={sale.notes} /> : null}
            </dl>
            {sale.status === "REJECTED" && sale.rejectionNote ? (
              <div className="border-t border-line px-5 py-3.5 sm:px-6">
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted">{t.finance.sales.rejectNote}</p>
                <p className="mt-0.5 text-[12.5px] text-danger">{sale.rejectionNote}</p>
              </div>
            ) : null}
          </section>

          <section className="card overflow-hidden">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.finance.sales.linesTitle}</h2>
            </div>
            <Table minWidth="min-w-[640px]">
              <thead>
                <tr>
                  <Th>{t.finance.sales.lineDescription}</Th>
                  <Th align="right">{t.finance.sales.quantity}</Th>
                  <Th align="right">{t.finance.sales.unitPrice}</Th>
                  <Th align="right">{t.finance.sales.discount}</Th>
                  <Th align="right">{t.finance.common.total}</Th>
                </tr>
              </thead>
              <tbody>
                {sale.lines.map((line) => (
                  <Tr key={line.id}>
                    <Td className="font-medium">{line.description}</Td>
                    <Td align="right" className="text-muted">{quantity(line.quantity)}</Td>
                    <Td align="right" className="text-muted">{formatTzs(line.unitPrice)}</Td>
                    <Td align="right" className="text-muted">{formatTzs(line.discount)}</Td>
                    <Td align="right" className="font-semibold text-navy">{formatTzs(line.lineTotal)}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
            <dl className="space-y-1.5 border-t border-line px-5 py-4 text-[13px] sm:px-6">
              <div className="flex items-center justify-between text-muted">
                <dt>{t.finance.sales.subtotal}</dt>
                <dd className="font-semibold tabular-nums text-ink">{formatTzs(sale.subtotal)}</dd>
              </div>
              <div className="flex items-center justify-between text-muted">
                <dt>{t.finance.sales.discount}</dt>
                <dd className="font-semibold tabular-nums text-ink">{formatTzs(sale.discountTotal)}</dd>
              </div>
              <div className="flex items-center justify-between text-muted">
                <dt>{t.finance.sales.taxAmount}</dt>
                <dd className="font-semibold tabular-nums text-ink">{formatTzs(sale.taxAmount)}</dd>
              </div>
              <div className="flex items-center justify-between border-t border-line pt-2 text-navy">
                <dt className="font-semibold">{t.finance.sales.total}</dt>
                <dd className="text-[15px] font-bold tabular-nums">{formatTzs(sale.total)}</dd>
              </div>
              <div className="flex items-center justify-between text-muted">
                <dt>{t.finance.sales.paidAmount}</dt>
                <dd className="font-semibold tabular-nums text-ink">{formatTzs(sale.paidAmount)}</dd>
              </div>
              <div className={`flex items-center justify-between ${outstanding > 0.005 ? "text-danger" : "text-muted"}`}>
                <dt className="font-semibold">{t.finance.sales.outstanding}</dt>
                <dd className="font-bold tabular-nums">{formatTzs(outstanding)}</dd>
              </div>
            </dl>
          </section>

          <section className="card overflow-hidden">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.finance.sales.paymentsTitle}</h2>
            </div>
            {sale.payments.length === 0 ? (
              <p className="px-5 py-8 text-center text-[12.5px] text-muted">{t.finance.sales.noPayments}</p>
            ) : (
              <Table minWidth="min-w-[640px]">
                <thead>
                  <tr>
                    <Th>{t.finance.common.date}</Th>
                    <Th>{t.finance.common.method}</Th>
                    <Th>{t.finance.common.reference}</Th>
                    <Th>{t.finance.common.recorded}</Th>
                    <Th>{t.finance.common.status}</Th>
                    <Th align="right">{t.finance.common.amount}</Th>
                  </tr>
                </thead>
                <tbody>
                  {sale.payments.map((payment) => {
                    const paymentClearance = clearanceByPayment.get(payment.id);
                    return (
                      <Tr key={payment.id}>
                        <Td className="whitespace-nowrap text-muted">{formatDay(payment.paidAt, localeKey)}</Td>
                        <Td>{t.finance.methods[payment.method]}</Td>
                        <Td className="font-mono text-[11px] text-muted">{payment.reference || "—"}</Td>
                        <Td className="text-muted">{payment.receivedBy.fullName}</Td>
                        <Td>
                          <StatusBadge status={financeStatusKey(payment.status)} label={t.finance.statuses[payment.status]} />
                          {paymentClearance?.decisionNote ? <p className="mt-1 max-w-[220px] text-[11px] text-muted">{paymentClearance.decisionNote}</p> : null}
                          {paymentClearance && canOpenClearance ? (
                            <Link href={`/finance/clearance/${paymentClearance.id}`} className="mt-1 inline-block font-mono text-[10.5px] font-semibold text-navy hover:underline">
                              FC-{String(paymentClearance.seq).padStart(5, "0")}
                            </Link>
                          ) : null}
                        </Td>
                        <Td align="right" className="font-semibold text-navy">{formatTzs(payment.amount)}</Td>
                      </Tr>
                    );
                  })}
                </tbody>
              </Table>
            )}
          </section>
        </div>

        <aside className="space-y-5">
          <section className="card print-hidden">
            <div className="flex items-center gap-2 border-b border-line px-5 py-4">
              <ShieldCheck className="h-4 w-4 text-navy" aria-hidden />
              <h2 className="section-title">{t.finance.common.actions}</h2>
            </div>
            <div className="p-5">
              {sale.status === "SUBMITTED" ? (
                <p className="text-[12.5px] text-muted">{t.finance.clearance.pending}</p>
              ) : sale.status === "POSTED" && clearance?.status === "CLEARED" ? (
                <div className="space-y-4">
                  <p className="text-[12.5px] text-muted">{t.finance.sales.postedNote}</p>
                  {outstanding > 0.005 ? (
                    canPay ? (
                      <div className="border-t border-line pt-4">
                        <SalePaymentForm t={t} saleId={sale.id} outstanding={outstanding} />
                      </div>
                    ) : (
                      <p className="text-[12.5px] text-muted">{t.finance.validation.notAllowed}</p>
                    )
                  ) : (
                    <p className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-success">
                      <FileText className="h-4 w-4" aria-hidden />
                      {t.finance.statuses.PAID}
                    </p>
                  )}
                </div>
              ) : sale.status === "POSTED" ? (
                <p className="text-[12.5px] text-muted">{t.finance.clearance.pending}</p>
              ) : (
                <p className="text-[12.5px] text-muted">{t.finance.sales.paymentBlocked}</p>
              )}
            </div>
          </section>

          <ClearanceStatusCard
            t={t}
            locale={locale}
            canOpen={canOpenClearance}
            clearance={clearance}
          />

          <Link
            href="/finance/sales"
            className="card flex items-center justify-between px-5 py-3.5 text-[12.5px] font-semibold text-navy transition-colors hover:border-navy-200 print-hidden"
          >
            {t.finance.sales.allInvoices}
          </Link>
        </aside>
      </div>
    </div>
  );
}
