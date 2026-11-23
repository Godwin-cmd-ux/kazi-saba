import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Layers } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { SaleForm } from "@/components/chemicals/sale-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { stockSnapshot } from "@/lib/chemicals/ledger";
import { formatQty } from "@/lib/chemicals/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.chemicals.sales.newTitle };
}

export default async function NewSalePage({
  searchParams,
}: {
  searchParams: Promise<{ batchId?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["chemical.sales.view"]);
  if (!canDo(user, "chemical.sales.create")) notFound();

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const batches = await prisma.chemicalBatch.findMany({
    include: { chemical: { select: { code: true, name: true, baseUnit: true } } },
    orderBy: [{ receivedAt: "desc" }],
  });
  const { balances, reservations } = await stockSnapshot(
    prisma,
    batches.map((batch) => batch.id),
  );

  const options = batches
    .map((batch) => {
      const available = (balances.get(batch.id) ?? 0) - (reservations.get(batch.id) ?? 0);
      const unitLabel = t.chemicals.units[batch.chemical.baseUnit];
      return {
        id: batch.id,
        label: `${batch.chemical.code} · ${batch.batchNumber} · ${formatQty(available, localeKey)} ${unitLabel}`,
        available,
        unitLabel,
      };
    })
    .filter((option) => option.available > 0);

  const defaultBatchId =
    params.batchId && options.some((option) => option.id === params.batchId)
      ? params.batchId
      : undefined;

  return (
    <div className="mx-auto max-w-[1000px] space-y-5">
      <PageHeader
        eyebrow={t.chemicals.eyebrow}
        title={t.chemicals.sales.newTitle}
        description={t.chemicals.sales.newBody}
        backHref="/chemicals/sales"
        backLabel={t.chemicals.sales.backToList}
      />
      {options.length === 0 ? (
        <section className="card">
          <EmptyState icon={Layers} title={t.chemicals.validation.insufficientStock} />
        </section>
      ) : (
        <SaleForm
          t={t}
          batches={options}
          defaultBatchId={defaultBatchId}
          cancelHref="/chemicals/sales"
        />
      )}
    </div>
  );
}
