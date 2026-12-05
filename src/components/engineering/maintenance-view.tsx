"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ClipboardList, Plus } from "lucide-react";
import type { Dictionary } from "@/i18n";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { Badge, StatusBadge, type BadgeTone } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { FlashToast } from "@/components/ui/flash-toast";
import { buttonClasses } from "@/components/ui/button";
import { formatDay } from "@/lib/hr/format";
import { engineeringStatusKey, workOrderNumber } from "@/lib/engineering/format";
import { desktopBridge } from "@/lib/desktop/bridge";

const STATUSES = ["REQUESTED", "APPROVED", "IN_PROGRESS", "COMPLETED", "CANCELLED"] as const;
const PAGE_SIZE = 15;

const priorityTones: Record<string, BadgeTone> = {
  LOW: "neutral",
  MEDIUM: "info",
  HIGH: "warning",
  CRITICAL: "danger",
};

export type WorkOrderRow = {
  id: string;
  seq: number | null;
  machineCode: string;
  title: string;
  priority: string;
  createdAt: string;
  requestedByName: string | null;
  status: string;
};

export type WorkOrderFilterState = {
  status: string;
  page: number;
};

type LocalRow = Record<string, unknown>;

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function toDateString(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString();
  return null;
}

function buildLocalRows(orders: LocalRow[], machines: LocalRow[]): WorkOrderRow[] {
  const machinesById = new Map(machines.map((row) => [asString(row.id), row]));
  return orders.map((row) => {
    const machine = machinesById.get(asString(row.machineId));
    return {
      id: asString(row.id),
      seq: typeof row.seq === "number" ? row.seq : null,
      machineCode: asString(machine?.code) || "—",
      title: asString(row.title),
      priority: asString(row.priority) || "MEDIUM",
      createdAt: toDateString(row.createdAt) ?? "",
      // User rows are deliberately excluded from the snapshot, so another
      // user's name cannot be resolved offline.
      requestedByName: null,
      status: asString(row.status) || "REQUESTED",
    };
  });
}

export function applyWorkOrderFilters(
  rows: WorkOrderRow[],
  filters: WorkOrderFilterState,
): WorkOrderRow[] {
  return rows
    .filter((row) => !filters.status || row.status === filters.status)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function MaintenanceView({
  t,
  locale,
  initialOrders,
  initialTotal,
  initialPage,
  initialFilters,
  canCreate,
  printMode,
  savedMessage,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialOrders: WorkOrderRow[];
  initialTotal: number;
  initialPage: number;
  initialFilters: WorkOrderFilterState;
  canCreate: boolean;
  printMode: boolean;
  savedMessage?: string | null;
}) {
  const [filters, setFilters] = useState<WorkOrderFilterState>(initialFilters);
  const [rows, setRows] = useState(initialOrders);
  const [local, setLocal] = useState(false);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    // An empty local mirror (a profile whose snapshot has not arrived yet) must
    // not replace the server's records with an empty register, so the page keeps
    // the server rows and looks again until the mirror fills.
    const keepServerRows = initialTotal > 0 || initialOrders.length > 0;
    let cancelled = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      try {
        const [orders, machines] = await Promise.all([
          bridge.listRecords({ resource: "MaintenanceWorkOrder", limit: 5000 }),
          bridge.listRecords({ resource: "Machine", limit: 500 }),
        ]);
        if (cancelled) return;
        if (orders.length === 0 && keepServerRows) {
          attempts += 1;
          if (attempts < 100) timer = setTimeout(() => void load(), 3000);
          return;
        }
        setRows(buildLocalRows(orders, machines));
        setLocal(true);
      } catch {
        // The server-rendered data remains visible if the local profile is closed.
      }
    };

    void load();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [initialOrders, initialTotal]);

  const filtered = useMemo(
    () => (local ? applyWorkOrderFilters(rows, filters) : rows),
    [rows, filters, local],
  );
  const total = local ? filtered.length : initialTotal;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = local ? Math.min(filters.page, totalPages) : initialPage;
  const pageRows = local ? filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) : rows;
  const statusParam = filters.status;

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      {savedMessage ? <FlashToast>{savedMessage}</FlashToast> : null}
      <ReportPageHeader
        eyebrow={t.engineering.eyebrow}
        title={t.engineering.maintenance.title}
        printTitle={t.engineering.maintenance.title}
        printLabel={t.common.print}
        printFilters={
          statusParam
            ? [
                `${t.engineering.maintenance.filterStatus}: ${
                  t.engineering.maintenance.statuses[
                    statusParam as keyof typeof t.engineering.maintenance.statuses
                  ]
                }`,
              ]
            : []
        }
        description={t.engineering.maintenance.body}
        backHref="/engineering"
        backLabel={t.engineering.back}
        actions={
          canCreate ? (
            <Link href="/engineering/maintenance/new" className={buttonClasses()}>
              <Plus className="h-4 w-4" aria-hidden />
              {t.engineering.maintenance.new}
            </Link>
          ) : null
        }
      />

      <form
        method="get"
        className="card print-hidden flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5"
        onSubmit={(event) => {
          if (!local) return;
          event.preventDefault();
          setFilters((current) => ({ ...current, page: 1 }));
        }}
      >
        <Select
          name="status"
          defaultValue={statusParam}
          className="sm:w-56"
          aria-label={t.engineering.maintenance.filterStatus}
          onChange={(event) => {
            if (!local) return;
            setFilters({ status: event.currentTarget.value, page: 1 });
          }}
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
        {pageRows.length === 0 ? (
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
                  {pageRows.map((order) => (
                    <Tr key={order.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link
                          href={`/engineering/maintenance/${order.id}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {order.seq !== null ? workOrderNumber(order.seq) : "—"}
                        </Link>
                      </Td>
                      <Td className="text-muted">{order.machineCode}</Td>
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
                          {t.engineering.maintenance.priorities[
                            order.priority as keyof typeof t.engineering.maintenance.priorities
                          ] ?? order.priority}
                        </Badge>
                      </Td>
                      <Td className="whitespace-nowrap text-muted">
                        {order.createdAt ? formatDay(order.createdAt, localeKey) : "—"}
                      </Td>
                      <Td className="text-muted">{order.requestedByName ?? "—"}</Td>
                      <Td>
                        <StatusBadge
                          status={engineeringStatusKey(order.status)}
                          label={
                            t.engineering.maintenance.statuses[
                              order.status as keyof typeof t.engineering.maintenance.statuses
                            ] ?? order.status
                          }
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {pageRows.map((order) => (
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
                        {order.machineCode} · {order.seq !== null ? workOrderNumber(order.seq) : "—"}
                      </p>
                    </div>
                    <StatusBadge
                      status={engineeringStatusKey(order.status)}
                      label={
                        t.engineering.maintenance.statuses[
                          order.status as keyof typeof t.engineering.maintenance.statuses
                        ] ?? order.status
                      }
                    />
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <Badge tone={priorityTones[order.priority] ?? "neutral"} dot>
                      {t.engineering.maintenance.priorities[
                        order.priority as keyof typeof t.engineering.maintenance.priorities
                      ] ?? order.priority}
                    </Badge>
                    <span className="text-[11.5px] text-muted">{order.requestedByName ?? "—"}</span>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}

        {printMode ? null : local ? (
          totalPages > 1 ? (
            <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-3.5">
              <button
                type="button"
                className={buttonClasses({ variant: "secondary", size: "sm" })}
                disabled={page <= 1}
                onClick={() => setFilters((current) => ({ ...current, page: Math.max(1, page - 1) }))}
              >
                {t.common.previous}
              </button>
              <span className="text-[12px] text-muted">
                {page} / {totalPages}
              </span>
              <button
                type="button"
                className={buttonClasses({ variant: "secondary", size: "sm" })}
                disabled={page >= totalPages}
                onClick={() =>
                  setFilters((current) => ({ ...current, page: Math.min(totalPages, page + 1) }))
                }
              >
                {t.common.next}
              </button>
            </div>
          ) : null
        ) : (
          <Pagination
            page={page}
            totalPages={totalPages}
            basePath="/engineering/maintenance"
            params={{ status: statusParam, page: String(page) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        )}
      </section>
    </div>
  );
}
