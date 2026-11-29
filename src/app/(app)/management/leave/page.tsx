import type { Metadata } from "next";
import Link from "next/link";
import { CalendarPlus, CalendarRange, Inbox } from "lucide-react";
import type { Prisma } from "@prisma/client";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { FlashToast } from "@/components/ui/flash-toast";
import { LeaveDecisionForm } from "@/components/hr/leave-decision";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertDepartmentAccess, assertPageAccess, canBypassMakerChecker, canDo, canUseEmployeeWorkflows } from "@/lib/hr/access";
import { formatDay, hrStatusKey, leaveNumber } from "@/lib/hr/format";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.leave.title };
}

const PAGE_SIZE = 12;

function formatSubmittedAt(value: Date | null, locale: string) {
  return value
    ? new Intl.DateTimeFormat(locale, {
        dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Dar_es_Salaam",
      }).format(value)
    : "—";
}

export default async function LeaveRequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; saved?: string; updated?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertDepartmentAccess(user, "management");
  assertPageAccess(user, ["management.leave.view"]);

  const statusParam = ["PENDING", "APPROVED", "REJECTED", "CANCELLED"].includes(params.status ?? "")
    ? params.status!
    : "";
  const requestedPage = Number(params.page);
  const page = Number.isSafeInteger(requestedPage) && requestedPage >= 1 ? requestedPage : 1;
  const print = params.print === "1";
  const canApprove = canDo(user, "management.leave.approve");
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  const where: Prisma.LeaveRequestWhereInput = {};
  if (["PENDING", "APPROVED", "REJECTED", "CANCELLED"].includes(statusParam)) {
    where.status = statusParam as "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  }

  const [requests, total, pending] = await Promise.all([
    prisma.leaveRequest.findMany({
      where,
      include: {
        employee: true,
        department: { select: { name: true, nameSw: true } },
        requestedBy: { select: { fullName: true } },
        decidedBy: { select: { fullName: true } },
      },
      orderBy: [{ createdAt: "desc" }],
      skip: print ? 0 : (page - 1) * PAGE_SIZE,
      take: print ? undefined : PAGE_SIZE,
    }),
    prisma.leaveRequest.count({ where }),
    canApprove && !print
      ? prisma.leaveRequest.findMany({
          where: { status: "PENDING" },
          include: {
            employee: true,
            department: { select: { name: true, nameSw: true } },
            requestedBy: { select: { fullName: true } },
          },
          orderBy: [{ startDate: "asc" }],
          take: 12,
        })
      : Promise.resolve([]),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filterLabels = statusParam
    ? [`${t.management.leave.status}: ${t.management.leave.leaveStatuses[statusParam as "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED"]}`]
    : [];

  const requestHistory = (request: (typeof requests)[number]) => (
    <details open={print} className="text-[11px] text-muted">
      <summary className="cursor-pointer font-medium text-navy">{t.management.leave.history}</summary>
      <div className="mt-2 space-y-1.5 border-l border-line pl-3">
        <p>{t.management.leave.submittedAt}: {formatSubmittedAt(request.submittedAt ?? request.createdAt, localeKey)} · {request.requestedBy.fullName}</p>
        <p>{t.management.leave.status}: {t.management.leave.leaveStatuses[request.status]}</p>
        {request.decidedAt ? (
          <p>{t.management.leave.reviewer}: {request.decidedBy?.fullName ?? "—"} · {formatSubmittedAt(request.decidedAt, localeKey)}</p>
        ) : null}
        {request.decisionNote ? <p>{t.management.leave.decideNote}: {request.decisionNote}</p> : null}
      </div>
    </details>
  );

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPageHeader
        eyebrow={t.management.eyebrow}
        title={t.management.leave.title}
        printTitle={t.management.leave.title}
        printLabel={t.common.print}
        printFilters={filterLabels}
        description={t.management.leave.body}
        actions={
          <>
            {canUseEmployeeWorkflows(user) ? (
              <Link href="/workflows/leave" className={buttonClasses({ variant: "secondary" })}>
                <CalendarRange className="h-4 w-4" aria-hidden />
                {t.management.leave.myRequests}
              </Link>
            ) : null}
            {canDo(user, "management.leave.request") ? (
              <Link href="/management/leave/new" className={buttonClasses()}>
                <CalendarPlus className="h-4 w-4" aria-hidden />
                {t.management.leave.new}
              </Link>
            ) : null}
          </>
        }
      />

      {params.saved === "requested" ? <FlashToast>{t.management.leave.requestSaved}</FlashToast> : null}
      {params.updated ? <FlashToast>{t.management.leave.decided}</FlashToast> : null}

      {canApprove && pending.length > 0 ? (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Inbox className="h-4 w-4 text-orange-600" aria-hidden />
            <h2 className="section-title">{t.management.leave.pending}</h2>
            <Badge tone="warning" dot>
              {pending.length}
            </Badge>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            {pending.map((request) => (
              <article key={request.id} className="card p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-semibold text-navy">{request.employee.fullName}</p>
                    <p className="mt-0.5 text-[11.5px] text-muted">
                      {t.management.leaveTypes[request.type]} · {leaveNumber(request.seq, request.startDate)}
                    </p>
                  </div>
                  <StatusBadge status={hrStatusKey(request.status)} label={t.management.leave.leaveStatuses[request.status]} />
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg bg-canvas/70 p-3 text-[12px]">
                  <p>
                    <span className="block text-[10.5px] uppercase tracking-wide text-muted">
                      {t.management.leave.period}
                    </span>
                    <span className="font-medium text-ink">
                      {formatDay(request.startDate, localeKey)} – {formatDay(request.endDate, localeKey)}
                    </span>
                  </p>
                  <p>
                    <span className="block text-[10.5px] uppercase tracking-wide text-muted">
                      {t.management.leave.days}
                    </span>
                    <span className="font-medium text-ink">{request.days}</span>
                  </p>
                  <p className="col-span-2">
                    <span className="block text-[10.5px] uppercase tracking-wide text-muted">
                      {t.management.leave.reason}
                    </span>
                    <span className="text-ink">{request.reason || "—"}</span>
                  </p>
                  <p className="col-span-2 text-[11px] text-muted">
                    {t.management.leave.tableDepartment}: {locale === "sw" ? request.department.nameSw : request.department.name}
                  </p>
                  <p className="col-span-2 text-[11px] text-muted">
                    {t.management.leave.tableRequested}: {request.requestedBy.fullName} · {t.management.leave.submittedAt}: {formatSubmittedAt(request.submittedAt ?? request.createdAt, localeKey)}
                  </p>
                </div>
                <div className="mt-4 border-t border-line pt-3">
                  {request.requestedById === user.id && !canBypassMakerChecker(user) ? (
                    <p role="alert" className="text-[12px] font-medium text-danger">
                      {t.management.validation.sameApprover}
                    </p>
                  ) : (
                    <LeaveDecisionForm t={t} requestId={request.id} />
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      <form method="get" className="print-hidden card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
        <Select name="status" defaultValue={statusParam} className="sm:w-56" aria-label={t.management.leave.status}>
          <option value="">{t.management.fields.allStatuses}</option>
          <option value="PENDING">{t.management.leave.leaveStatuses.PENDING}</option>
          <option value="APPROVED">{t.management.leave.leaveStatuses.APPROVED}</option>
          <option value="REJECTED">{t.management.leave.leaveStatuses.REJECTED}</option>
          <option value="CANCELLED">{t.management.leave.leaveStatuses.CANCELLED}</option>
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/management/leave" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">{t.management.leave.daysHint}</p>
      </form>

      <section className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <p className="text-[12.5px] text-muted">
            <span className="font-semibold text-navy">{total}</span> {t.management.leave.title}
          </p>
          <CalendarRange className="h-4 w-4 text-muted" aria-hidden />
        </div>

        {requests.length === 0 ? (
          <EmptyState icon={CalendarRange} title={t.management.leave.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table>
                <thead>
                  <tr>
                    <Th>{t.management.leave.requestNumber}</Th>
                    <Th>{t.management.leave.employee}</Th>
                    <Th>{t.management.leave.tableDepartment}</Th>
                    <Th>{t.management.leave.type}</Th>
                    <Th>{t.management.leave.period}</Th>
                    <Th>{t.management.leave.days}</Th>
                    <Th>{t.management.leave.tableRequested}</Th>
                    <Th>{t.management.leave.submittedAt}</Th>
                    <Th>{t.management.leave.reason}</Th>
                    <Th>{t.management.leave.status}</Th>
                    <Th>{t.management.leave.decideNote}</Th>
                    <Th>{t.management.leave.history}</Th>
                  </tr>
                </thead>
                <tbody>
                  {requests.map((request) => (
                    <Tr key={request.id}>
                      <Td className="font-mono text-[11px] text-muted">
                        {leaveNumber(request.seq, request.startDate)}
                      </Td>
                      <Td>
                        <Link
                          href={`/management/employees/${request.employeeId}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {request.employee.fullName}
                        </Link>
                      </Td>
                      <Td>{locale === "sw" ? request.department.nameSw : request.department.name}</Td>
                      <Td>{t.management.leaveTypes[request.type]}</Td>
                      <Td className="whitespace-nowrap text-muted">
                        {formatDay(request.startDate, localeKey)} – {formatDay(request.endDate, localeKey)}
                      </Td>
                      <Td>{request.days}</Td>
                      <Td className="text-muted">{request.requestedBy.fullName}</Td>
                      <Td className="whitespace-nowrap text-muted">{formatSubmittedAt(request.submittedAt ?? request.createdAt, localeKey)}</Td>
                      <Td className="max-w-[220px] text-muted">{request.reason || "—"}</Td>
                      <Td>
                        <StatusBadge status={hrStatusKey(request.status)} label={t.management.leave.leaveStatuses[request.status]} />
                      </Td>
                      <Td className="max-w-[220px] text-muted">
                        {request.decisionNote || "—"}
                        {request.decidedBy ? <span className="block text-[10.5px]">{t.management.leave.reviewer}: {request.decidedBy.fullName}</span> : null}
                      </Td>
                      <Td>{requestHistory(request)}</Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {requests.map((request) => (
                <li key={request.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-semibold text-navy">{request.employee.fullName}</p>
                      <p className="mt-0.5 text-[11.5px] text-muted">
                        {t.management.leaveTypes[request.type]} · {request.days} {t.management.leave.days.toLowerCase()}
                      </p>
                    </div>
                    <StatusBadge status={hrStatusKey(request.status)} label={t.management.leave.leaveStatuses[request.status]} />
                  </div>
                  <p className="mt-2 text-[11.5px] text-muted">
                    {formatDay(request.startDate, localeKey)} – {formatDay(request.endDate, localeKey)}
                  </p>
                  <p className="mt-2 text-[11.5px] text-muted">
                    {t.management.leave.tableDepartment}: {locale === "sw" ? request.department.nameSw : request.department.name}
                  </p>
                  <p className="mt-1 text-[11.5px] text-muted">
                    {t.management.leave.tableRequested}: {request.requestedBy.fullName} · {t.management.leave.submittedAt}: {formatSubmittedAt(request.submittedAt ?? request.createdAt, localeKey)}
                  </p>
                  {request.reason ? <p className="mt-2 text-[11.5px] text-muted">{t.management.leave.reason}: {request.reason}</p> : null}
                  {request.decisionNote ? <p className="mt-2 text-[11.5px] text-muted">{t.management.leave.decideNote}: {request.decisionNote}</p> : null}
                  <div className="mt-2">{requestHistory(request)}</div>
                </li>
              ))}
            </ul>
          </>
        )}

        {!print ? (
          <Pagination
            page={page}
            totalPages={totalPages}
            basePath="/management/leave"
            params={{ status: statusParam, page: String(page) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        ) : null}
      </section>
    </div>
  );
}
