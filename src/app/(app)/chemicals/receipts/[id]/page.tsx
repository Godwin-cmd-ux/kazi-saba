import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ReceiptDetailView } from "@/components/chemicals/receipt-detail-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canBypassMakerChecker, canDo } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.chemicals.receipts.title };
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

  const savedMessage =
    query.saved === "created"
      ? t.chemicals.receipts.created
      : query.saved === "posted"
        ? t.chemicals.receipts.posted
        : null;
  const isPending = receipt.status === "PENDING";
  const isCreator = receipt.createdById === user.id;
  const canPost =
    isPending && (!isCreator || canBypassMakerChecker(user)) && canDo(user, "chemical.receipts.post");

  return (
    <ReceiptDetailView
      t={t}
      locale={locale}
      savedMessage={savedMessage}
      canPost={canPost}
      isCreator={isCreator}
      initialReceipt={{
        id: receipt.id,
        seq: receipt.seq,
        receivedDate: receipt.receivedDate.toISOString(),
        supplierName: receipt.supplierName,
        deliveryNoteRef: receipt.deliveryNoteRef,
        status: receipt.status,
        notes: receipt.notes,
        createdByName: receipt.createdBy.fullName,
        postedByName: receipt.postedBy?.fullName ?? null,
        postedAt: receipt.postedAt?.toISOString() ?? null,
        lines: receipt.lines.map((line) => ({
          id: line.id,
          chemicalCode: line.chemical.code,
          chemicalName: line.chemical.name,
          baseUnit: line.chemical.baseUnit,
          batchId: line.batch?.id ?? null,
          batchNumber: line.batch?.batchNumber ?? line.batchNumber,
          locationName: line.location.name,
          quantity: String(line.quantity),
          expiryDate: line.expiryDate?.toISOString() ?? null,
          sdsVersion: line.sdsVersion,
          unitCostTzs: line.unitCostTzs === null ? null : String(line.unitCostTzs),
        })),
      }}
    />
  );
}
