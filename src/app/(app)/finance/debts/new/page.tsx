import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { DebtorAccountForm } from "@/components/finance/debt-forms";
import { requireUser } from "@/lib/auth/session";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.finance.debts.newAccountTitle };
}

export default async function NewDebtorAccountPage() {
  const [{ t }, user] = await Promise.all([getDictionary(), requireUser()]);
  assertPageAccess(user, ["finance.debts.manage"]);

  return (
    <div className="mx-auto max-w-[860px] space-y-5">
      <PageHeader
        eyebrow={t.finance.eyebrow}
        title={t.finance.debts.newAccountTitle}
        backHref="/finance/debts"
        backLabel={t.finance.debts.title}
      />
      <DebtorAccountForm t={t} cancelHref="/finance/debts" />
    </div>
  );
}
