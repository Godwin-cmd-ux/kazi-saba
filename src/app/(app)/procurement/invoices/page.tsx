import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { InvoicesView } from "@/components/procurement/invoices-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.procurement.invoices.title };
}

const PAGE_SIZE = 12;
const STATUSES = ["SUBMITTED", "APPROVED", "REJECTED", "PAID"] as const;

export default async function SupplierInvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["procurement.invoices.view"]);

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const printing = params.print === "1";
  const page = printing ? 1 : Math.max(1, Number(params.page) || 1);
  const where: Prisma.SupplierInvoiceWhereInput = statusParam ? { status: statusParam } : {};

  const [invoices, total] = await Promise.all([
    prisma.supplierInvoice.findMany({
      where,
      include: { supplier: { select: { name: true } } },
      orderBy: [{ invoiceDate: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: printing ? undefined : PAGE_SIZE,
    }),
    prisma.supplierInvoice.count({ where }),
  ]);

  return (
    <InvoicesView
      t={t}
      locale={locale}
      initialTotal={total}
      initialPage={page}
      initialStatus={statusParam ?? ""}
      canCreate={canDo(user, "procurement.invoices.create")}
      printMode={printing}
      initialRows={invoices.map((invoice) => ({
        id: invoice.id,
        seq: invoice.seq,
        supplierName: invoice.supplier.name,
        invoiceNumber: invoice.invoiceNumber,
        invoiceDate: invoice.invoiceDate.toISOString(),
        amount: Number(invoice.amount.toString()),
        status: invoice.status,
        createdAt: invoice.createdAt.toISOString(),
      }))}
    />
  );
}
