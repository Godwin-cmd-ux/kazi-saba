import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { ReceiptForm } from "@/components/chemicals/receipt-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.chemicals.receipts.newTitle };
}

export default async function NewReceiptPage() {
  const [{ t }, user] = await Promise.all([getDictionary(), requireUser()]);
  assertPageAccess(user, ["chemical.receipts.view"]);
  if (!canDo(user, "chemical.receipts.create")) notFound();

  const [chemicals, locations] = await Promise.all([
    prisma.chemical.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, code: true, name: true, defaultLocationId: true },
    }),
    prisma.location.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);

  return (
    <div className="mx-auto max-w-[1000px] space-y-5">
      <PageHeader
        eyebrow={t.chemicals.eyebrow}
        title={t.chemicals.receipts.newTitle}
        description={t.chemicals.receipts.newBody}
        backHref="/chemicals/receipts"
        backLabel={t.chemicals.receipts.backToList}
      />
      <ReceiptForm
        t={t}
        chemicals={chemicals.map((chemical) => ({
          id: chemical.id,
          label: `${chemical.code} · ${chemical.name}`,
          defaultLocationId: chemical.defaultLocationId,
        }))}
        locations={locations.map((location) => ({ id: location.id, label: location.name }))}
        cancelHref="/chemicals/receipts"
      />
    </div>
  );
}
