import type { Metadata } from "next";
import Link from "next/link";
import { ExternalContractCategory, ExternalContractStatus, type Prisma } from "@prisma/client";
import { Eye, FileText, Plus, Search } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Input, Select } from "@/components/ui/field";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, assertDepartmentAccess, canDo } from "@/lib/hr/access";
import { formatDay, formatTzs, hrStatusKey, isExpiringSoon, todayUtc } from "@/lib/hr/format";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.externalContracts.title };
}

const PAGE_SIZE = 15;
const STATUSES = ["DRAFT", "ACTIVE", "COMPLETED", "TERMINATED", "ARCHIVED", "ALL"] as const;
const CATEGORIES = ["SUPPLIER", "CONTRACTOR", "SERVICE_PROVIDER", "CONSULTANT", "PARTNER", "OTHER"] as const;

export default async function ExternalContractsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; category?: string; expiring?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertDepartmentAccess(user, "management");
  assertPageAccess(user, ["management.external_contracts.view"]);
  const x = t.management.externalContracts;
  const q = (params.q ?? "").trim();
  const status = STATUSES.includes(params.status as (typeof STATUSES)[number]) ? params.status! : "ACTIVE";
  const category = params.category && CATEGORIES.includes(params.category as (typeof CATEGORIES)[number])
    ? params.category as (typeof CATEGORIES)[number]
    : undefined;
  const expiring = params.expiring === "1";
  const print = params.print === "1";
  const page = Math.max(1, Number(params.page) || 1);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const where: Prisma.ExternalContractWhereInput = {};
  if (status !== "ALL") where.status = status as ExternalContractStatus;
  if (category) where.category = category as ExternalContractCategory;
  if (expiring) {
    where.status = "ACTIVE";
    where.endDate = { gte: todayUtc(), lte: new Date(todayUtc().getTime() + 60 * 86_400_000) };
  }
  if (q) {
    where.OR = [
      { title: { contains: q, mode: "insensitive" } },
      { reference: { contains: q, mode: "insensitive" } },
      { externalParty: { contains: q, mode: "insensitive" } },
    ];
  }
  const [contracts, total] = await Promise.all([
    prisma.externalContract.findMany({
      where,
      orderBy: [{ status: "asc" }, { endDate: "asc" }, { createdAt: "desc" }],
      skip: print ? 0 : (page - 1) * PAGE_SIZE,
      take: print ? undefined : PAGE_SIZE,
    }),
    prisma.externalContract.count({ where }),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filterLabels = [
    q ? `${x.search}: ${q}` : "",
    status !== "ACTIVE" ? `${x.status}: ${status}` : "",
    category ? `${x.category}: ${x.categories[category]}` : "",
    expiring ? x.expiringFilter : "",
  ].filter(Boolean);

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <ReportPrintHeader title={x.title} filters={filterLabels} />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.management.eyebrow}
          title={x.title}
          description={x.body}
          actions={
            <>
              <PrintReportButton label={t.common.print} />
              {canDo(user, "management.external_contracts.create") ? (
                <Link href="/management/external-contracts/new" className={buttonClasses()}>
                  <Plus className="h-4 w-4" aria-hidden />{x.new}
                </Link>
              ) : null}
            </>
          }
        />
      </div>
      <form method="get" className="card print-hidden flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:p-5">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted/60" aria-hidden />
          <Input name="q" defaultValue={q} placeholder={x.search} aria-label={x.search} className="pl-9" />
        </div>
        <Select name="status" defaultValue={status} aria-label={x.status} className="lg:w-44">
          {STATUSES.map((value) => <option key={value} value={value}>{value === "ALL" ? t.common.all : x.statuses[value]}</option>)}
        </Select>
        <Select name="category" defaultValue={category ?? ""} aria-label={x.category} className="lg:w-52">
          <option value="">{t.common.all}</option>
          {CATEGORIES.map((value) => <option key={value} value={value}>{x.categories[value]}</option>)}
        </Select>
        <label className="flex items-center gap-2 text-[12.5px] font-medium">
          <input type="checkbox" name="expiring" value="1" defaultChecked={expiring} className="h-4 w-4 accent-orange-600" />
          {x.expiringFilter}
        </label>
        <button type="submit" className={buttonClasses({ variant: "navy" })}>{t.common.apply}</button>
        <Link href="/management/external-contracts" className={buttonClasses({ variant: "secondary" })}>{t.common.clear}</Link>
      </form>
      <section className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <p className="text-[12.5px] text-muted"><span className="font-semibold text-navy">{total}</span> {x.title}</p>
          {expiring ? <Badge tone="warning" dot>{x.expiringFilter}</Badge> : null}
        </div>
        {contracts.length === 0 ? <EmptyState icon={FileText} title={x.noResults} /> : (
          <>
            <div className="hidden md:block print:block">
              <Table>
                <thead><tr>
                  <Th>{x.reference}</Th><Th>{x.title}</Th><Th>{x.externalParty}</Th><Th>{x.category}</Th>
                  <Th>{x.start}</Th><Th>{x.end}</Th><Th align="right">{x.value}</Th><Th>{x.status}</Th><Th align="right">{t.common.actions}</Th>
                </tr></thead>
                <tbody>{contracts.map((contract) => (
                  <Tr key={contract.id}>
                    <Td className="font-mono text-[11px] text-muted">{contract.reference}</Td>
                    <Td><Link href={`/management/external-contracts/${contract.id}`} className="font-semibold text-navy hover:text-orange-700 hover:underline">{contract.title}</Link></Td>
                    <Td>{contract.externalParty}</Td>
                    <Td>{x.categories[contract.category]}</Td>
                    <Td className="whitespace-nowrap text-muted">{formatDay(contract.startDate, localeKey)}</Td>
                    <Td className="whitespace-nowrap text-muted">{contract.endDate ? formatDay(contract.endDate, localeKey) : x.noEnd}</Td>
                    <Td align="right">{contract.valueTzs ? formatTzs(contract.valueTzs) : "—"}</Td>
                    <Td><StatusBadge status={hrStatusKey(contract.status)} label={x.statuses[contract.status]} />{isExpiringSoon(contract.endDate) && contract.status === "ACTIVE" ? <span className="ml-1 text-[10px] font-semibold text-warning">{x.expiring}</span> : null}</Td>
                    <Td align="right" className="print-hidden"><Link href={`/management/external-contracts/${contract.id}`} className={buttonClasses({ variant: "ghost", size: "sm" })}><Eye className="h-4 w-4" aria-hidden />{t.common.open}</Link></Td>
                  </Tr>
                ))}</tbody>
              </Table>
            </div>
            <ul className="divide-y divide-line md:hidden print:hidden">
              {contracts.map((contract) => <li key={contract.id}><Link href={`/management/external-contracts/${contract.id}`} className="block px-5 py-4">
                <div className="flex items-start justify-between gap-3"><div><p className="font-semibold text-navy">{contract.title}</p><p className="mt-0.5 text-[11px] text-muted">{contract.reference} · {contract.externalParty}</p></div><StatusBadge status={hrStatusKey(contract.status)} label={x.statuses[contract.status]} /></div>
                <p className="mt-2 text-[11.5px] text-muted">{formatDay(contract.startDate, localeKey)} – {contract.endDate ? formatDay(contract.endDate, localeKey) : x.noEnd}</p>
              </Link></li>)}
            </ul>
          </>
        )}
        {!print ? <Pagination page={page} totalPages={totalPages} basePath="/management/external-contracts" params={{ q, status, category: category ?? "", expiring: expiring ? "1" : "" }} previousLabel={t.common.previous} nextLabel={t.common.next} /> : null}
      </section>
    </div>
  );
}
