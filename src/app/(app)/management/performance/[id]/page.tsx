import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  PerformanceReportView,
  type PerformanceDocumentRow,
  type PerformanceReportDetail,
  type PerformanceReviewEventRow,
} from "@/components/hr/performance-report-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertDepartmentAccess, assertPageAccess, canDo } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.performance.title };
}

export default async function PerformanceReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const [{ t, locale }, user, { id }, query] = await Promise.all([
    getDictionary(),
    requireUser(),
    params,
    searchParams,
  ]);
  assertDepartmentAccess(user, "management");
  assertPageAccess(user, ["management.performance.view"]);

  const report = await prisma.dailyPerformanceReport.findUnique({
    where: { id },
    include: {
      department: true,
      submittedBy: { select: { id: true, fullName: true } },
      reviewedBy: { select: { id: true, fullName: true } },
      employee: { select: { id: true, fullName: true, seq: true } },
      reviewEvents: {
        orderBy: { createdAt: "asc" },
        include: { actor: { select: { fullName: true } } },
      },
      documents: { orderBy: { createdAt: "desc" } },
    },
  });
  if (!report) notFound();

  const isOwner = report.submittedById === user.id;
  const canReview = canDo(user, "management.performance.review");

  const detail: PerformanceReportDetail = {
    id: report.id,
    seq: report.seq,
    reportDate: report.reportDate.toISOString(),
    employeeId: report.employeeId,
    employeeName: report.employee?.fullName ?? null,
    employeeSeq: report.employee?.seq ?? null,
    departmentName: report.department.name,
    departmentNameSw: report.department.nameSw,
    workCompleted: report.workCompleted,
    activities: report.activities,
    achievements: report.achievements,
    challenges: report.challenges,
    status: report.status,
    managementComment: report.managementComment,
    submittedById: report.submittedById,
    submittedByName: report.submittedBy?.fullName ?? null,
    submittedAt: report.submittedAt?.toISOString() ?? null,
    reviewedByName: report.reviewedBy?.fullName ?? null,
    reviewedAt: report.reviewedAt?.toISOString() ?? null,
    createdAt: report.createdAt.toISOString(),
  };

  const events: PerformanceReviewEventRow[] = report.reviewEvents.map((event) => ({
    id: event.id,
    action: event.action,
    comment: event.comment,
    createdAt: event.createdAt.toISOString(),
    actorName: event.actor.fullName,
  }));

  const documents: PerformanceDocumentRow[] = report.documents.map((document) => ({
    id: document.id,
    seq: document.seq,
    title: document.title,
    fileName: document.fileName,
    createdAt: document.createdAt.toISOString(),
  }));

  const savedMessage =
    query.saved === "draft"
      ? t.management.performance.draftSaved
      : query.saved === "submit"
        ? t.management.performance.submittedConfirm
        : query.saved === "review"
          ? t.management.saved
          : null;

  return (
    <PerformanceReportView
      t={t}
      locale={locale}
      initialReport={detail}
      initialEvents={events}
      initialDocuments={documents}
      canReview={canReview}
      canEdit={isOwner && canDo(user, "management.performance.submit")}
      currentUserId={user.id}
      currentUserName={user.fullName}
      savedMessage={savedMessage}
    />
  );
}
