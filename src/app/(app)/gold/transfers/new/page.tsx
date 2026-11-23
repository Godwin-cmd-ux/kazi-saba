import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { FormAlert } from "@/components/ui/alert";
import { TransferForm } from "@/components/gold/transfer-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { locationBalances } from "@/lib/gold/ledger";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.gold.transfers.createTitle };
}

export default async function NewTransferPage() {
  const [{ t, locale }, user] = await Promise.all([getDictionary(), requireUser()]);
  assertPageAccess(user, ["gold.transfers.create"]);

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

  return (
    <div className="mx-auto max-w-[900px] space-y-5">
      <PageHeader
        eyebrow={t.gold.eyebrow}
        title={t.gold.transfers.createTitle}
        description={t.gold.transfers.createBody}
        backHref="/gold/transfers"
        backLabel={t.gold.transfers.backToList}
      />
      {locations.length < 2 ? (
        <FormAlert tone="error">{t.gold.transfers.body}</FormAlert>
      ) : (
        <TransferForm
          t={t}
          localeKey={localeKey}
          vaults={locations.map((location) => ({
            id: location.id,
            label: `${location.name} (${location.code})`,
            available: (balances.get(location.id) ?? { fine: 0, gross: 0 }).fine,
          }))}
        />
      )}
    </div>
  );
}
