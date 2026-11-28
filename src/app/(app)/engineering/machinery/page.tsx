import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { Plus, Wrench } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatDay } from "@/lib/hr/format";
import { machineNumber, machineStatusKey } from "@/lib/engineering/format";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.engineering.machines.title };
}

const PAGE_SIZE = 12;
const STATUSES = ["OPERATIONAL", "UNDER_MAINTENANCE", "OUT_OF_SERVICE", "RETIRED"] as const;

export default async function MachineryPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertPageAccess(user, ["engineering.machinery.view"]);

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const page = Math.max(1, Number(params.page) || 1);
  const print = params.print === "1";
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  const where: Prisma.MachineWhereInput = statusParam ? { status: statusParam } : {};

  const [machines, total] = await Promise.all([
    prisma.machine.findMany({
      where,
      orderBy: [{ name: "asc" }],
      skip: print ? 0 : (page - 1) * PAGE_SIZE,
      take: print ? undefined : PAGE_SIZE,
      include: {
        _count: {
          select: {
            productionReports: true,
            elutionJobs: true,
            safetyInspections: true,
            workOrders: true,
          },
        },
      },
    }),
    prisma.machine.count({ where }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPageHeader
        eyebrow={t.engineering.eyebrow}
        title={t.engineering.machines.title}
        printTitle={t.engineering.machines.title}
        printLabel={t.common.print}
        printFilters={statusParam ? [`${t.engineering.machines.filterStatus}: ${t.engineering.machines.statuses[statusParam]}`] : []}
        description={t.engineering.machines.body}
        backHref="/engineering"
        backLabel={t.engineering.back}
        actions={
          canDo(user, "engineering.machinery.create") ? (
            <Link href="/engineering/machinery/new" className={buttonClasses()}>
              <Plus className="h-4 w-4" aria-hidden />
              {t.engineering.machines.new}
            </Link>
          ) : null
        }
      />

      <form method="get" className="card print-hidden flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
        <Select
          name="status"
          defaultValue={statusParam ?? ""}
          className="sm:w-56"
          aria-label={t.engineering.machines.filterStatus}
        >
          <option value="">{t.engineering.machines.allStatuses}</option>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {t.engineering.machines.statuses[status]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/engineering/machinery" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {t.engineering.machines.totalMachines}
        </p>
      </form>

      <section className="card overflow-hidden">
        {machines.length === 0 ? (
          <EmptyState icon={Wrench} title={t.engineering.machines.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table>
                <thead>
                  <tr>
                    <Th>{t.engineering.machines.code}</Th>
                    <Th>{t.engineering.machines.name}</Th>
                    <Th>{t.engineering.machines.category}</Th>
                    <Th>{t.engineering.machines.location}</Th>
                    <Th>{t.engineering.machines.status}</Th>
                    <Th align="right" className="print-hidden">{t.common.actions}</Th>
                  </tr>
                </thead>
                <tbody>
                  {machines.map((machine) => (
                    <Tr key={machine.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        {machineNumber(machine.seq)}
                      </Td>
                      <Td>
                        <Link
                          href={`/engineering/machinery/${machine.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {machine.name}
                        </Link>
                        {machine.commissionedAt ? (
                          <p className="mt-0.5 text-[11px] text-muted">
                            {formatDay(machine.commissionedAt, localeKey)}
                          </p>
                        ) : null}
                      </Td>
                      <Td className="text-muted">{t.engineering.machines.categories[machine.category]}</Td>
                      <Td className="text-muted">{machine.location ?? "—"}</Td>
                      <Td>
                        <StatusBadge
                          status={machineStatusKey(machine.status)}
                          label={t.engineering.machines.statuses[machine.status]}
                        />
                      </Td>
                      <Td align="right" className="print-hidden">
                        <Link
                          href={`/engineering/machinery/${machine.id}`}
                          className="text-[12.5px] font-semibold text-orange-700 underline-offset-4 hover:underline"
                        >
                          {t.engineering.machines.view}
                        </Link>
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {machines.map((machine) => (
                <li key={machine.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/engineering/machinery/${machine.id}`}
                        className="truncate text-[13.5px] font-semibold text-navy"
                      >
                        {machine.name}
                      </Link>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">{machineNumber(machine.seq)}</p>
                    </div>
                    <StatusBadge
                      status={machineStatusKey(machine.status)}
                      label={t.engineering.machines.statuses[machine.status]}
                    />
                  </div>
                  <p className="mt-2 text-[11.5px] text-muted">
                    {t.engineering.machines.categories[machine.category]}
                    {machine.location ? ` · ${machine.location}` : ""}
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
            basePath="/engineering/machinery"
            params={{ status: statusParam ?? "", page: String(page) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        ) : null}
      </section>
    </div>
  );
}
