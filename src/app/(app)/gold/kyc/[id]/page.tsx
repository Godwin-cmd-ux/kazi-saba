import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { KycDetailView, type KycPurchaseRow } from "@/components/gold/kyc-detail-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canBypassMakerChecker, canDo } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.gold.kyc.title };
}

export default async function KycDetailPage({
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
  assertPageAccess(user, ["gold.kyc.view"]);

  const kyc = await prisma.sellerKyc.findUnique({
    where: { id },
    include: {
      createdBy: { select: { fullName: true } },
      reviewedBy: { select: { fullName: true } },
      purchases: {
        orderBy: [{ purchaseDate: "desc" }, { createdAt: "desc" }],
        take: 10,
      },
    },
  });
  if (!kyc) notFound();

  const k = t.gold.kyc;
  const savedMessage =
    query.saved === "created"
      ? k.created
      : query.saved === "verified"
        ? k.savedVerified
        : query.saved === "rejected"
          ? k.savedRejected
          : null;
  const isCreator = kyc.createdById === user.id;
  const canVerify = canDo(user, "gold.kyc.verify") && (!isCreator || canBypassMakerChecker(user));

  const purchases: KycPurchaseRow[] = kyc.purchases.map((purchase) => ({
    id: purchase.id,
    seq: purchase.seq,
    purchaseDate: purchase.purchaseDate.toISOString(),
    fineWeight: Number(purchase.fineWeight),
    netPayable: Number(purchase.netPayable),
    status: purchase.status,
  }));

  return (
    <KycDetailView
      t={t}
      locale={locale}
      initialKyc={{
        id: kyc.id,
        seq: kyc.seq,
        legalName: kyc.legalName,
        sellerType: kyc.sellerType ?? "INDIVIDUAL",
        idType: kyc.idType,
        idNumber: kyc.idNumber,
        phone: kyc.phone,
        email: kyc.email,
        address: kyc.address,
        beneficialOwner: kyc.beneficialOwner,
        licenceRef: kyc.licenceRef,
        sourceNotes: kyc.sourceNotes,
        riskRating: kyc.riskRating ?? "MEDIUM",
        pepStatus: kyc.pepStatus,
        sanctionsChecked: kyc.sanctionsChecked,
        status: kyc.status,
        notes: kyc.notes,
        reviewNote: kyc.reviewNote,
        reviewedAt: kyc.reviewedAt ? kyc.reviewedAt.toISOString() : null,
        reviewedByName: kyc.reviewedBy?.fullName ?? null,
        createdByName: kyc.createdBy.fullName,
        createdAt: kyc.createdAt ? kyc.createdAt.toISOString() : "",
      }}
      initialPurchases={purchases}
      canVerify={canVerify}
      isCreator={isCreator}
      canCreatePurchase={canDo(user, "gold.purchases.create")}
      savedMessage={savedMessage}
    />
  );
}
