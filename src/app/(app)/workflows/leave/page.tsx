import type { Metadata } from "next";
import Link from "next/link";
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
import { assertEmployeeWorkflowAccess, canDo } from "@/lib/hr/access";
import { formatDay, hrStatusKey, leaveNumber } from "@/lib/hr/format";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.leave.title };
}

export default async function MyLeaveRequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; saved?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertEmployeeWorkflowAccess(user, "workflows.leave.view");

  const statusParam = ["PENDING", "APPROVED", "REJECTED"].includes(params.status ?? "")
    ? params.status!
    : "";
  const page = Math.max(1, Number(params.page) || 1);
  const print = params.print === "1";
  const pageSize = 12;
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const where: Prisma.LeaveRequestWhereInput = { employeeId: user.employee!.id };
  if (statusParam) where.status = statusParam as "PENDING" | "APPROVED" | "REJECTED";

  const [requests, total] = await Promise.all([
    prisma.leaveRequest.findMany({
      where,
      include: { decidedBy: { select: { fullName: true } } },
      orderBy: { createdAt: "desc" },
      skip: print ? 0 : (page - 1) * pageSize,
      take: print ? undefined : pageSize,
    }),
    prisma.leaveRequest.count({ where }),
  ]);

  const filterLabels = statusParam
    ? [`${t.management.leave.status}: ${t.management.leave.leaveStatuses[statusParam as "PENDING" | "APPROVED" | "REJECTED"]}`]
    : [];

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
          canDo(user, "workflows.leave.create") ? (
            <Link href="/workflows/leave/new" className={buttonClasses()}>
              <CalendarPlus className="h-4 w-4" aria-hidden />
              {t.management.leave.new}
            </Link>
          ) : null
        }
      />
      {params.saved === "requested" ? <FlashToast>{t.management.leave.requestSaved}</FlashToast> : null}

      <form method="get" className="print-hidden card flex flex-wrap items-center gap-3 p-4">
        <Select name="status" defaultValue={statusParam} className="sm:w-56" aria-label={t.management.leave.status}>
          <option value="">{t.management.fields.allStatuses}</option>
          {(["PENDING", "APPROVED", "REJECTED"] as const).map((status) => (
            <option key={status} value={status}>{t.management.leave.leaveStatuses[status]}</option>
          ))}
        </Select>
        <button type="submit" className={buttonClasses({ variant: "navy" })}>{t.common.apply}</button>
        <Link href="/workflows/leave" className={buttonClasses({ variant: "secondary" })}>{t.common.clear}</Link>
      </form>

      <section className="card overflow-hidden">
        {requests.length === 0 ? (
          <EmptyState icon={CalendarRange} title={t.management.leave.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table>
                <thead>
                  <tr>
                    <Th>{t.management.leave.requestNumber}</Th>
                    <Th>{t.management.leave.type}</Th>
                    <Th>{t.management.leave.period}</Th>
                    <Th>{t.management.leave.days}</Th>
                    <Th>{t.management.leave.status}</Th>
                    <Th>{t.management.leave.decideNote}</Th>
                    <Th align="right" className="print-hidden">{t.common.actions}</Th>
                  </tr>
                </thead>
                <tbody>
                  {requests.map((request) => (
                    <Tr key={request.id}>
                      <Td className="font-mono text-[11px] text-muted">{leaveNumber(request.seq, request.startDate)}</Td>
                      <Td>{t.management.leaveTypes[request.type]}</Td>
                      <Td className="whitespace-nowrap text-muted">
                        {formatDay(request.startDate, localeKey)} – {formatDay(request.endDate, localeKey)}
                      </Td>
                      <Td>{request.days}</Td>
                      <Td><StatusBadge status={hrStatusKey(request.status)} label={t.management.leave.leaveStatuses[request.status]} /></Td>
                      <Td className="max-w-[260px] text-muted">
                        {request.decisionNote || "—"}
                        {request.decidedBy ? <span className="block text-[10.5px]">{request.decidedBy.fullName}</span> : null}
                      </Td>
                      <Td align="right" className="print-hidden">
                        <Link href={`/workflows/leave/${request.id}`} className={buttonClasses({ variant: "ghost", size: "sm" })}>
                          {t.common.open}
                        </Link>
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>
            <ul className="divide-y divide-line md:hidden print:hidden">
              {requests.map((request) => (
                <li key={request.id}>
                  <Link href={`/workflows/leave/${request.id}`} className="block px-5 py-4 hover:bg-canvas/50">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-[13px] font-semibold text-navy">{t.management.leaveTypes[request.type]}</p>
                        <p className="mt-1 text-[11.5px] text-muted">
                          {formatDay(request.startDate, localeKey)} – {formatDay(request.endDate, localeKey)}
                        </p>
                      </div>
                      <StatusBadge status={hrStatusKey(request.status)} label={t.management.leave.leaveStatuses[request.status]} />
                    </div>
                    {request.decisionNote ? <p className="mt-2 line-clamp-2 text-[11.5px] text-muted">{request.decisionNote}</p> : null}
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
        {!print ? (
          <Pagination
            page={page}
            totalPages={Math.max(1, Math.ceil(total / pageSize))}
            basePath="/workflows/leave"
            params={{ status: statusParam, page: String(page) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        ) : null}
      </section>
    </div>
  );
}
