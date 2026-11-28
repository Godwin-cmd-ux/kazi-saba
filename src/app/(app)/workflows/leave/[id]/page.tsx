import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ReportPageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertEmployeeWorkflowAccess } from "@/lib/hr/access";
import { formatDay, formatDayTime, hrStatusKey, leaveNumber } from "@/lib/hr/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.leave.title };
}

export default async function MyLeaveRequestPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ t, locale }, user, { id }] = await Promise.all([getDictionary(), requireUser(), params]);
  assertEmployeeWorkflowAccess(user, "workflows.leave.view");

  const request = await prisma.leaveRequest.findFirst({
    where: { id, employeeId: user.employee!.id },
    include: {
      department: true,
      requestedBy: { select: { fullName: true } },
      decidedBy: { select: { fullName: true } },
    },
  });
  if (!request) notFound();

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  return (
    <div className="mx-auto max-w-[900px] space-y-5">
      <ReportPageHeader
        eyebrow={leaveNumber(request.seq, request.startDate)}
        title={`${t.management.leaveTypes[request.type]} · ${request.days} ${t.management.leave.days.toLowerCase()}`}
        printTitle={t.management.leave.title}
        printLabel={t.common.print}
        printPeriod={`${leaveNumber(request.seq, request.startDate)} · ${formatDay(request.startDate, localeKey)} – ${formatDay(request.endDate, localeKey)}`}
        printFilters={[`${t.management.leave.status}: ${t.management.leave.leaveStatuses[request.status]}`]}
        description={locale === "sw" ? request.department.nameSw : request.department.name}
        backHref="/workflows/leave"
        backLabel={t.management.leave.back}
        actions={<StatusBadge status={hrStatusKey(request.status)} label={t.management.leave.leaveStatuses[request.status]} />}
      />
      <section className="card card-pad">
        <dl className="grid gap-5 sm:grid-cols-2">
          <div>
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">{t.management.leave.period}</dt>
            <dd className="mt-1 text-[13px] text-ink">{formatDay(request.startDate, localeKey)} – {formatDay(request.endDate, localeKey)}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">{t.management.leave.tableRequested}</dt>
            <dd className="mt-1 text-[13px] text-ink">{request.requestedBy.fullName}</dd>
            <dd className="mt-0.5 text-[11px] text-muted">{formatDayTime(request.createdAt, localeKey)}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">{t.management.leave.reason}</dt>
            <dd className="mt-1 whitespace-pre-wrap text-[13px] leading-6 text-ink">{request.reason || "—"}</dd>
          </div>
        </dl>
      </section>
      <section className="card card-pad">
        <h2 className="section-title">{t.management.leave.decisionTitle}</h2>
        {request.status === "PENDING" ? (
          <p className="mt-2 text-[12.5px] text-muted">{t.management.leave.leaveStatuses.PENDING}</p>
        ) : (
          <div className="mt-3 space-y-2">
            <p className="whitespace-pre-wrap text-[13px] leading-6 text-ink">{request.decisionNote || "—"}</p>
            <p className="text-[11.5px] text-muted">
              {request.decidedBy?.fullName ?? "—"}
              {request.decidedAt ? ` · ${formatDayTime(request.decidedAt, localeKey)}` : ""}
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
