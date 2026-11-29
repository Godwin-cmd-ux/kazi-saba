import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ClipboardCheck, ClipboardList } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { FormAlert } from "@/components/ui/alert";
import { FlashToast } from "@/components/ui/flash-toast";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { ReceiptPostForm } from "@/components/chemicals/receipt-post-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canBypassMakerChecker, canDo } from "@/lib/hr/access";
import { formatDay, formatDayTime } from "@/lib/hr/format";
import { chemicalStatusKey, formatQty, receiptNumber } from "@/lib/chemicals/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.chemicals.receipts.title };
}

function Detail({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

export default async function ReceiptDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; print?: string }>;
}) {
  const [{ t, locale }, user, { id }, query] = await Promise.all([
    getDictionary(),
    requireUser(),
    params,
    searchParams,
  ]);
  assertPageAccess(user, ["chemical.receipts.view"]);

  const receipt = await prisma.chemicalReceipt.findUnique({
    where: { id },
    include: {
      createdBy: { select: { fullName: true } },
      postedBy: { select: { fullName: true } },
      lines: {
        include: {
          chemical: { select: { code: true, name: true, baseUnit: true } },
          location: { select: { name: true } },
          batch: { select: { id: true, batchNumber: true } },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!receipt) notFound();

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const savedMessage =
    query.saved === "created"
      ? t.chemicals.receipts.created
      : query.saved === "posted"
        ? t.chemicals.receipts.posted
        : null;
  const isPending = receipt.status === "PENDING";
  const isCreator = receipt.createdById === user.id;
  const canPost = isPending && (!isCreator || canBypassMakerChecker(user)) && canDo(user, "chemical.receipts.post");

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <ReportPageHeader
        printTitle={`${t.chemicals.receipts.number}: ${receiptNumber(receipt.seq, receipt.receivedDate)}`}
        printLabel={t.common.print}
        printPeriod={formatDay(receipt.receivedDate, localeKey)}
        printFilters={[receipt.supplierName, t.chemicals.receipts.statuses[receipt.status]]}
        eyebrow={t.chemicals.eyebrow}
        title={receipt.supplierName}
        description={`${receiptNumber(receipt.seq, receipt.receivedDate)} · ${formatDay(receipt.receivedDate, localeKey)}`}
        backHref="/chemicals/receipts"
        backLabel={t.chemicals.receipts.backToList}
      />

      {savedMessage ? <FlashToast>{savedMessage}</FlashToast> : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="section-title">{t.chemicals.receipts.number}</h2>
                <p className="mt-0.5 font-mono text-[11.5px] text-muted">
                  {receiptNumber(receipt.seq, receipt.receivedDate)}
                </p>
              </div>
              <StatusBadge
                status={chemicalStatusKey(receipt.status)}
                label={t.chemicals.receipts.statuses[receipt.status]}
              />
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail label={t.chemicals.receipts.date} value={formatDay(receipt.receivedDate, localeKey)} />
              <Detail label={t.chemicals.receipts.supplier} value={receipt.supplierName} />
              <Detail label={t.chemicals.receipts.deliveryNote} value={receipt.deliveryNoteRef} />
              <Detail label={t.chemicals.receipts.createdBy} value={receipt.createdBy.fullName} />
              <Detail label={t.chemicals.receipts.notes} value={receipt.notes} />
            </dl>
          </section>

          <section className="card overflow-hidden">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.chemicals.receipts.lines}</h2>
            </div>
            <Table minWidth="min-w-[900px]">
              <thead>
                <tr>
                  <Th>{t.chemicals.receipts.lineChemical}</Th>
                  <Th>{t.chemicals.receipts.lineBatchNumber}</Th>
                  <Th>{t.chemicals.receipts.lineLocation}</Th>
                  <Th align="right">{t.chemicals.receipts.lineQuantity}</Th>
                  <Th>{t.chemicals.receipts.lineExpiry}</Th>
                  <Th>{t.chemicals.receipts.lineSds}</Th>
                  <Th align="right">{t.chemicals.receipts.lineCost}</Th>
                </tr>
              </thead>
              <tbody>
                {receipt.lines.map((line) => (
                  <Tr key={line.id}>
                    <Td>
                      <span className="font-semibold text-navy">{line.chemical.name}</span>
                      <p className="mt-0.5 font-mono text-[10.5px] text-muted">{line.chemical.code}</p>
                    </Td>
                    <Td className="font-mono text-[11.5px] text-muted">
                      {line.batch ? (
                        <Link
                          href={`/chemicals/batches/${line.batch.id}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {line.batchNumber}
                        </Link>
                      ) : (
                        line.batchNumber
                      )}
                    </Td>
                    <Td className="text-muted">{line.location.name}</Td>
                    <Td align="right" className="font-semibold text-navy">
                      {formatQty(line.quantity, localeKey)} {t.chemicals.units[line.chemical.baseUnit]}
                    </Td>
                    <Td className="whitespace-nowrap text-muted">
                      {line.expiryDate ? formatDay(line.expiryDate, localeKey) : "—"}
                    </Td>
                    <Td className="text-muted">{line.sdsVersion ?? "—"}</Td>
                    <Td align="right" className="text-muted">
                      {line.unitCostTzs !== null ? `${formatQty(line.unitCostTzs, localeKey, 2)} TZS` : "—"}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </section>
        </div>

        <aside className="space-y-5">
          <section className={`card ${isPending ? "print-hidden" : ""}`}>
            <div className="border-b border-line px-5 py-4">
              <div className="flex items-center gap-2">
                {isPending ? (
                  <ClipboardList className="h-4 w-4 text-orange-600" aria-hidden />
                ) : (
                  <ClipboardCheck className="h-4 w-4 text-success" aria-hidden />
                )}
                <h2 className="section-title">{t.chemicals.receipts.postTitle}</h2>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-muted">{t.chemicals.receipts.postBody}</p>
            </div>
            <div className="space-y-3 p-5">
              {isPending ? (
                isCreator ? (
                  <FormAlert tone="error">{t.chemicals.receipts.selfPost}</FormAlert>
                ) : canPost ? (
                  <ReceiptPostForm t={t} receiptId={receipt.id} />
                ) : (
                  <p className="text-[12.5px] text-muted">{t.chemicals.validation.notAllowed}</p>
                )
              ) : (
                <dl className="grid gap-4">
                  <Detail label={t.chemicals.receipts.postedBy} value={receipt.postedBy?.fullName} />
                  <Detail
                    label={t.chemicals.receipts.postedOn}
                    value={receipt.postedAt ? formatDayTime(receipt.postedAt, localeKey) : null}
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
