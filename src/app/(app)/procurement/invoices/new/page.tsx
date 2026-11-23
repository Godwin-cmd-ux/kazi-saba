import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { FormAlert } from "@/components/ui/alert";
import { SupplierInvoiceForm } from "@/components/procurement/supplier-invoice-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { poMatchSnapshot } from "@/lib/procurement/match";
import { purchaseOrderNumber } from "@/lib/procurement/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.procurement.invoices.createTitle };
}

export default async function NewSupplierInvoicePage({
  searchParams,
}: {
  searchParams: Promise<{ po?: string }>;
}) {
  const [{ t }, user, query] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["procurement.invoices.create"]);

  const orders = await prisma.purchaseOrder.findMany({
    where: { status: "APPROVED" },
    include: { supplier: { select: { name: true } } },
    orderBy: [{ orderDate: "asc" }],
  });

  const purchaseOrders: { id: string; label: string; available: number }[] = [];
  for (const order of orders) {
    const snapshot = await poMatchSnapshot(prisma, order.id);
    if (!snapshot || !snapshot.hasPostedReceipt || snapshot.available <= 0) continue;
    purchaseOrders.push({
      id: order.id,
      label: `${purchaseOrderNumber(order.seq, order.orderDate)} · ${order.supplier.name}`,
      available: snapshot.available,
    });
  }

  const ordered = [...purchaseOrders].sort((a, b) => {
    if (a.id === query.po) return -1;
    if (b.id === query.po) return 1;
    return 0;
  });

  return (
    <div className="mx-auto max-w-[900px] space-y-5">
      <PageHeader
        eyebrow={t.procurement.eyebrow}
        title={t.procurement.invoices.createTitle}
        description={t.procurement.invoices.createBody}
        backHref="/procurement/invoices"
        backLabel={t.procurement.invoices.backToList}
      />
      {ordered.length === 0 ? (
        <FormAlert tone="error">{t.procurement.invoices.noPoAvailable}</FormAlert>
      ) : (
        <SupplierInvoiceForm t={t} purchaseOrders={ordered} defaultPoId={query.po} />
      )}
    </div>
  );
}
