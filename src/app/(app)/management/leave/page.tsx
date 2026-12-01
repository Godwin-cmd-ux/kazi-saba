import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { LeaveRequestsView, type LeaveRequestListRow } from "@/components/hr/leave-requests-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import {
  assertDepartmentAccess,
  assertPageAccess,
  canBypassMakerChecker,
  canDo,
  canUseEmployeeWorkflows,
} from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.leave.title };
}

const PAGE_SIZE = 12;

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

  const toRow = (
    request: (typeof requests)[number] | (typeof pending)[number],
  ): LeaveRequestListRow => ({
    id: request.id,
    seq: request.seq,
    employeeId: request.employeeId,
    employeeName: request.employee.fullName,
    departmentName: request.department.name,
    departmentNameSw: request.department.nameSw,
    type: request.type,
    startDate: request.startDate.toISOString(),
    endDate: request.endDate.toISOString(),
    days: request.days,
    reason: request.reason,
    status: request.status,
    requestedById: request.requestedById,
    requestedByName: request.requestedBy.fullName,
    submittedAt: request.submittedAt?.toISOString() ?? null,
    createdAt: request.createdAt.toISOString(),
    decidedByName:
      "decidedBy" in request ? request.decidedBy?.fullName ?? null : null,
    decidedAt: request.decidedAt?.toISOString() ?? null,
    decisionNote: request.decisionNote,
  });

  const savedMessage =
    params.saved === "requested"
      ? t.management.leave.requestSaved
      : params.updated
        ? t.management.leave.decided
        : null;

  return (
    <LeaveRequestsView
      t={t}
      locale={locale}
      initialRequests={requests.map(toRow)}
      initialTotal={total}
      initialPending={pending.map(toRow)}
      initialPage={page}
      initialStatus={statusParam as "" | "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED"}
      print={print}
      canApprove={canApprove}
      canRequest={canDo(user, "management.leave.request")}
      canWorkflows={canUseEmployeeWorkflows(user)}
      canBypassMakerChecker={canBypassMakerChecker(user)}
      currentUserId={user.id}
      currentUserName={user.fullName}
      savedMessage={savedMessage}
    />
  );
}
