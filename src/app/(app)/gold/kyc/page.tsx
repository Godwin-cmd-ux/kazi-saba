import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { UserCheck } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Input, Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatDay } from "@/lib/hr/format";
import { goldStatusKey, kycNumber } from "@/lib/gold/format";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.gold.kyc.title };
}

const PAGE_SIZE = 12;
const STATUSES = ["PENDING", "VERIFIED", "REJECTED"] as const;

export default async function KycListPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["gold.kyc.view"]);
  const printing = params.print === "1";

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const q = params.q?.trim() ?? "";
  const page = Math.max(1, Number(params.page) || 1);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const k = t.gold.kyc;

  const where: Prisma.SellerKycWhereInput = {
    ...(statusParam ? { status: statusParam } : {}),
    ...(q
      ? {
          OR: [
            { legalName: { contains: q, mode: "insensitive" } },
            { idNumber: { contains: q, mode: "insensitive" } },
            { phone: { contains: q, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.sellerKyc.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      skip: printing ? 0 : (page - 1) * PAGE_SIZE,
      take: printing ? undefined : PAGE_SIZE,
    }),
    prisma.sellerKyc.count({ where }),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <ReportPageHeader
        printTitle={k.title}
        printLabel={t.common.print}
        printFilters={[
          ...(statusParam ? [`${k.filterStatus}: ${k.statuses[statusParam]}`] : []),
          ...(q ? [q] : []),
        ]}
        eyebrow={t.gold.eyebrow}
        title={k.title}
        description={k.body}
        backHref="/gold"
        backLabel={t.gold.back}
        actions={
          canDo(user, "gold.kyc.create") ? (
            <Link href="/gold/kyc/new" className={buttonClasses()}>
              {k.new}
            </Link>
          ) : null
        }
      />

      <form method="get" className="card print-hidden flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
        <Input
          name="q"
          defaultValue={q}
          placeholder={k.searchPlaceholder}
          aria-label={k.searchPlaceholder}
          className="sm:max-w-xs"
        />
        <Select name="status" defaultValue={statusParam ?? ""} className="sm:w-56" aria-label={k.filterStatus}>
          <option value="">{k.allStatuses}</option>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {k.statuses[status]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/gold/kyc" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {k.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState icon={UserCheck} title={k.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[940px]">
                <thead>
                  <tr>
                    <Th>{k.legalName}</Th>
                    <Th>{k.idType}</Th>
                    <Th>{k.riskRating}</Th>
                    <Th>{k.phone}</Th>
                    <Th>{k.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <Tr key={row.id}>
                      <Td>
                        <Link
                          href={`/gold/kyc/${row.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {row.legalName}
                        </Link>
                        <p className="mt-0.5 font-mono text-[10.5px] text-muted">{kycNumber(row.seq)}</p>
                      </Td>
                      <Td className="text-muted">
                        {t.gold.idTypes[row.idType]}
                        <p className="mt-0.5 font-mono text-[10.5px]">{row.idNumber}</p>
                      </Td>
                      <Td>
                        <span
                          className={
                            row.riskRating === "HIGH"
                              ? "font-semibold text-danger"
                              : row.riskRating === "MEDIUM"
                                ? "font-semibold text-[#9a6a12]"
                                : "font-semibold text-success"
                          }
                        >
                          {t.gold.riskRatings[row.riskRating]}
                        </span>
                      </Td>
                      <Td className="text-muted">{row.phone}</Td>
                      <Td>
                        <StatusBadge status={goldStatusKey(row.status)} label={k.statuses[row.status]} />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line print-hidden md:hidden">
              {rows.map((row) => (
                <li key={row.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link href={`/gold/kyc/${row.id}`} className="truncate text-[13.5px] font-semibold text-navy">
                        {row.legalName}
                      </Link>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {kycNumber(row.seq)} · {formatDay(row.createdAt, localeKey)}
                      </p>
                    </div>
                    <StatusBadge status={goldStatusKey(row.status)} label={k.statuses[row.status]} />
                  </div>
                  <p className="mt-2 text-[11.5px] text-muted">
                    {t.gold.idTypes[row.idType]} · {row.idNumber}
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}

        {!printing ? (
          <Pagination
            page={page}
            totalPages={totalPages}
            basePath="/gold/kyc"
            params={{ status: statusParam ?? "", q, page: String(page) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        ) : null}
      </section>
    </div>
  );
}
