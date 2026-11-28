import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { ClipboardList, Plus } from "lucide-react";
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
import { engineeringStatusKey, workOrderNumber } from "@/lib/engineering/format";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.engineering.maintenance.title };
}

const PAGE_SIZE = 15;
const STATUSES = ["REQUESTED", "APPROVED", "IN_PROGRESS", "COMPLETED", "CANCELLED"] as const;

const priorityTones: Record<string, BadgeTone> = {
  LOW: "neutral",
  MEDIUM: "info",
  HIGH: "warning",
  CRITICAL: "danger",
};

export default async function MaintenancePage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertPageAccess(user, ["engineering.maintenance.view"]);

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const page = Math.max(1, Number(params.page) || 1);
  const print = params.print === "1";
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  const where: Prisma.MaintenanceWorkOrderWhereInput = statusParam ? { status: statusParam } : {};

  const [orders, total] = await Promise.all([
    prisma.maintenanceWorkOrder.findMany({
      where,
      include: {
        machine: { select: { code: true } },
        requestedBy: { select: { fullName: true } },
      },
      orderBy: [{ createdAt: "desc" }],
      skip: print ? 0 : (page - 1) * PAGE_SIZE,
      take: print ? undefined : PAGE_SIZE,
    }),
    prisma.maintenanceWorkOrder.count({ where }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPageHeader
        eyebrow={t.engineering.eyebrow}
        title={t.engineering.maintenance.title}
        printTitle={t.engineering.maintenance.title}
        printLabel={t.common.print}
        printFilters={statusParam ? [`${t.engineering.maintenance.filterStatus}: ${t.engineering.maintenance.statuses[statusParam]}`] : []}
        description={t.engineering.maintenance.body}
        backHref="/engineering"
        backLabel={t.engineering.back}
        actions={
          canDo(user, "engineering.maintenance.create") ? (
            <Link href="/engineering/maintenance/new" className={buttonClasses()}>
              <Plus className="h-4 w-4" aria-hidden />
              {t.engineering.maintenance.new}
            </Link>
          ) : null
        }
      />

      <form method="get" className="card print-hidden flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
        <Select
          name="status"
          defaultValue={statusParam ?? ""}
          className="sm:w-56"
          aria-label={t.engineering.maintenance.filterStatus}
        >
          <option value="">{t.engineering.maintenance.allStatuses}</option>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {t.engineering.maintenance.statuses[status]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/engineering/maintenance" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {t.engineering.maintenance.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {orders.length === 0 ? (
          <EmptyState icon={ClipboardList} title={t.engineering.maintenance.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[860px]">
                <thead>
                  <tr>
                    <Th>{t.engineering.maintenance.number}</Th>
                    <Th>{t.engineering.maintenance.machine}</Th>
                    <Th>{t.engineering.maintenance.titleField}</Th>
                    <Th>{t.engineering.maintenance.priority}</Th>
                    <Th>{t.engineering.maintenance.createdLabel}</Th>
                    <Th>{t.engineering.maintenance.requestedBy}</Th>
                    <Th>{t.engineering.maintenance.filterStatus}</Th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((order) => (
                    <Tr key={order.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link
                          href={`/engineering/maintenance/${order.id}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {workOrderNumber(order.seq)}
                        </Link>
                      </Td>
                      <Td className="text-muted">{order.machine.code}</Td>
                      <Td>
                        <Link
                          href={`/engineering/maintenance/${order.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {order.title}
                        </Link>
                      </Td>
                      <Td>
                        <Badge tone={priorityTones[order.priority] ?? "neutral"} dot>
                          {t.engineering.maintenance.priorities[order.priority]}
                        </Badge>
                      </Td>
                      <Td className="whitespace-nowrap text-muted">{formatDay(order.createdAt, localeKey)}</Td>
                      <Td className="text-muted">{order.requestedBy.fullName}</Td>
                      <Td>
                        <StatusBadge
                          status={engineeringStatusKey(order.status)}
                          label={t.engineering.maintenance.statuses[order.status]}
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {orders.map((order) => (
                <li key={order.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/engineering/maintenance/${order.id}`}
                        className="truncate text-[13.5px] font-semibold text-navy"
                      >
                        {order.title}
                      </Link>
                      <p className="mt-0.5 text-[11.5px] text-muted">
                        {order.machine.code} · {workOrderNumber(order.seq)}
                      </p>
                    </div>
                    <StatusBadge
                      status={engineeringStatusKey(order.status)}
                      label={t.engineering.maintenance.statuses[order.status]}
                    />
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <Badge tone={priorityTones[order.priority] ?? "neutral"} dot>
                      {t.engineering.maintenance.priorities[order.priority]}
                    </Badge>
                    <span className="text-[11.5px] text-muted">{order.requestedBy.fullName}</span>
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
            basePath="/engineering/maintenance"
            params={{ status: statusParam ?? "", page: String(page) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        ) : null}
      </section>
    </div>
  );
}
