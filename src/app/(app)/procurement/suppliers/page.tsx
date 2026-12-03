import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { SuppliersView } from "@/components/procurement/suppliers-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.procurement.suppliers.title };
}

const PAGE_SIZE = 12;

export default async function SuppliersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; page?: string; created?: string; print?: string }>;
}) {
  const [{ t }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertPageAccess(user, ["procurement.suppliers.view"]);

  const query = (params.q ?? "").trim();
  const statusParam = params.status === "ACTIVE" || params.status === "INACTIVE" ? params.status : undefined;
  const page = Math.max(1, Number(params.page) || 1);
  const print = params.print === "1";

  const where: Prisma.SupplierWhereInput = {
    ...(statusParam ? { isActive: statusParam === "ACTIVE" } : {}),
    ...(query
      ? {
          OR: [
            { name: { contains: query, mode: "insensitive" } },
            { contactName: { contains: query, mode: "insensitive" } },
            { tin: { contains: query, mode: "insensitive" } },
            { phone: { contains: query, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [suppliers, total] = await Promise.all([
    prisma.supplier.findMany({
      where,
      include: { _count: { select: { quotations: true, purchaseOrders: true, supplierInvoices: true } } },
      orderBy: { name: "asc" },
      skip: print ? 0 : (page - 1) * PAGE_SIZE,
      take: print ? undefined : PAGE_SIZE,
    }),
    prisma.supplier.count({ where }),
  ]);

  return (
    <SuppliersView
      t={t}
      initialTotal={total}
      initialPage={page}
      initialQuery={query}
      initialStatus={statusParam ?? ""}
      canManage={canDo(user, "procurement.suppliers.manage")}
      created={params.created === "1"}
      printMode={print}
      initialRows={suppliers.map((supplier) => ({
        id: supplier.id,
        seq: supplier.seq,
        name: supplier.name,
        contactName: supplier.contactName,
        phone: supplier.phone,
        tin: supplier.tin,
        isActive: supplier.isActive,
        quotationCount: supplier._count.quotations,
        orderCount: supplier._count.purchaseOrders,
      }))}
    />
  );
}
