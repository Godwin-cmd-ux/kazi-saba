import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { ClipboardCheck, Plus } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { FlashToast } from "@/components/ui/flash-toast";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatDay } from "@/lib/hr/format";
import { formatGrams, formatQuantity, productionNumber } from "@/lib/engineering/format";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.engineering.production.title };
}

const PAGE_SIZE = 15;
const SHIFTS = ["DAY", "NIGHT"] as const;

export default async function ProductionReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ shift?: string; page?: string; saved?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertPageAccess(user, ["engineering.production.view"]);

  const shiftParam = SHIFTS.includes(params.shift as (typeof SHIFTS)[number])
    ? (params.shift as (typeof SHIFTS)[number])
    : undefined;
  const page = Math.max(1, Number(params.page) || 1);
  const print = params.print === "1";
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  const where: Prisma.ProductionReportWhereInput = shiftParam ? { shift: shiftParam } : {};

  const [reports, total, totals] = await Promise.all([
    prisma.productionReport.findMany({
      where,
      include: { machine: { select: { code: true } } },
      orderBy: [{ reportDate: "desc" }, { createdAt: "desc" }],
      skip: print ? 0 : (page - 1) * PAGE_SIZE,
      take: print ? undefined : PAGE_SIZE,
    }),
    prisma.productionReport.count({ where }),
    prisma.productionReport.aggregate({
      where,
      _sum: { tonsMilled: true, goldProduced: true },
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPageHeader
        eyebrow={t.engineering.eyebrow}
        title={t.engineering.production.title}
        printTitle={t.engineering.production.title}
        printLabel={t.common.print}
        printFilters={[
          ...(shiftParam ? [`${t.engineering.production.filterShift}: ${t.engineering.production.shifts[shiftParam]}`] : []),
          `${t.engineering.production.totalTons}: ${formatQuantity(totals._sum.tonsMilled ?? 0, 2, localeKey)}`,
          `${t.engineering.production.totalGold}: ${formatGrams(totals._sum.goldProduced ?? 0, localeKey)}`,
        ]}
        description={t.engineering.production.body}
        backHref="/engineering"
        backLabel={t.engineering.back}
        actions={
          canDo(user, "engineering.production.create") ? (
            <Link href="/engineering/production/new" className={buttonClasses()}>
              <Plus className="h-4 w-4" aria-hidden />
              {t.engineering.production.new}
            </Link>
          ) : null
        }
      />

      {params.saved === "created" ? <FlashToast>{t.engineering.production.created}</FlashToast> : null}

      <form method="get" className="card print-hidden flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
        <Select
          name="shift"
          defaultValue={shiftParam ?? ""}
          className="sm:w-56"
          aria-label={t.engineering.production.filterShift}
        >
          <option value="">{t.engineering.production.allShifts}</option>
          {SHIFTS.map((shift) => (
            <option key={shift} value={shift}>
              {t.engineering.production.shifts[shift]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/engineering/production" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-[12px] sm:ml-auto">
          <p className="text-muted">
            {t.engineering.production.totalTons}:{" "}
            <span className="font-semibold tabular-nums text-navy">
              {formatQuantity(totals._sum.tonsMilled ?? 0, 2, localeKey)}
            </span>
          </p>
          <p className="text-muted">
            {t.engineering.production.totalGold}:{" "}
            <span className="font-semibold tabular-nums text-navy">
              {formatGrams(totals._sum.goldProduced ?? 0, localeKey)}
            </span>
          </p>
        </div>
      </form>

      <section className="card overflow-hidden">
        {reports.length === 0 ? (
          <EmptyState icon={ClipboardCheck} title={t.engineering.production.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[900px]">
                <thead>
                  <tr>
                    <Th>{t.engineering.production.number}</Th>
                    <Th>{t.engineering.production.reportDate}</Th>
                    <Th>{t.engineering.production.shift}</Th>
                    <Th>{t.engineering.production.machine}</Th>
                    <Th align="right">{t.engineering.production.tonsMilled}</Th>
                    <Th align="right">{t.engineering.production.goldProduced}</Th>
                  </tr>
                </thead>
                <tbody>
                  {reports.map((report) => (
                    <Tr key={report.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        {productionNumber(report.seq, report.reportDate)}
                      </Td>
                      <Td className="whitespace-nowrap">{formatDay(report.reportDate, localeKey)}</Td>
                      <Td className="text-muted">{t.engineering.production.shifts[report.shift]}</Td>
                      <Td className="text-muted">
                        {report.machine?.code ?? t.engineering.production.noMachine}
                      </Td>
                      <Td align="right">{formatQuantity(report.tonsMilled, 2, localeKey)}</Td>
                      <Td align="right" className="font-semibold">
                        {formatGrams(report.goldProduced, localeKey)}
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {reports.map((report) => (
                <li key={report.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-semibold text-navy">
                        {formatDay(report.reportDate, localeKey)}
                      </p>
                      <p className="mt-0.5 text-[11.5px] text-muted">
                        {t.engineering.production.shifts[report.shift]}
                        {report.machine ? ` · ${report.machine.code}` : ""}
                      </p>
                    </div>
                    <span className="text-[13px] font-semibold tabular-nums text-navy">
                      {formatGrams(report.goldProduced, localeKey)}
                    </span>
                  </div>
                  <p className="mt-2 text-[11.5px] text-muted">
                    {t.engineering.production.tonsMilled}: {formatQuantity(report.tonsMilled, 2, localeKey)} t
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
            basePath="/engineering/production"
            params={{ shift: shiftParam ?? "", page: String(page) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        ) : null}
      </section>
    </div>
  );
}
