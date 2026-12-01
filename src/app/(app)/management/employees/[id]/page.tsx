import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import {
  EmployeeProfileView,
  type EmployeeProfileData,
} from "@/components/hr/employee-profile-view";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.employees.title };
}

export default async function EmployeeProfilePage({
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
  assertPageAccess(user, ["management.employees.view"]);

  const employee = await prisma.employee.findUnique({
    where: { id },
    include: {
      department: true,
      position: true,
      supervisor: true,
      createdBy: { select: { fullName: true } },
      user: { select: { id: true, email: true, status: true } },
      contracts: { orderBy: { version: "desc" } },
      events: { orderBy: [{ effectiveDate: "desc" }, { createdAt: "desc" }] },
      documents: { orderBy: { createdAt: "desc" } },
      leaveRequests: {
        orderBy: { createdAt: "desc" },
        take: 10,
        include: {
          requestedBy: { select: { fullName: true } },
          decidedBy: { select: { fullName: true } },
        },
      },
      performanceReports: {
        orderBy: { reportDate: "desc" },
        take: 10,
        include: {
          submittedBy: { select: { fullName: true } },
          reviewedBy: { select: { fullName: true } },
        },
      },
    },
  });

  if (!employee) notFound();

  const profile: EmployeeProfileData = {
    id: employee.id,
    seq: employee.seq,
    fullName: employee.fullName,
    phone: employee.phone,
    email: employee.email,
    status: employee.status,
    category: employee.category,
    departmentId: employee.departmentId,
    departmentCode: employee.department.code,
    departmentName: employee.department.name,
    departmentNameSw: employee.department.nameSw,
    positionTitle: employee.position?.title ?? null,
    positionTitleSw: employee.position?.titleSw ?? null,
    supervisorName: employee.supervisor?.fullName ?? null,
    hiredAt: employee.hiredAt.toISOString(),
    archivedAt: employee.archivedAt?.toISOString() ?? null,
    archiveReason: employee.archiveReason,
    dateOfBirth: employee.dateOfBirth?.toISOString() ?? null,
    fromField: employee.fromField,
    relativeName: employee.relativeName,
    relativePhone: employee.relativePhone,
    notes: employee.notes,
    sponsor1Name: employee.sponsor1Name,
    sponsor1Phone: employee.sponsor1Phone,
    sponsor2Name: employee.sponsor2Name,
    sponsor2Phone: employee.sponsor2Phone,
    nidaNumber: employee.nidaNumber,
    salaryGrade: employee.salaryGrade,
    bankName: employee.bankName,
    bankAccount: employee.bankAccount,
    createdAt: employee.createdAt.toISOString(),
    updatedAt: employee.updatedAt.toISOString(),
    createdByName: employee.createdBy?.fullName ?? null,
    userEmail: employee.user?.email ?? null,
    userStatus: employee.user?.status ?? null,
    userId: employee.user?.id ?? null,
    contracts: employee.contracts.map((contract) => ({
      id: contract.id,
      seq: contract.seq,
      version: contract.version,
      startDate: contract.startDate.toISOString(),
      endDate: contract.endDate?.toISOString() ?? null,
      status: contract.status,
    })),
    leaveRequests: employee.leaveRequests.map((request) => ({
      id: request.id,
      seq: request.seq,
      type: request.type,
      startDate: request.startDate.toISOString(),
      endDate: request.endDate.toISOString(),
      days: request.days,
      requestedByName: request.requestedBy.fullName,
      status: request.status,
    })),
    performanceReports: employee.performanceReports.map((report) => ({
      id: report.id,
      seq: report.seq,
      reportDate: report.reportDate.toISOString(),
      workCompleted: report.workCompleted,
      submittedByName: report.submittedBy?.fullName ?? null,
      reviewedByName: report.reviewedBy?.fullName ?? null,
      status: report.status,
    })),
    events: employee.events.map((event) => ({
      id: event.id,
      type: event.type,
      summary: event.summary,
      effectiveDate: event.effectiveDate.toISOString(),
    })),
    documents: employee.documents.map((document) => ({
      id: document.id,
      seq: document.seq,
      title: document.title,
      fileName: document.fileName,
      size: document.size,
      createdAt: document.createdAt.toISOString(),
    })),
  };

  const saved =
    query.saved === "created" || query.saved === "updated" || query.saved === "document"
      ? query.saved
      : null;

  return (
    <EmployeeProfileView
      t={t}
      locale={locale}
      employee={profile}
      initialSaved={saved}
      permissions={{
        canEdit: canDo(user, "management.employees.edit"),
        canArchive: canDo(user, "management.employees.archive"),
        canUploadDocuments: canDo(user, "management.employees.documents"),
        canCreateContract: canDo(user, "management.contracts.create"),
        canAddLeave: canDo(user, "management.leave.request"),
        canAddPerformance: canDo(user, "management.performance.submit"),
        canAddCasual: canDo(user, "management.casual_workers.create"),
        canSeeSensitive: canDo(user, "management.sensitive.view"),
      }}
    />
  );
}
