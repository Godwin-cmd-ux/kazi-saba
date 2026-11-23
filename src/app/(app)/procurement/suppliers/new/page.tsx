import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { SupplierForm } from "@/components/procurement/supplier-form";
import { requireUser } from "@/lib/auth/session";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.procurement.suppliers.createTitle };
}

export default async function NewSupplierPage() {
  const [{ t }, user] = await Promise.all([getDictionary(), requireUser()]);
  assertPageAccess(user, ["procurement.suppliers.manage"]);

  return (
    <div className="mx-auto max-w-[900px] space-y-5">
      <PageHeader
        eyebrow={t.procurement.eyebrow}
        title={t.procurement.suppliers.createTitle}
        description={t.procurement.suppliers.createBody}
        backHref="/procurement/suppliers"
        backLabel={t.procurement.suppliers.backToList}
      />
      <SupplierForm t={t} cancelHref="/procurement/suppliers" />
    </div>
  );
}
