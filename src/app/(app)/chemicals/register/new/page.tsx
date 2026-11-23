import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { ChemicalForm } from "@/components/chemicals/chemical-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.chemicals.register.newTitle };
}

export default async function NewChemicalPage() {
  const [{ t }, user] = await Promise.all([getDictionary(), requireUser()]);
  assertPageAccess(user, ["chemical.inventory.view"]);
  if (!canDo(user, "chemical.chemicals.manage")) notFound();

  const locations = await prisma.location.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });

  return (
    <div className="mx-auto max-w-[900px] space-y-5">
      <PageHeader
        eyebrow={t.chemicals.eyebrow}
        title={t.chemicals.register.newTitle}
        description={t.chemicals.register.newBody}
        backHref="/chemicals/register"
        backLabel={t.chemicals.register.title}
      />
      <ChemicalForm
        t={t}
        locations={locations.map((location) => ({ id: location.id, label: location.name }))}
        cancelHref="/chemicals/register"
      />
    </div>
  );
}
