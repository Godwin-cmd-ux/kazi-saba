import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { IssueForm } from "@/components/chemicals/issue-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { stockSnapshot } from "@/lib/chemicals/ledger";
import { formatQty } from "@/lib/chemicals/format";
import { Layers } from "lucide-react";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.chemicals.issues.newTitle };
}

export default async function NewIssuePage() {
  const [{ t, locale }, user] = await Promise.all([getDictionary(), requireUser()]);
  assertPageAccess(user, ["chemical.issues.view"]);
  if (!canDo(user, "chemical.issues.create")) notFound();

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const batches = await prisma.chemicalBatch.findMany({
    include: {
      chemical: { select: { code: true, name: true, baseUnit: true } },
      location: { select: { name: true } },
    },
    orderBy: [{ receivedAt: "desc" }],
  });
  const { balances, reservations } = await stockSnapshot(
    prisma,
    batches.map((batch) => batch.id),
  );

  const options = batches
    .map((batch) => {
      const available =
        (balances.get(batch.id) ?? 0) - (reservations.get(batch.id) ?? 0);
      const unitLabel = t.chemicals.units[batch.chemical.baseUnit];
      return {
        id: batch.id,
        label: `${batch.chemical.code} · ${batch.batchNumber} · ${batch.location.name} · ${formatQty(available, localeKey)} ${unitLabel}`,
        available,
        unitLabel,
      };
    })
    .filter((option) => option.available > 0);

  return (
    <div className="mx-auto max-w-[1000px] space-y-5">
      <PageHeader
        eyebrow={t.chemicals.eyebrow}
        title={t.chemicals.issues.newTitle}
        description={t.chemicals.issues.newBody}
        backHref="/chemicals/issues"
        backLabel={t.chemicals.issues.backToList}
      />
      {options.length === 0 ? (
        <section className="card">
          <EmptyState icon={Layers} title={t.chemicals.validation.insufficientStock} />
        </section>
      ) : (
        <IssueForm t={t} batches={options} cancelHref="/chemicals/issues" />
      )}
    </div>
  );
}
