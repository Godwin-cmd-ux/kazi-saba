import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { FormAlert } from "@/components/ui/alert";
import { PurchaseForm } from "@/components/gold/purchase-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { kycNumber } from "@/lib/gold/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.gold.purchases.createTitle };
}

export default async function NewPurchasePage({
  searchParams,
}: {
  searchParams: Promise<{ kyc?: string }>;
}) {
  const [{ t, locale }, user, query] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["gold.purchases.create"]);

  const kycs = await prisma.sellerKyc.findMany({
    where: { status: "VERIFIED" },
    orderBy: [{ legalName: "asc" }],
  });
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const options = kycs.map((kyc) => ({
    id: kyc.id,
    label: `${kyc.legalName} · ${kycNumber(kyc.seq)}`,
  }));
  const defaultKycId = kycs.some((kyc) => kyc.id === query.kyc) ? query.kyc : undefined;

  return (
    <div className="mx-auto max-w-[980px] space-y-5">
      <PageHeader
        eyebrow={t.gold.eyebrow}
        title={t.gold.purchases.createTitle}
        description={t.gold.purchases.createBody}
        backHref="/gold/purchases"
        backLabel={t.gold.purchases.backToList}
      />
      {options.length === 0 ? (
        <FormAlert tone="error">{t.gold.purchases.noKycAvailable}</FormAlert>
      ) : (
        <PurchaseForm t={t} kycs={options} localeKey={localeKey} defaultKycId={defaultKycId} />
      )}
    </div>
  );
}
