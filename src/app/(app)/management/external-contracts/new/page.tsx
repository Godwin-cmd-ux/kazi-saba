import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { ExternalContractForm } from "@/components/hr/external-contract-form";
import { requireUser } from "@/lib/auth/session";
import { getDictionary } from "@/lib/locale";
import { assertDepartmentAccess, assertPageAccess } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.externalContracts.createTitle };
}

export default async function NewExternalContractPage() {
  const [{ t }, user] = await Promise.all([getDictionary(), requireUser()]);
  assertDepartmentAccess(user, "management");
  assertPageAccess(user, ["management.external_contracts.create"]);
  const x = t.management.externalContracts;

  return (
    <div className="mx-auto max-w-[950px] space-y-5">
      <PageHeader
        eyebrow={t.management.eyebrow}
        title={x.createTitle}
        description={x.createBody}
        backHref="/management/external-contracts"
        backLabel={x.back}
      />
      <ExternalContractForm
        t={t}
        mode="create"
        cancelHref="/management/external-contracts"
      />
    </div>
  );
}
