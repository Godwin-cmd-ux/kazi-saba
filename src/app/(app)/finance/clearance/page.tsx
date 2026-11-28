import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { ClipboardCheck } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select } from "@/components/ui/field";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertDepartmentAccess, assertPageAccess } from "@/lib/hr/access";
import { formatDay, formatDayTime, formatTzs } from "@/lib/hr/format";
import { clearanceSourceHref, clearanceStatusKey } from "@/lib/finance/clearance";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.finance.clearance.title };
}

const PAGE_SIZE = 20;
const STATUSES = ["PENDING", "CLEARED", "REJECTED"] as const;

export default async function FinanceClearancePage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; department?: string; q?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertDepartmentAccess(user, "finance");
  assertPageAccess(user, ["finance.clearance.view"]);
  const x = t.finance.clearance;
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const printing = params.print === "1";
  const status = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const department = params.department?.trim() || undefined;
  const q = params.q?.trim().slice(0, 120) || undefined;
  const page = printing ? 1 : Math.max(1, Number(params.page) || 1);
  const where: Prisma.FinanceClearanceWhereInput = {
    ...(status ? { status } : {}),
    ...(department ? { departmentCode: department } : {}),
    ...(q ? {
      OR: [
        { description: { contains: q, mode: "insensitive" } },
        { sourceType: { contains: q, mode: "insensitive" } },
        { requestedBy: { fullName: { contains: q, mode: "insensitive" } } },
      ],
    } : {}),
  };

  const [departments, pendingCount, rows, total] = await Promise.all([
    prisma.department.findMany({ select: { code: true, name: true, nameSw: true }, orderBy: { sortOrder: "asc" } }),
    prisma.financeClearance.count({ where: { status: "PENDING" } }),
    prisma.financeClearance.findMany({
      where,
      include: {
        requestedBy: { select: { fullName: true } },
        decidedBy: { select: { fullName: true } },
      },
      orderBy: [{ requestedAt: "desc" }, { seq: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: printing ? undefined : PAGE_SIZE,
    }),
    prisma.financeClearance.count({ where }),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filterLabels = [
    status ? x.statuses[status] : x.allStatuses,
    department ? departments.find((item) => item.code === department)?.[locale === "sw" ? "nameSw" : "name"] ?? department : x.allDepartments,
    ...(q ? [q] : []),
  ];

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <ReportPrintHeader title={x.title} period={formatDay(new Date(), localeKey)} filters={filterLabels} />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.finance.eyebrow}
          title={x.title}
          description={x.body}
          backHref="/finance"
          backLabel={t.finance.back}
          actions={<PrintReportButton label={t.common.print} />}
        />
      </div>

      <section className="card print:hidden">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted">{x.pendingCount}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-navy">{pendingCount}</p>
          </div>
          <ClipboardCheck className="h-8 w-8 text-navy-200" aria-hidden />
        </div>
        <form method="get" className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
          <Select name="status" defaultValue={status ?? ""} aria-label={x.status}>
            <option value="">{x.allStatuses}</option>
            {STATUSES.map((value) => <option key={value} value={value}>{x.statuses[value]}</option>)}
          </Select>
          <Select name="department" defaultValue={department ?? ""} aria-label={x.department}>
            <option value="">{x.allDepartments}</option>
            {departments.map((item) => <option key={item.code} value={item.code}>{locale === "sw" ? item.nameSw : item.name}</option>)}
          </Select>
          <Input name="q" defaultValue={q ?? ""} placeholder={x.search} aria-label={x.search} />
          <button type="submit" className="rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white">{t.common.apply}</button>
        </form>
      </section>

      {rows.length === 0 ? (
        <EmptyState icon={ClipboardCheck} title={x.noResults} />
      ) : (
        <section className="card overflow-hidden">
          <div className="hidden overflow-x-auto print:block">
            <Table minWidth="min-w-[1100px]">
              <thead><tr>
                <Th>{x.number}</Th><Th>{x.source}</Th><Th>{x.department}</Th><Th>{x.description}</Th>
                <Th align="right">{x.amount}</Th><Th>{x.requestedBy}</Th><Th>{x.requestedAt}</Th><Th>{x.status}</Th>
              </tr></thead>
              <tbody>{rows.map((row) => {
                const href = clearanceSourceHref(row.sourceType, row.sourceId);
                const sourceLabel = x.sources[row.sourceType as keyof typeof x.sources] ?? row.sourceType;
                return <Tr key={row.id}>
                  <Td><Link className="font-mono text-[12px] font-semibold text-navy hover:underline" href={`/finance/clearance/${row.id}`}>FC-{String(row.seq).padStart(5, "0")}</Link></Td>
                  <Td>{href ? <Link className="font-medium text-navy hover:underline" href={href}>{sourceLabel}</Link> : sourceLabel}</Td>
                  <Td>{row.departmentCode}</Td>
                  <Td className="max-w-[280px]"><span className={printing ? "whitespace-normal break-words" : "line-clamp-2"}>{row.description}</span></Td>
                  <Td align="right" className="font-semibold">{formatTzs(row.amount)}</Td>
                  <Td>{row.requestedBy.fullName}</Td>
                  <Td className="whitespace-nowrap text-muted">{formatDayTime(row.requestedAt, localeKey)}</Td>
                  <Td><StatusBadge status={clearanceStatusKey(row.status)} label={x.statuses[row.status]} /></Td>
                </Tr>;
              })}</tbody>
            </Table>
          </div>
          <div className="divide-y divide-line print:hidden">
            {rows.map((row) => {
              const sourceLabel = x.sources[row.sourceType as keyof typeof x.sources] ?? row.sourceType;
              return <Link key={row.id} href={`/finance/clearance/${row.id}`} className="block space-y-3 p-5 transition-colors hover:bg-canvas/40">
                <div className="flex items-start justify-between gap-3">
                  <div><p className="font-mono text-[11px] text-muted">FC-{String(row.seq).padStart(5, "0")} · {row.departmentCode}</p><p className="mt-1 text-[13px] font-semibold text-ink">{sourceLabel}</p></div>
                  <StatusBadge status={clearanceStatusKey(row.status)} label={x.statuses[row.status]} />
                </div>
                <p className="text-[12.5px] leading-5 text-muted">{row.description}</p>
                <div className="flex items-end justify-between gap-3"><div><p className="text-[11px] text-muted">{x.requestedBy}</p><p className="text-[12px] font-medium">{row.requestedBy.fullName}</p></div><p className="text-right text-[15px] font-bold text-navy">{formatTzs(row.amount)}</p></div>
              </Link>;
            })}
          </div>
          {!printing ? <Pagination page={page} totalPages={totalPages} basePath="/finance/clearance" params={{ status, department, q }} previousLabel={t.common.previous} nextLabel={t.common.next} /> : null}
        </section>
      )}
    </div>
  );
}
