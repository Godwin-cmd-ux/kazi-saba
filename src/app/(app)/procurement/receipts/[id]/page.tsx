import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ClipboardCheck, Truck } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { FormAlert } from "@/components/ui/alert";
import { FlashToast } from "@/components/ui/flash-toast";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { ReceiptPostForm } from "@/components/procurement/receipt-post-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canBypassMakerChecker, canDo } from "@/lib/hr/access";
import { formatDay, formatDayTime } from "@/lib/hr/format";
import {
  goodsReceiptNumber,
  procurementStatusKey,
  purchaseOrderNumber,
} from "@/lib/procurement/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.procurement.receipts.title };
}

function Detail({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

export default async function GoodsReceiptDetailPage({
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
  assertPageAccess(user, ["procurement.receipts.view"]);

  const receipt = await prisma.goodsReceipt.findUnique({
    where: { id },
    include: {
      po: { select: { id: true, seq: true, orderDate: true, supplier: { select: { name: true } } } },
      createdBy: { select: { fullName: true } },
      inspectedBy: { select: { fullName: true } },
      lines: {
        include: { poLine: { select: { description: true, quantity: true } } },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!receipt) notFound();

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const r = t.procurement.receipts;
  const savedMessage =
    query.saved === "created" ? r.created : query.saved === "posted" ? r.posted : null;
  const isPending = receipt.status === "PENDING";
  const isCreator = receipt.createdById === user.id;
  const canPost = isPending && (!isCreator || canBypassMakerChecker(user)) && canDo(user, "procurement.receipts.post");

  return (
    <div className="mx-auto max-w-[1050px] space-y-5">
      <ReportPrintHeader
        title={r.title}
        period={formatDay(receipt.receivedAt, localeKey)}
        filters={[goodsReceiptNumber(receipt.seq, receipt.receivedAt), receipt.po.supplier.name, r.statuses[receipt.status]]}
      />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.procurement.eyebrow}
          title={receipt.po.supplier.name}
          description={`${goodsReceiptNumber(receipt.seq, receipt.receivedAt)} · ${formatDay(receipt.receivedAt, localeKey)}`}
          backHref="/procurement/receipts"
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
                  {goodsReceiptNumber(receipt.seq, receipt.receivedAt)}
                </p>
              </div>
              <StatusBadge status={procurementStatusKey(receipt.status)} label={r.statuses[receipt.status]} />
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail
                label={r.po}
                value={
                  <Link
                    href={`/procurement/purchase-orders/${receipt.po.id}`}
                    className="font-mono text-[12px] text-navy hover:text-orange-700 hover:underline"
                  >
                    {purchaseOrderNumber(receipt.po.seq, receipt.po.orderDate)}
                  </Link>
                }
              />
              <Detail label={r.createdBy} value={receipt.createdBy.fullName} />
              <Detail label={r.deliveryNote} value={receipt.deliveryNoteRef} />
              <Detail label={r.notes} value={receipt.notes} />
              <Detail label={r.inspectedBy} value={receipt.inspectedBy?.fullName} />
              <Detail
                label={r.inspectedOn}
                value={receipt.inspectedAt ? formatDayTime(receipt.inspectedAt, localeKey) : null}
              />
              <Detail label={r.inspectionNote} value={receipt.inspectionNote} />
            </dl>
          </section>

          <section className="card overflow-hidden">
            <div className="flex items-center gap-2 border-b border-line px-5 py-4 sm:px-6">
              <Truck className="h-4 w-4 text-navy" aria-hidden />
              <h2 className="section-title">{r.lines}</h2>
            </div>
            <Table minWidth="min-w-[640px]">
              <thead>
                <tr>
                  <Th>{r.lineItem}</Th>
                  <Th align="right">{r.ordered}</Th>
                  <Th align="right">{r.receivedNow}</Th>
                </tr>
              </thead>
              <tbody>
                {receipt.lines.map((line) => (
                  <Tr key={line.id}>
                    <Td className="font-semibold text-navy">{line.poLine.description}</Td>
                    <Td align="right" className="text-muted">
                      {Number(line.poLine.quantity.toString())}
                    </Td>
                    <Td align="right" className="font-semibold text-navy">
                      {Number(line.quantity.toString())}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </section>
        </div>

        <aside className="space-y-5">
          <section className={isPending ? "card print-hidden" : "card"}>
            <div className="border-b border-line px-5 py-4">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="h-4 w-4 text-orange-600" aria-hidden />
                <h2 className="section-title">{r.postTitle}</h2>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-muted">{r.postBody}</p>
            </div>
            <div className="space-y-3 p-5">
              {isPending ? (
                isCreator ? (
                  <FormAlert tone="error">{r.selfPost}</FormAlert>
                ) : canPost ? (
                  <ReceiptPostForm t={t} receiptId={receipt.id} />
                ) : (
                  <p className="text-[12.5px] text-muted">{t.procurement.validation.notAllowed}</p>
                )
              ) : (
                <dl className="grid gap-4">
                  <Detail
                    label={r.status}
                    value={
                      <StatusBadge
                        status={procurementStatusKey(receipt.status)}
                        label={r.statuses[receipt.status]}
                      />
                    }
                  />
                  <Detail label={r.inspectedBy} value={receipt.inspectedBy?.fullName} />
                  <Detail
                    label={r.inspectedOn}
                    value={receipt.inspectedAt ? formatDayTime(receipt.inspectedAt, localeKey) : null}
                  />
                </dl>
              )}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
