import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { Plus, Users2 } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Input, Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { FlashToast } from "@/components/ui/flash-toast";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { procurementStatusKey, supplierCode } from "@/lib/procurement/format";
import { buttonClasses } from "@/components/ui/button";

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
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const s = t.procurement.suppliers;
  const filterLabels = [
    query ? `${s.searchPlaceholder}: ${query}` : "",
    statusParam ? `${s.filterStatus}: ${s.statuses[statusParam]}` : "",
  ].filter(Boolean);

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPrintHeader title={s.title} filters={filterLabels} />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.procurement.eyebrow}
          title={s.title}
          description={s.body}
          backHref="/procurement"
          backLabel={t.procurement.back}
          actions={
            <>
              <PrintReportButton label={t.common.print} />
              {canDo(user, "procurement.suppliers.manage") ? (
                <Link href="/procurement/suppliers/new" className={buttonClasses()}>
                  <Plus className="h-4 w-4" aria-hidden />
                  {s.new}
                </Link>
              ) : null}
            </>
          }
        />
      </div>

      {params.created === "1" ? <div className="print-hidden"><FlashToast>{s.created}</FlashToast></div> : null}

      <form method="get" className="card print-hidden flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
        <Input
          name="q"
          defaultValue={query}
          placeholder={s.searchPlaceholder}
          className="sm:max-w-xs"
          aria-label={s.searchPlaceholder}
        />
        <Select name="status" defaultValue={statusParam ?? ""} className="sm:w-48" aria-label={s.filterStatus}>
          <option value="">{s.allStatuses}</option>
          <option value="ACTIVE">{s.statuses.ACTIVE}</option>
          <option value="INACTIVE">{s.statuses.INACTIVE}</option>
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/procurement/suppliers" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {s.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {suppliers.length === 0 ? (
          <EmptyState icon={Users2} title={s.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[900px]">
                <thead>
                  <tr>
                    <Th>{s.fields.name}</Th>
                    <Th>{s.contacts}</Th>
                    <Th>{s.fields.phone}</Th>
                    <Th align="right">{s.stats.quotations}</Th>
                    <Th align="right">{s.stats.orders}</Th>
                    <Th>{s.fields.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {suppliers.map((supplier) => (
                    <Tr key={supplier.id}>
                      <Td>
                        <span className="font-semibold text-navy">{supplier.name}</span>
                        <p className="mt-0.5 font-mono text-[10.5px] text-muted">
                          {supplierCode(supplier.seq)}
                          {supplier.tin ? ` · TIN ${supplier.tin}` : ""}
                        </p>
                      </Td>
                      <Td className="text-muted">{supplier.contactName ?? "—"}</Td>
                      <Td className="text-muted">{supplier.phone ?? "—"}</Td>
                      <Td align="right" className="font-semibold text-navy">
                        {supplier._count.quotations}
                      </Td>
                      <Td align="right" className="font-semibold text-navy">
                        {supplier._count.purchaseOrders}
                      </Td>
                      <Td>
                        <StatusBadge
                          status={procurementStatusKey(supplier.isActive ? "ACTIVE" : "INACTIVE")}
                          label={supplier.isActive ? s.statuses.ACTIVE : s.statuses.INACTIVE}
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {suppliers.map((supplier) => (
                <li key={supplier.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-semibold text-navy">{supplier.name}</p>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">{supplierCode(supplier.seq)}</p>
                    </div>
                    <StatusBadge
                      status={procurementStatusKey(supplier.isActive ? "ACTIVE" : "INACTIVE")}
                      label={supplier.isActive ? s.statuses.ACTIVE : s.statuses.INACTIVE}
                    />
                  </div>
                  <p className="mt-2 text-[11.5px] text-muted">
                    {supplier.contactName ?? "—"}
                    {supplier.phone ? ` · ${supplier.phone}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}

        {!print ? (
          <Pagination
            page={page}
            totalPages={totalPages}
            basePath="/procurement/suppliers"
            params={{ q: query, status: statusParam ?? "", page: String(page) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        ) : null}
      </section>
    </div>
  );
}
