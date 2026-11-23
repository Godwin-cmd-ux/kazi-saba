import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { FormAlert } from "@/components/ui/alert";
import { SaleForm } from "@/components/gold/sale-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { locationBalances } from "@/lib/gold/ledger";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.gold.sales.createTitle };
}

export default async function NewSalePage() {
  const [{ t, locale }, user] = await Promise.all([getDictionary(), requireUser()]);
  assertPageAccess(user, ["gold.sales.create"]);

  const locations = await prisma.location.findMany({
    where: { department: { code: "GOLD" } },
    orderBy: { name: "asc" },
    select: { id: true, name: true, code: true },
  });
  const balances = await locationBalances(
    prisma,
    locations.map((location) => location.id),
  );
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const vaults = locations
    .map((location) => ({
      id: location.id,
      label: `${location.name} (${location.code})`,
      available: (balances.get(location.id) ?? { fine: 0, gross: 0 }).fine,
    }))
    .filter((vault) => vault.available > 0);

  return (
    <div className="mx-auto max-w-[900px] space-y-5">
      <PageHeader
        eyebrow={t.gold.eyebrow}
        title={t.gold.sales.createTitle}
        description={t.gold.sales.createBody}
        backHref="/gold/sales"
        backLabel={t.gold.sales.backToList}
      />
      {vaults.length === 0 ? (
        <FormAlert tone="error">{t.gold.sales.noStock}</FormAlert>
      ) : (
        <SaleForm t={t} vaults={vaults} localeKey={localeKey} />
      )}
    </div>
  );
}
