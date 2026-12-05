"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CalendarPlus, CalendarRange, Inbox } from "lucide-react";
import type { Dictionary } from "@/i18n";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { FlashToast } from "@/components/ui/flash-toast";
import { useToast } from "@/components/ui/toast";
import { LeaveDecisionForm } from "@/components/hr/leave-decision";
import { buttonClasses } from "@/components/ui/button";
import { formatDay, hrStatusKey, leaveNumber } from "@/lib/hr/format";
import { desktopBridge } from "@/lib/desktop/bridge";

export type LeaveRequestListRow = {
  id: string;
  seq: number | null;
  employeeId: string;
  employeeName: string;
  departmentName: string;
  departmentNameSw: string;
  type: string;
  startDate: string;
  endDate: string;
  days: number;
  reason: string | null;
  status: string;
  requestedById: string;
  requestedByName: string | null;
  submittedAt: string | null;
  createdAt: string;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
};

const PAGE_SIZE = 12;

type LeaveStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function nullableString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function dateString(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString();
  return null;
}

export function LeaveRequestsView({
  t,
  locale,
  initialRequests,
  initialTotal,
  initialPending,
  initialPage,
  initialStatus,
  print,
  canApprove,
  canRequest,
  canWorkflows,
  canBypassMakerChecker,
  currentUserId,
  currentUserName,
  savedMessage,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialRequests: LeaveRequestListRow[];
  initialTotal: number;
  initialPending: LeaveRequestListRow[];
  initialPage: number;
  initialStatus: "" | LeaveStatus;
  print: boolean;
  canApprove: boolean;
  canRequest: boolean;
  canWorkflows: boolean;
  canBypassMakerChecker: boolean;
  currentUserId: string;
  currentUserName: string;
  savedMessage: string | null;
}) {
  const x = t.management.leave;
  const { toast } = useToast();
  const [rows, setRows] = useState(initialRequests);
  const [pendingRows, setPendingRows] = useState(initialPending);
  const [local, setLocal] = useState(false);
  const [status, setStatus] = useState<"" | LeaveStatus>(initialStatus);
  const [page, setPage] = useState(initialPage);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const attemptRef = useRef(0);

  const reload = useCallback(async () => {
    const bridge = desktopBridge();
    if (!bridge) return;
    try {
      const [requests, employees, departments, users] = await Promise.all([
        bridge.listRecords({ resource: "LeaveRequest", limit: 5000 }),
        bridge.listRecords({ resource: "Employee", limit: 5000 }),
        bridge.listRecords({ resource: "Department", limit: 500 }),
        bridge.listRecords({ resource: "User", limit: 2000 }),
      ]);
      const employeesById = new Map(employees.map((row) => [asString(row.id), row]));
      const departmentsById = new Map(departments.map((row) => [asString(row.id), row]));
      const usersById = new Map(users.map((row) => [asString(row.id), row]));
      const userName = (id: unknown) => nullableString(usersById.get(asString(id))?.fullName);
      const mapped: LeaveRequestListRow[] = requests.map((row) => {
        const employee = employeesById.get(asString(row.employeeId));
        const department = departmentsById.get(asString(row.departmentId));
        const requestedById = asString(row.requestedById);
        return {
          id: asString(row.id),
          seq: typeof row.seq === "number" ? row.seq : null,
          employeeId: asString(row.employeeId),
          employeeName: asString(employee?.fullName) || "—",
          departmentName: asString(department?.name) || "—",
          departmentNameSw: asString(department?.nameSw) || asString(department?.name) || "—",
          type: asString(row.type) || "ANNUAL",
          startDate: dateString(row.startDate) ?? "",
          endDate: dateString(row.endDate) ?? "",
          days: typeof row.days === "number" ? row.days : Number(row.days ?? 0),
          reason: nullableString(row.reason),
          status: asString(row.status) || "PENDING",
          requestedById,
          requestedByName:
            userName(requestedById) ?? (requestedById === currentUserId ? currentUserName : null),
          submittedAt: dateString(row.submittedAt),
          createdAt: dateString(row.createdAt) ?? "",
          // The server names the reviewer from the included user, so read the
          // same name from the mirrored users instead of dropping it offline.
          decidedByName: userName(row.decidedById),
          decidedAt: dateString(row.decidedAt),
          decisionNote: nullableString(row.decisionNote),
        };
      });
      // The mirror fills after the page renders. Replacing the server rows with
      // an empty mirror showed "no requests" for a register that has requests.
      if (mapped.length === 0 && initialTotal > 0 && attemptRef.current < 100) {
        attemptRef.current += 1;
        return;
      }
      mapped.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      setRows(mapped);
      setPendingRows(
        mapped
          .filter((row) => row.status === "PENDING")
          .sort((a, b) => a.startDate.localeCompare(b.startDate))
          .slice(0, 12),
      );
      setLocal(true);
    } catch {
      // Keep the server-rendered data when no local profile is open.
    }
  }, [currentUserId, currentUserName, initialTotal]);

  useEffect(() => {
    void reload();
    const bridge = desktopBridge();
    if (!bridge) return;
    const retry =
      !local && initialTotal > 0
        ? window.setInterval(() => void reload(), 3000)
        : null;
    const approval = canApprove ? window.setInterval(() => void reload(), 8000) : null;
    return () => {
      if (retry) window.clearInterval(retry);
      if (approval) window.clearInterval(approval);
    };
  }, [reload, canApprove, local, initialTotal]);

  const filtered = useMemo(
    () => (local && status ? rows.filter((row) => row.status === status) : rows),
    [rows, status, local],
  );
  const total = local ? filtered.length : initialTotal;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = local ? Math.min(page, totalPages) : initialPage;
  const pageRows = local
    ? print
      ? filtered
      : filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
    : rows;
  const pending = local ? pendingRows : initialPending;
  const filterLabels = local && status ? [`${x.status}: ${x.leaveStatuses[status]}`] : [];

  function formatSubmittedAt(value: string | null) {
    return value
      ? new Intl.DateTimeFormat(localeKey, {
          dateStyle: "medium",
          timeStyle: "short",
          timeZone: "Africa/Dar_es_Salaam",
        }).format(new Date(value))
      : "—";
  }

  const requestHistory = (request: LeaveRequestListRow) => (
    <details open={print} className="text-[11px] text-muted">
      <summary className="cursor-pointer font-medium text-navy">{x.history}</summary>
      <div className="mt-2 space-y-1.5 border-l border-line pl-3">
        <p>
          {x.submittedAt}: {formatSubmittedAt(request.submittedAt ?? request.createdAt)} ·{" "}
          {request.requestedByName ?? "—"}
        </p>
        <p>{x.status}: {x.leaveStatuses[request.status as keyof typeof x.leaveStatuses] ?? request.status}</p>
        {request.decidedAt ? (
          <p>{x.reviewer}: {request.decidedByName ?? "—"} · {formatSubmittedAt(request.decidedAt)}</p>
        ) : null}
        {request.decisionNote ? <p>{x.decideNote}: {request.decisionNote}</p> : null}
      </div>
    </details>
  );

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPageHeader
        eyebrow={t.management.eyebrow}
        title={x.title}
        printTitle={x.title}
        printLabel={t.common.print}
        printFilters={filterLabels}
        description={x.body}
        actions={
          <>
            {canWorkflows ? (
              <Link href="/workflows/leave" className={buttonClasses({ variant: "secondary" })}>
                <CalendarRange className="h-4 w-4" aria-hidden />
                {x.myRequests}
              </Link>
            ) : null}
            {canRequest ? (
              <Link href="/management/leave/new" className={buttonClasses()}>
                <CalendarPlus className="h-4 w-4" aria-hidden />
                {x.new}
              </Link>
            ) : null}
          </>
        }
      />

      {savedMessage ? <FlashToast>{savedMessage}</FlashToast> : null}

      {canApprove && pending.length > 0 ? (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Inbox className="h-4 w-4 text-orange-600" aria-hidden />
            <h2 className="section-title">{x.pending}</h2>
            <Badge tone="warning" dot>
              {pending.length}
            </Badge>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            {pending.map((request) => (
              <article key={request.id} className="card p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-semibold text-navy">{request.employeeName}</p>
                    <p className="mt-0.5 text-[11.5px] text-muted">
                      {t.management.leaveTypes[request.type as keyof typeof t.management.leaveTypes] ?? request.type} ·{" "}
                      {request.seq === null ? "—" : leaveNumber(request.seq, request.startDate)}
                    </p>
                  </div>
                  <StatusBadge
                    status={hrStatusKey(request.status)}
                    label={x.leaveStatuses[request.status as keyof typeof x.leaveStatuses] ?? request.status}
                  />
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg bg-canvas/70 p-3 text-[12px]">
                  <p>
                    <span className="block text-[10.5px] uppercase tracking-wide text-muted">{x.period}</span>
                    <span className="font-medium text-ink">
                      {formatDay(request.startDate, localeKey)} – {formatDay(request.endDate, localeKey)}
                    </span>
                  </p>
                  <p>
                    <span className="block text-[10.5px] uppercase tracking-wide text-muted">{x.days}</span>
                    <span className="font-medium text-ink">{request.days}</span>
                  </p>
                  <p className="col-span-2">
                    <span className="block text-[10.5px] uppercase tracking-wide text-muted">{x.reason}</span>
                    <span className="text-ink">{request.reason || "—"}</span>
                  </p>
                  <p className="col-span-2 text-[11px] text-muted">
                    {x.tableDepartment}: {locale === "sw" ? request.departmentNameSw : request.departmentName}
                  </p>
                  <p className="col-span-2 text-[11px] text-muted">
                    {x.tableRequested}: {request.requestedByName ?? "—"} · {x.submittedAt}:{" "}
                    {formatSubmittedAt(request.submittedAt ?? request.createdAt)}
                  </p>
                </div>
                <div className="mt-4 border-t border-line pt-3">
                  {request.requestedById === currentUserId && !canBypassMakerChecker ? (
                    <p role="alert" className="text-[12px] font-medium text-danger">
                      {t.management.validation.sameApprover}
                    </p>
                  ) : (
                    <LeaveDecisionForm
                      t={t}
                      requestId={request.id}
                      onDecided={() => {
                        // A queued decision used to leave the card unchanged and
                        // silent; confirm it the way every other register does.
                        toast("success", x.decided);
                        void reload();
                      }}
                    />
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      <form
        method="get"
        className="print-hidden card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5"
        onSubmit={(event) => {
          if (!local) return;
          event.preventDefault();
          setPage(1);
        }}
      >
        <Select
          name="status"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as "" | LeaveStatus);
            setPage(1);
          }}
          className="sm:w-56"
          aria-label={x.status}
        >
          <option value="">{t.management.fields.allStatuses}</option>
          <option value="PENDING">{x.leaveStatuses.PENDING}</option>
          <option value="APPROVED">{x.leaveStatuses.APPROVED}</option>
          <option value="REJECTED">{x.leaveStatuses.REJECTED}</option>
          <option value="CANCELLED">{x.leaveStatuses.CANCELLED}</option>
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/management/leave" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">{x.daysHint}</p>
      </form>

      <section className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <p className="text-[12.5px] text-muted">
            <span className="font-semibold text-navy">{total}</span> {x.title}
          </p>
          <CalendarRange className="h-4 w-4 text-muted" aria-hidden />
        </div>

        {pageRows.length === 0 ? (
          <EmptyState icon={CalendarRange} title={x.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table>
                <thead>
                  <tr>
                    <Th>{x.requestNumber}</Th>
                    <Th>{x.employee}</Th>
                    <Th>{x.tableDepartment}</Th>
                    <Th>{x.type}</Th>
                    <Th>{x.period}</Th>
                    <Th>{x.days}</Th>
                    <Th>{x.tableRequested}</Th>
                    <Th>{x.submittedAt}</Th>
                    <Th>{x.reason}</Th>
                    <Th>{x.status}</Th>
                    <Th>{x.decideNote}</Th>
                    <Th>{x.history}</Th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((request) => (
                    <Tr key={request.id}>
                      <Td className="font-mono text-[11px] text-muted">
                        {request.seq === null ? "—" : leaveNumber(request.seq, request.startDate)}
                      </Td>
                      <Td>
                        <Link
                          href={`/management/employees/${request.employeeId}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {request.employeeName}
                        </Link>
                      </Td>
                      <Td>{locale === "sw" ? request.departmentNameSw : request.departmentName}</Td>
                      <Td>{t.management.leaveTypes[request.type as keyof typeof t.management.leaveTypes] ?? request.type}</Td>
                      <Td className="whitespace-nowrap text-muted">
                        {formatDay(request.startDate, localeKey)} – {formatDay(request.endDate, localeKey)}
                      </Td>
                      <Td>{request.days}</Td>
                      <Td className="text-muted">{request.requestedByName ?? "—"}</Td>
                      <Td className="whitespace-nowrap text-muted">
                        {formatSubmittedAt(request.submittedAt ?? request.createdAt)}
                      </Td>
                      <Td className="max-w-[220px] text-muted">{request.reason || "—"}</Td>
                      <Td>
                        <StatusBadge
                          status={hrStatusKey(request.status)}
                          label={x.leaveStatuses[request.status as keyof typeof x.leaveStatuses] ?? request.status}
                        />
                      </Td>
                      <Td className="max-w-[220px] text-muted">
                        {request.decisionNote || "—"}
                        {request.decidedByName ? (
                          <span className="block text-[10.5px]">{x.reviewer}: {request.decidedByName}</span>
                        ) : null}
                      </Td>
                      <Td>{requestHistory(request)}</Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {pageRows.map((request) => (
                <li key={request.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-semibold text-navy">{request.employeeName}</p>
                      <p className="mt-0.5 text-[11.5px] text-muted">
                        {t.management.leaveTypes[request.type as keyof typeof t.management.leaveTypes] ?? request.type} ·{" "}
                        {request.days} {x.days.toLowerCase()}
                      </p>
                    </div>
                    <StatusBadge
                      status={hrStatusKey(request.status)}
                      label={x.leaveStatuses[request.status as keyof typeof x.leaveStatuses] ?? request.status}
                    />
                  </div>
                  <p className="mt-2 text-[11.5px] text-muted">
                    {formatDay(request.startDate, localeKey)} – {formatDay(request.endDate, localeKey)}
                  </p>
                  <p className="mt-2 text-[11.5px] text-muted">
                    {x.tableDepartment}: {locale === "sw" ? request.departmentNameSw : request.departmentName}
                  </p>
                  <p className="mt-1 text-[11.5px] text-muted">
                    {x.tableRequested}: {request.requestedByName ?? "—"} · {x.submittedAt}:{" "}
                    {formatSubmittedAt(request.submittedAt ?? request.createdAt)}
                  </p>
                  {request.reason ? <p className="mt-2 text-[11.5px] text-muted">{x.reason}: {request.reason}</p> : null}
                  {request.decisionNote ? (
                    <p className="mt-2 text-[11.5px] text-muted">{x.decideNote}: {request.decisionNote}</p>
                  ) : null}
                  <div className="mt-2">{requestHistory(request)}</div>
                </li>
              ))}
            </ul>
          </>
        )}

        {!print ? (
          local ? (
            totalPages > 1 ? (
              <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-3.5">
                <button
                  type="button"
                  className={buttonClasses({ variant: "secondary", size: "sm" })}
                  disabled={currentPage <= 1}
                  onClick={() => setPage(Math.max(1, currentPage - 1))}
                >
                  {t.common.previous}
                </button>
                <span className="text-[12px] text-muted">
                  {currentPage} / {totalPages}
                </span>
                <button
                  type="button"
                  className={buttonClasses({ variant: "secondary", size: "sm" })}
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
                >
                  {t.common.next}
                </button>
              </div>
            ) : null
          ) : (
            <Pagination
              page={currentPage}
              totalPages={totalPages}
              basePath="/management/leave"
              params={{ status, page: String(currentPage) }}
              previousLabel={t.common.previous}
              nextLabel={t.common.next}
            />
          )
        ) : null}
      </section>
    </div>
  );
}
