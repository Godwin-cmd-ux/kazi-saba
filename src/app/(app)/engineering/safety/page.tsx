import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { Plus, ShieldAlert } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { Badge, StatusBadge, type BadgeTone } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatDay } from "@/lib/hr/format";
import { engineeringStatusKey, safetyNumber } from "@/lib/engineering/format";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.engineering.safety.title };
}

const PAGE_SIZE = 15;
const STATUSES = ["OPEN", "IN_PROGRESS", "CLOSED"] as const;
const RISKS = ["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;

const riskTones: Record<string, BadgeTone> = {
  LOW: "neutral",
  MEDIUM: "info",
  HIGH: "warning",
  CRITICAL: "danger",
};

export default async function SafetyReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; risk?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertPageAccess(user, ["engineering.safety.view"]);

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const riskParam = RISKS.includes(params.risk as (typeof RISKS)[number])
    ? (params.risk as (typeof RISKS)[number])
    : undefined;
  const page = Math.max(1, Number(params.page) || 1);
  const print = params.print === "1";
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  const where: Prisma.SafetyInspectionWhereInput = {};
  if (statusParam) where.status = statusParam;
  if (riskParam) where.riskLevel = riskParam;

  const [inspections, total] = await Promise.all([
    prisma.safetyInspection.findMany({
      where,
      include: { machine: { select: { code: true } } },
      orderBy: [{ inspectionDate: "desc" }, { createdAt: "desc" }],
      skip: print ? 0 : (page - 1) * PAGE_SIZE,
      take: print ? undefined : PAGE_SIZE,
    }),
    prisma.safetyInspection.count({ where }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPageHeader
        eyebrow={t.engineering.eyebrow}
        title={t.engineering.safety.title}
        printTitle={t.engineering.safety.title}
        printLabel={t.common.print}
        printFilters={[
          ...(statusParam ? [`${t.engineering.safety.filterStatus}: ${t.engineering.safety.statuses[statusParam]}`] : []),
          ...(riskParam ? [`${t.engineering.safety.filterRisk}: ${t.engineering.safety.risks[riskParam]}`] : []),
        ]}
        description={t.engineering.safety.body}
        backHref="/engineering"
        backLabel={t.engineering.back}
        actions={
          canDo(user, "engineering.safety.create") ? (
            <Link href="/engineering/safety/new" className={buttonClasses()}>
              <Plus className="h-4 w-4" aria-hidden />
              {t.engineering.safety.new}
            </Link>
          ) : null
        }
      />

      <form method="get" className="card print-hidden flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
        <Select
          name="status"
          defaultValue={statusParam ?? ""}
          className="sm:w-48"
          aria-label={t.engineering.safety.filterStatus}
        >
          <option value="">{t.engineering.safety.allStatuses}</option>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {t.engineering.safety.statuses[status]}
            </option>
          ))}
        </Select>
        <Select
          name="risk"
          defaultValue={riskParam ?? ""}
          className="sm:w-48"
          aria-label={t.engineering.safety.filterRisk}
        >
          <option value="">{t.engineering.safety.allRisks}</option>
          {RISKS.map((risk) => (
            <option key={risk} value={risk}>
              {t.engineering.safety.risks[risk]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/engineering/safety" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {t.engineering.safety.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {inspections.length === 0 ? (
          <EmptyState icon={ShieldAlert} title={t.engineering.safety.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[860px]">
                <thead>
                  <tr>
                    <Th>{t.engineering.safety.number}</Th>
                    <Th>{t.engineering.safety.inspectionDate}</Th>
                    <Th>{t.engineering.safety.area}</Th>
                    <Th>{t.engineering.safety.machine}</Th>
                    <Th>{t.engineering.safety.type}</Th>
                    <Th>{t.engineering.safety.risk}</Th>
                    <Th>{t.engineering.machines.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {inspections.map((inspection) => (
                    <Tr key={inspection.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link
                          href={`/engineering/safety/${inspection.id}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {safetyNumber(inspection.seq, inspection.inspectionDate)}
                        </Link>
                      </Td>
                      <Td className="whitespace-nowrap text-muted">
                        {formatDay(inspection.inspectionDate, localeKey)}
                      </Td>
                      <Td>
                        <Link
                          href={`/engineering/safety/${inspection.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {inspection.area}
                        </Link>
                      </Td>
                      <Td className="text-muted">{inspection.machine?.code ?? "—"}</Td>
                      <Td className="text-muted">{t.engineering.safety.types[inspection.inspectionType]}</Td>
                      <Td>
                        <Badge tone={riskTones[inspection.riskLevel] ?? "neutral"} dot>
                          {t.engineering.safety.risks[inspection.riskLevel]}
                        </Badge>
                      </Td>
                      <Td>
                        <StatusBadge
                          status={engineeringStatusKey(inspection.status)}
                          label={t.engineering.safety.statuses[inspection.status]}
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {inspections.map((inspection) => (
                <li key={inspection.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/engineering/safety/${inspection.id}`}
                        className="truncate text-[13.5px] font-semibold text-navy"
                      >
                        {inspection.area}
                      </Link>
                      <p className="mt-0.5 text-[11.5px] text-muted">
                        {formatDay(inspection.inspectionDate, localeKey)}
                        {inspection.machine ? ` · ${inspection.machine.code}` : ""}
                      </p>
                    </div>
                    <StatusBadge
                      status={engineeringStatusKey(inspection.status)}
                      label={t.engineering.safety.statuses[inspection.status]}
                    />
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <Badge tone={riskTones[inspection.riskLevel] ?? "neutral"} dot>
                      {t.engineering.safety.risks[inspection.riskLevel]}
                    </Badge>
                    <span className="text-[11.5px] text-muted">
                      {t.engineering.safety.types[inspection.inspectionType]}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}

        {!print ? (
          <Pagination
            page={page}
            totalPages={totalPages}
            basePath="/engineering/safety"
            params={{ status: statusParam ?? "", risk: riskParam ?? "", page: String(page) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        ) : null}
      </section>
    </div>
  );
}
