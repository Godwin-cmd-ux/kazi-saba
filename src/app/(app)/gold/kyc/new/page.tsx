import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { KycForm } from "@/components/gold/kyc-form";
import { requireUser } from "@/lib/auth/session";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.gold.kyc.createTitle };
}

export default async function NewKycPage() {
  const [{ t }, user] = await Promise.all([getDictionary(), requireUser()]);
  assertPageAccess(user, ["gold.kyc.create"]);

  return (
    <div className="mx-auto max-w-[900px] space-y-5">
      <PageHeader
        eyebrow={t.gold.eyebrow}
        title={t.gold.kyc.createTitle}
        description={t.gold.kyc.createBody}
        backHref="/gold/kyc"
        backLabel={t.gold.kyc.backToList}
      />
      <KycForm t={t} />
    </div>
  );
}
