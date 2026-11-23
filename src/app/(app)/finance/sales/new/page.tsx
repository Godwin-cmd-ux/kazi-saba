import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { SaleForm } from "@/components/finance/sale-forms";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.finance.sales.newTitle };
}

export default async function NewSalePage() {
  const [{ t }, user] = await Promise.all([getDictionary(), requireUser()]);
  assertPageAccess(user, ["finance.sales.create"]);

  const vatSetting = await prisma.financeSetting.findUnique({ where: { key: "VAT_RATE" } });
  if (!vatSetting) notFound();

  return (
    <div className="mx-auto max-w-[1000px] space-y-5">
      <PageHeader
        eyebrow={t.finance.eyebrow}
        title={t.finance.sales.newTitle}
        description={t.finance.sales.newBody}
        backHref="/finance/sales"
        backLabel={t.finance.sales.title}
      />
      <SaleForm t={t} vatRate={Number(vatSetting.value)} cancelHref="/finance/sales" />
    </div>
  );
}
