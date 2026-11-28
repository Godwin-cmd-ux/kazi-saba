import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarPlus, CalendarRange } from "lucide-react";
import type { Prisma } from "@prisma/client";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { FlashToast } from "@/components/ui/flash-toast";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, authorizedEmployeeDepartmentCodes, canDo } from "@/lib/hr/access";
import { formatDay, hrStatusKey, leaveNumber } from "@/lib/hr/format";
import { buttonClasses } from "@/components/ui/button";

const PAGE_SIZE = 12;

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.leave.departmentTitle };
}

export default async function DepartmentLeaveRequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; saved?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(), requireUser(), searchParams,
  ]);
  assertPageAccess(user, ["workflows.leave.represent"]);
  const departmentCodes = authorizedEmployeeDepartmentCodes(user);
  if (departmentCodes.length === 0) notFound();

  const statusParam = ["PENDING", "APPROVED", "REJECTED", "CANCELLED"].includes(params.status ?? "")
    ? params.status!
    : "";
  const page = Math.max(1, Number(params.page) || 1);
  const print = params.print === "1";
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const where: Prisma.LeaveRequestWhereInput = {
    department: { code: { in: departmentCodes } },
  };
  if (statusParam) where.status = statusParam as "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";

  const [requests, total] = await Promise.all([
    prisma.leaveRequest.findMany({
      where,
      include: {
        employee: { select: { id: true, fullName: true } },
        department: { select: { code: true, name: true, nameSw: true } },
        requestedBy: { select: { fullName: true } },
        decidedBy: { select: { fullName: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: print ? 0 : (page - 1) * PAGE_SIZE,
      take: print ? undefined : PAGE_SIZE,
    }),
    prisma.leaveRequest.count({ where }),
  ]);

  const submittedAt = (value: Date | null) => value
    ? new Intl.DateTimeFormat(localeKey, {
        dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Dar_es_Salaam",
      }).format(value)
    : "—";

  const history = (request: (typeof requests)[number]) => (
    <details open={print} className="text-[11px] text-muted">
      <summary className="cursor-pointer font-medium text-navy">{t.management.leave.history}</summary>
      <div className="mt-2 space-y-1.5 border-l border-line pl-3">
        <p>{t.management.leave.submittedAt}: {submittedAt(request.submittedAt ?? request.createdAt)} · {request.requestedBy.fullName}</p>
        <p>{t.management.leave.status}: {t.management.leave.leaveStatuses[request.status]}</p>
        {request.decidedAt ? (
          <p>{t.management.leave.reviewer}: {request.decidedBy?.fullName ?? "—"} · {submittedAt(request.decidedAt)}</p>
        ) : null}
        {request.decisionNote ? <p>{t.management.leave.decideNote}: {request.decisionNote}</p> : null}
      </div>
    </details>
  );

  const filterLabels = statusParam
    ? [`${t.management.leave.status}: ${t.management.leave.leaveStatuses[statusParam as "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED"]}`]
    : [];

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <ReportPageHeader
        eyebrow={t.management.eyebrow}
        title={t.management.leave.departmentTitle}
        printTitle={t.management.leave.departmentTitle}
        printLabel={t.common.print}
        printFilters={filterLabels}
        description={t.management.leave.departmentBody}
        actions={canDo(user, "workflows.leave.represent") ? (
          <Link href="/workflows/leave/department/new" className={buttonClasses()}>
            <CalendarPlus className="h-4 w-4" aria-hidden />
            {t.management.leave.register}
          </Link>
        ) : null}
      />
      {params.saved === "requested" ? <FlashToast>{t.management.leave.requestSaved}</FlashToast> : null}

      <form method="get" className="print-hidden card flex flex-wrap items-center gap-3 p-4">
        <Select name="status" defaultValue={statusParam} className="sm:w-56" aria-label={t.management.leave.status}>
          <option value="">{t.management.fields.allStatuses}</option>
          {(["PENDING", "APPROVED", "REJECTED", "CANCELLED"] as const).map((status) => (
            <option key={status} value={status}>{t.management.leave.leaveStatuses[status]}</option>
          ))}
        </Select>
        <button type="submit" className={buttonClasses({ variant: "navy" })}>{t.common.apply}</button>
        <Link href="/workflows/leave/department" className={buttonClasses({ variant: "secondary" })}>{t.common.clear}</Link>
      </form>

      <section className="card overflow-hidden">
        {requests.length === 0 ? (
          <EmptyState icon={CalendarRange} title={t.management.leave.noResults} />
        ) : (
          <>
            <div className="hidden lg:block print:block">
              <Table>
                <thead>
                  <tr>
                    <Th>{t.management.leave.requestNumber}</Th>
                    <Th>{t.management.leave.employee}</Th>
                    <Th>{t.management.leave.tableDepartment}</Th>
                    <Th>{t.management.leave.tableRequested}</Th>
                    <Th>{t.management.leave.type}</Th>
                    <Th>{t.management.leave.period}</Th>
                    <Th>{t.management.leave.status}</Th>
                    <Th>{t.management.leave.decideNote}</Th>
                    <Th>{t.management.leave.history}</Th>
                  </tr>
                </thead>
                <tbody>
                  {requests.map((request) => (
                    <Tr key={request.id}>
                      <Td className="font-mono text-[11px] text-muted">{leaveNumber(request.seq, request.startDate)}</Td>
                      <Td className="font-semibold text-navy">{request.employee.fullName}</Td>
                      <Td>{locale === "sw" ? request.department.nameSw : request.department.name}</Td>
                      <Td className="text-muted">{request.requestedBy.fullName}</Td>
                      <Td>{t.management.leaveTypes[request.type]}</Td>
                      <Td className="whitespace-nowrap text-muted">
                        {formatDay(request.startDate, localeKey)} – {formatDay(request.endDate, localeKey)}
                      </Td>
                      <Td><StatusBadge status={hrStatusKey(request.status)} label={t.management.leave.leaveStatuses[request.status]} /></Td>
                      <Td className="max-w-[240px] text-muted">
                        {request.decisionNote || "—"}
                        {request.decidedBy ? <span className="block text-[10.5px]">{request.decidedBy.fullName}</span> : null}
                      </Td>
                      <Td>{history(request)}</Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>
            <ul className="divide-y divide-line lg:hidden print:hidden">
              {requests.map((request) => (
                <li key={request.id} className="space-y-3 px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[13px] font-semibold text-navy">{request.employee.fullName}</p>
                      <p className="mt-1 text-[11.5px] text-muted">
                        {locale === "sw" ? request.department.nameSw : request.department.name} · {t.management.leaveTypes[request.type]}
                      </p>
                    </div>
                    <StatusBadge status={hrStatusKey(request.status)} label={t.management.leave.leaveStatuses[request.status]} />
                  </div>
                  <p className="text-[11.5px] text-muted">
                    {formatDay(request.startDate, localeKey)} – {formatDay(request.endDate, localeKey)} · {request.days} {t.management.leave.days.toLowerCase()}
                  </p>
                  <p className="text-[11.5px] text-muted">{t.management.leave.tableRequested}: {request.requestedBy.fullName}</p>
                  {request.decisionNote ? <p className="text-[11.5px] text-muted">{request.decisionNote}</p> : null}
                  {history(request)}
                </li>
              ))}
            </ul>
          </>
        )}
        {!print ? (
          <Pagination
            page={page}
            totalPages={Math.max(1, Math.ceil(total / PAGE_SIZE))}
            basePath="/workflows/leave/department"
            params={{ status: statusParam, page: String(page) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        ) : null}
      </section>
    </div>
  );
}
