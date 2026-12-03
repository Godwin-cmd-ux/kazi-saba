import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  TransferDetailView,
  type TransferDetailRow,
} from "@/components/gold/transfer-detail-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canBypassMakerChecker, canDo } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.gold.transfers.title };
}

export default async function TransferDetailPage({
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
  assertPageAccess(user, ["gold.transfers.view"]);

  const transfer = await prisma.goldTransfer.findUnique({
    where: { id },
    include: {
      fromLocation: { select: { name: true, code: true } },
      toLocation: { select: { name: true, code: true } },
      createdBy: { select: { fullName: true } },
      receivedBy: { select: { fullName: true } },
    },
  });
  if (!transfer) notFound();

  const tr = t.gold.transfers;
  const savedMessage =
    query.saved === "created" ? tr.created : query.saved === "received" ? tr.savedReceived : null;

  const viewTransfer: TransferDetailRow = {
    id: transfer.id,
    seq: transfer.seq,
    transferDate: transfer.transferDate.toISOString(),
    fromName: transfer.fromLocation.name,
    fromCode: transfer.fromLocation.code,
    toName: transfer.toLocation.name,
    toCode: transfer.toLocation.code,
    grossWeight: Number(transfer.grossWeight),
    purity: Number(transfer.purity),
    fineWeight: Number(transfer.fineWeight),
    status: transfer.status,
    notes: transfer.notes,
    createdById: transfer.createdById,
    createdByName: transfer.createdBy.fullName,
    receivedByName: transfer.receivedBy?.fullName ?? null,
    receivedAt: transfer.receivedAt?.toISOString() ?? null,
    receiveNote: transfer.receiveNote,
  };

  return (
    <TransferDetailView
      t={t}
      locale={locale}
      initialTransfer={viewTransfer}
      currentUserId={user.id}
      canBypassMakerChecker={canBypassMakerChecker(user)}
      canReceivePermission={canDo(user, "gold.transfers.receive")}
      savedMessage={savedMessage}
    />
  );
}
