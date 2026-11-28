import type { Metadata } from "next";
import Link from "next/link";
import { Eye, HardHat, Plus, Search } from "lucide-react";
import type { Prisma } from "@prisma/client";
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
import { casualNumber, formatDay, formatTzs, hrStatusKey } from "@/lib/hr/format";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.casual.title };
}

const PAGE_SIZE = 12;

export default async function CasualWorkersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertPageAccess(user, ["management.casual_workers.view"]);

  const q = (params.q ?? "").trim();
  const status = params.status === "ALL" || params.status === "INACTIVE" ? params.status : "ACTIVE";
  const page = Math.max(1, Number(params.page) || 1);
  const print = params.print === "1";

  const seqMatch =
    /^ks[- ]?cw[- ]?0*(\d+)$/i.exec(q)?.[1] ?? (/^0*\d+$/.test(q) ? q.replace(/^0+/, "") : null);

  const where: Prisma.CasualWorkerWhereInput = {};
  if (status !== "ALL") where.status = status === "INACTIVE" ? "INACTIVE" : "ACTIVE";
  if (q) {
    where.OR = [
      { fullName: { contains: q, mode: "insensitive" } },
      { phone: { contains: q } },
      ...(seqMatch ? [{ seq: Number(seqMatch) }] : []),
    ];
  }

  const [workers, total] = await Promise.all([
    prisma.casualWorker.findMany({
      where,
      include: { department: true, _count: { select: { assignments: true } } },
      orderBy: [{ status: "asc" }, { fullName: "asc" }],
      skip: print ? 0 : (page - 1) * PAGE_SIZE,
      take: print ? undefined : PAGE_SIZE,
    }),
    prisma.casualWorker.count({ where }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const canCreate = canDo(user, "management.casual_workers.create");
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const filterLabels = [
    q ? `${t.management.fields.search}: ${q}` : "",
    `${t.management.fields.status}: ${status === "ALL" ? t.common.all : t.management.statuses[status]}`,
  ];

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <ReportPageHeader
        eyebrow={t.management.eyebrow}
        title={t.management.casual.title}
        printTitle={t.management.casual.title}
        printLabel={t.common.print}
        printFilters={filterLabels}
        description={t.management.casual.body}
        actions={
          canCreate ? (
            <Link href="/management/casual-workers/new" className={buttonClasses()}>
              <Plus className="h-4 w-4" aria-hidden />
              {t.management.casual.new}
            </Link>
          ) : null
        }
      />

      <form method="get" className="print-hidden card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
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
        <Select name="status" defaultValue={status} className="sm:w-48" aria-label={t.management.fields.status}>
          <option value="ACTIVE">{t.management.statuses.ACTIVE}</option>
          <option value="INACTIVE">{t.management.statuses.INACTIVE}</option>
          <option value="ALL">{t.common.all}</option>
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/management/casual-workers" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
      </form>

      <section className="card overflow-hidden">
        <div className="border-b border-line px-5 py-3.5">
          <p className="text-[12.5px] text-muted">
            <span className="font-semibold text-navy">{total}</span> {t.management.casual.title}
          </p>
        </div>

        {workers.length === 0 ? (
          <EmptyState icon={HardHat} title={t.management.casual.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table>
                <thead>
                  <tr>
                    <Th>{t.management.casual.number}</Th>
                    <Th>{t.management.fields.fullName}</Th>
                    <Th>{t.management.fields.department}</Th>
                    <Th align="right">{t.management.casual.dailyRate}</Th>
                    <Th>{t.management.fields.startDate}</Th>
                    <Th>{t.management.casual.totalAssignments}</Th>
                    <Th>{t.management.fields.status}</Th>
                    <Th align="right" className="print-hidden">{t.common.actions}</Th>
                  </tr>
                </thead>
                <tbody>
                  {workers.map((worker) => (
                    <Tr key={worker.id}>
                      <Td className="font-mono text-[11.5px] text-muted">{casualNumber(worker.seq)}</Td>
                      <Td>
                        <Link
                          href={`/management/casual-workers/${worker.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {worker.fullName}
                        </Link>
                        <span className="block text-[11px] text-muted">{worker.phone}</span>
                      </Td>
                      <Td>{locale === "sw" ? worker.department.nameSw : worker.department.name}</Td>
                      <Td align="right" className="whitespace-nowrap">
                        {formatTzs(worker.dailyRate)}
                      </Td>
                      <Td className="whitespace-nowrap text-muted">{formatDay(worker.startDate, localeKey)}</Td>
                      <Td>{worker._count.assignments}</Td>
                      <Td>
                        <StatusBadge status={hrStatusKey(worker.status)} label={t.management.statuses[worker.status]} />
                      </Td>
                      <Td align="right" className="print-hidden">
                        <Link
                          href={`/management/casual-workers/${worker.id}`}
                          className={buttonClasses({ variant: "ghost", size: "sm" })}
                        >
                          <Eye className="h-4 w-4" aria-hidden />
                          {t.management.casual.view}
                        </Link>
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {workers.map((worker) => (
                <li key={worker.id}>
                  <Link href={`/management/casual-workers/${worker.id}`} className="block px-5 py-4 hover:bg-canvas/50">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-[13.5px] font-semibold text-navy">{worker.fullName}</p>
                        <p className="mt-0.5 text-[11.5px] text-muted">
                          {casualNumber(worker.seq)} · {worker.phone}
                        </p>
                      </div>
                      <StatusBadge status={hrStatusKey(worker.status)} label={t.management.statuses[worker.status]} />
                    </div>
                    <p className="mt-2 text-[11.5px] text-muted">
                      {locale === "sw" ? worker.department.nameSw : worker.department.name} ·{" "}
                      {formatTzs(worker.dailyRate)}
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
            basePath="/management/casual-workers"
            params={{ q, status, page: String(page) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        ) : null}
      </section>
    </div>
  );
}
