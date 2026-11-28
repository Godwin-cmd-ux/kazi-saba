import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { FlaskConical, Plus } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { FlashToast } from "@/components/ui/flash-toast";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { chemicalNumber, formatQty } from "@/lib/chemicals/format";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.chemicals.register.title };
}

const PAGE_SIZE = 15;

export default async function ChemicalRegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; saved?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["chemical.inventory.view"]);
  const printing = params.print === "1";

  const statusParam = params.status === "ACTIVE" || params.status === "INACTIVE" ? params.status : undefined;
  const page = Math.max(1, Number(params.page) || 1);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  const where: Prisma.ChemicalWhereInput =
    statusParam === "ACTIVE" ? { isActive: true } : statusParam === "INACTIVE" ? { isActive: false } : {};

  const [chemicals, total] = await Promise.all([
    prisma.chemical.findMany({
      where,
      include: {
        defaultLocation: { select: { name: true } },
        _count: { select: { batches: true } },
      },
      orderBy: { name: "asc" },
      skip: printing ? 0 : (page - 1) * PAGE_SIZE,
      take: printing ? undefined : PAGE_SIZE,
    }),
    prisma.chemical.count({ where }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto max-w-[1300px] space-y-5">
      <ReportPageHeader
        printTitle={t.chemicals.register.title}
        printLabel={t.common.print}
        printFilters={
          statusParam
            ? [
                `${t.chemicals.register.filterStatus}: ${
                  statusParam === "ACTIVE" ? t.chemicals.register.active : t.chemicals.register.inactive
                }`,
              ]
            : []
        }
        eyebrow={t.chemicals.eyebrow}
        title={t.chemicals.register.title}
        description={t.chemicals.register.body}
        backHref="/chemicals"
        backLabel={t.chemicals.back}
        actions={
          canDo(user, "chemical.chemicals.manage") ? (
            <Link href="/chemicals/register/new" className={buttonClasses()}>
              <Plus className="h-4 w-4" aria-hidden />
              {t.chemicals.register.new}
            </Link>
          ) : null
        }
      />

      {params.saved === "created" ? <FlashToast>{t.chemicals.register.created}</FlashToast> : null}

      <form method="get" className="card print-hidden flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
        <Select
          name="status"
          defaultValue={statusParam ?? ""}
          className="sm:w-56"
          aria-label={t.chemicals.register.filterStatus}
        >
          <option value="">{t.chemicals.register.allStatuses}</option>
          <option value="ACTIVE">{t.chemicals.register.active}</option>
          <option value="INACTIVE">{t.chemicals.register.inactive}</option>
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/chemicals/register" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {t.chemicals.register.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {chemicals.length === 0 ? (
          <EmptyState icon={FlaskConical} title={t.chemicals.register.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[1000px]">
                <thead>
                  <tr>
                    <Th>{t.chemicals.register.code}</Th>
                    <Th>{t.chemicals.register.name}</Th>
                    <Th>{t.chemicals.register.cas}</Th>
                    <Th>{t.chemicals.register.hazard}</Th>
                    <Th>{t.chemicals.register.unit}</Th>
                    <Th align="right">{t.chemicals.register.reorder}</Th>
                    <Th>{t.chemicals.register.gcla}</Th>
                    <Th>{t.chemicals.register.sds}</Th>
                    <Th align="right">{t.chemicals.register.batchesCount}</Th>
                  </tr>
                </thead>
                <tbody>
                  {chemicals.map((chemical) => (
                    <Tr key={chemical.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        {chemical.code}
                      </Td>
                      <Td>
                        <span className="font-semibold text-navy">{chemical.name}</span>
                        <p className="mt-0.5 font-mono text-[10.5px] text-muted">
                          {chemicalNumber(chemical.seq)}
                          {chemical.defaultLocation ? ` · ${chemical.defaultLocation.name}` : ""}
                        </p>
                      </Td>
                      <Td className="font-mono text-[11.5px] text-muted">{chemical.casNumber ?? "—"}</Td>
                      <Td className="text-muted">{chemical.hazardClass ?? "—"}</Td>
                      <Td className="text-muted">{t.chemicals.units[chemical.baseUnit]}</Td>
                      <Td align="right" className="text-muted">
                        {chemical.reorderLevel !== null
                          ? `${formatQty(chemical.reorderLevel, localeKey)} ${t.chemicals.units[chemical.baseUnit]}`
                          : "—"}
                      </Td>
                      <Td className="text-muted">
                        <span className="block">{chemical.gclaRegistration ?? "—"}</span>
                        {!chemical.isActive ? <Badge tone="neutral">{t.chemicals.register.inactive}</Badge> : null}
                      </Td>
                      <Td className="text-muted">{chemical.sdsVersion ?? "—"}</Td>
                      <Td align="right">
                        <Link
                          href={`/chemicals/stock?chemical=${chemical.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {chemical._count.batches}
                        </Link>
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line print-hidden md:hidden">
              {chemicals.map((chemical) => (
                <li key={chemical.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-semibold text-navy">{chemical.name}</p>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {chemical.code} · {chemical.casNumber ?? "—"}
                      </p>
                    </div>
                    <Badge tone={chemical.isActive ? "success" : "neutral"}>
                      {chemical.isActive ? t.chemicals.register.active : t.chemicals.register.inactive}
                    </Badge>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-muted">
                    <span>{chemical.hazardClass ?? "—"}</span>
                    <span>{t.chemicals.units[chemical.baseUnit]}</span>
                    <span>
                      {t.chemicals.register.batchesCount}: {chemical._count.batches}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}

        {!printing ? (
          <Pagination
            page={page}
            totalPages={totalPages}
            basePath="/chemicals/register"
            params={{ status: statusParam ?? "", page: String(page) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        ) : null}
      </section>
    </div>
  );
}
