import type { Metadata } from "next";
import Link from "next/link";
import { Eye, FileText, Plus, Search } from "lucide-react";
import type { Prisma } from "@prisma/client";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Input, Select } from "@/components/ui/field";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import {
  contractExpiryLabel,
  contractNumber,
  formatDay,
  hrStatusKey,
  isExpiringSoon,
  todayUtc,
} from "@/lib/hr/format";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.contracts.title };
}

const PAGE_SIZE = 12;

export default async function ContractsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; filter?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertPageAccess(user, ["management.contracts.view"]);

  const q = (params.q ?? "").trim();
  const filter = params.filter === "expiring" ? "expiring" : "";
  const requestedStatus =
    params.status === "RENEWED" || params.status === "TERMINATED" || params.status === "ALL"
      ? params.status
      : "ACTIVE";
  const status = filter === "expiring" ? "ACTIVE" : requestedStatus;
  const page = Math.max(1, Number(params.page) || 1);
  const print = params.print === "1";
  const today = todayUtc();
  const soon = new Date(today.getTime() + 60 * 86_400_000);

  const where: Prisma.EmploymentContractWhereInput = {};
  if (status !== "ALL") where.status = status as "ACTIVE" | "RENEWED" | "TERMINATED";
  if (filter === "expiring") {
    where.status = "ACTIVE";
    where.endDate = { gte: today, lte: soon };
  }
  if (q) {
    const seqMatch = /^ks[- ]?ctr[- ]?[0-9-]*?0*(\d+)$/i.exec(q)?.[1] ?? (/^\d+$/.test(q) ? q : null);
    where.OR = [
      { employee: { fullName: { contains: q, mode: "insensitive" } } },
      ...(seqMatch ? [{ seq: Number(seqMatch) }] : []),
    ];
  }

  const [contracts, total] = await Promise.all([
    prisma.employmentContract.findMany({
      where,
      include: { employee: true },
      orderBy: [{ status: "asc" }, { startDate: "desc" }],
      skip: print ? 0 : (page - 1) * PAGE_SIZE,
      take: print ? undefined : PAGE_SIZE,
    }),
    prisma.employmentContract.count({ where }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const filterLabels = [
    q ? `${t.management.fields.search}: ${q}` : "",
    `${t.management.contracts.statusFilter}: ${status === "ALL" ? t.common.all : t.management.statuses[status]}`,
    filter === "expiring" ? t.management.contracts.expiringFilter : "",
  ].filter((label): label is string => Boolean(label));

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <ReportPageHeader
        eyebrow={t.management.eyebrow}
        title={t.management.contracts.title}
        printTitle={t.management.contracts.title}
        printLabel={t.common.print}
        printFilters={filterLabels}
        description={t.management.contracts.body}
        actions={
          canDo(user, "management.contracts.create") ? (
            <Link href="/management/contracts/new" className={buttonClasses()}>
              <Plus className="h-4 w-4" aria-hidden />
              {t.management.contracts.new}
            </Link>
          ) : null
        }
      />

      <form method="get" className="print-hidden card flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:p-5">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted/60"
            aria-hidden
          />
          <Input
            name="q"
            defaultValue={q}
            placeholder={t.management.fields.search}
            className="pl-9"
            aria-label={t.management.fields.search}
          />
        </div>
        <Select name="status" defaultValue={status} className="lg:w-48" aria-label={t.management.contracts.statusFilter}>
          <option value="ACTIVE">{t.management.statuses.ACTIVE}</option>
          <option value="RENEWED">{t.management.statuses.RENEWED}</option>
          <option value="TERMINATED">{t.management.statuses.TERMINATED}</option>
          <option value="ALL">{t.common.all}</option>
        </Select>
        <label className="flex items-center gap-2 rounded-lg border border-line bg-white px-3 py-2 text-[12.5px] font-medium text-ink">
          <input
            type="checkbox"
            name="filter"
            value="expiring"
            defaultChecked={filter === "expiring"}
            className="h-4 w-4 rounded border-line accent-orange-600"
          />
          {t.management.contracts.expiringFilter}
        </label>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/management/contracts" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
      </form>

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3.5">
          <p className="text-[12.5px] text-muted">
            <span className="font-semibold text-navy">{total}</span> {t.management.contracts.title}
          </p>
          {filter === "expiring" ? (
            <Badge tone="warning" dot>
              {t.management.contracts.expiringFilter}
            </Badge>
          ) : null}
        </div>

        {contracts.length === 0 ? (
          <EmptyState icon={FileText} title={t.management.contracts.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table>
                <thead>
                  <tr>
                    <Th>{t.management.contracts.number}</Th>
                    <Th>{t.management.contracts.employee}</Th>
                    <Th>{t.management.contracts.version}</Th>
                    <Th>{t.management.contracts.start}</Th>
                    <Th>{t.management.contracts.end}</Th>
                    <Th>{t.management.contracts.expires}</Th>
                    <Th>{t.management.fields.status}</Th>
                    <Th align="right" className="print-hidden">{t.common.actions}</Th>
                  </tr>
                </thead>
                <tbody>
                  {contracts.map((contract) => (
                    <Tr key={contract.id}>
                      <Td className="font-mono text-[11.5px] text-muted">
                        {contractNumber(contract.seq, contract.startDate)}
                      </Td>
                      <Td>
                        <Link
                          href={`/management/employees/${contract.employeeId}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {contract.employee.fullName}
                        </Link>
                      </Td>
                      <Td>v{contract.version}</Td>
                      <Td className="whitespace-nowrap text-muted">{formatDay(contract.startDate, localeKey)}</Td>
                      <Td className="whitespace-nowrap text-muted">
                        {contract.endDate ? formatDay(contract.endDate, localeKey) : t.management.contracts.noEnd}
                      </Td>
                      <Td>
                        {isExpiringSoon(contract.endDate) ? (
                          <StatusBadge status="pending" label={t.management.contracts.expiring} />
                        ) : (
                          <span className="text-[11.5px] text-muted">
                            {contractExpiryLabel(contract.endDate, {
                              noEnd: t.management.contracts.noEnd,
                              daysLeft: t.management.contracts.daysLeft,
                            })}
                          </span>
                        )}
                      </Td>
                      <Td>
                        <StatusBadge
                          status={hrStatusKey(contract.status)}
                          label={t.management.statuses[contract.status]}
                        />
                      </Td>
                      <Td align="right" className="print-hidden">
                        <Link
                          href={`/management/contracts/${contract.id}`}
                          className={buttonClasses({ variant: "ghost", size: "sm" })}
                        >
                          <Eye className="h-4 w-4" aria-hidden />
                          {t.common.open}
                        </Link>
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {contracts.map((contract) => (
                <li key={contract.id}>
                  <Link href={`/management/contracts/${contract.id}`} className="block px-5 py-4 hover:bg-canvas/50">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-[13.5px] font-semibold text-navy">{contract.employee.fullName}</p>
                        <p className="mt-0.5 font-mono text-[10.5px] text-muted">
                          {contractNumber(contract.seq, contract.startDate)} · v{contract.version}
                        </p>
                      </div>
                      <StatusBadge
                        status={hrStatusKey(contract.status)}
                        label={t.management.statuses[contract.status]}
                      />
                    </div>
                    <p className="mt-2 text-[11.5px] text-muted">
                      {formatDay(contract.startDate, localeKey)} –{" "}
                      {contract.endDate ? formatDay(contract.endDate, localeKey) : t.management.contracts.noEnd}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}

        {!print ? (
          <Pagination
            page={page}
            totalPages={totalPages}
            basePath="/management/contracts"
            params={{ q, status, filter, page: String(page) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        ) : null}
      </section>
    </div>
  );
}
