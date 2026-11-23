import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { DebtorAccountForm } from "@/components/finance/debt-forms";
import { requireUser } from "@/lib/auth/session";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.finance.minerAdvances.newTitle };
}

export default async function NewMinerAccountPage() {
  const [{ t }, user] = await Promise.all([getDictionary(), requireUser()]);
  assertPageAccess(user, ["finance.miner_advances.create"]);

  return (
    <div className="mx-auto max-w-[860px] space-y-5">
      <PageHeader
        eyebrow={t.finance.eyebrow}
        title={t.finance.minerAdvances.newTitle}
        description={t.finance.minerAdvances.newBody}
        backHref="/finance/miner-advances"
        backLabel={t.finance.minerAdvances.title}
      />
      <DebtorAccountForm t={t} fixedType="MINER" cancelHref="/finance/miner-advances" />
    </div>
  );
}
