import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { CasualWorkerProfileView } from "@/components/hr/casual-worker-profile-view";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.casual.title };
}

export default async function CasualWorkerDetailPage({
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
  assertPageAccess(user, ["management.casual_workers.view"]);

  const worker = await prisma.casualWorker.findUnique({
    where: { id },
    include: {
      department: true,
      assignments: { orderBy: [{ workDate: "desc" }, { createdAt: "desc" }], take: 100 },
    },
  });
  if (!worker) notFound();

  const savedMessage =
    query.saved === "created"
      ? t.management.casual.created
      : query.saved === "assignment"
        ? t.management.casual.assignmentSaved
        : query.saved === "inactive"
          ? t.management.casual.markedInactive
          : null;

  return (
    <CasualWorkerProfileView
      t={t}
      locale={locale}
      savedMessage={savedMessage}
      canRecord={canDo(user, "management.casual_workers.create")}
      initialWorker={{
        id: worker.id,
        seq: worker.seq,
        fullName: worker.fullName,
        phone: worker.phone,
        fromField: worker.fromField,
        relativeContacts: worker.relativeContacts,
        department: worker.department.name,
        departmentSw: worker.department.nameSw,
        dailyRate: Number(worker.dailyRate),
        startDate: worker.startDate.toISOString(),
        endDate: worker.endDate?.toISOString() ?? null,
        status: worker.status,
        notes: worker.notes,
      }}
      initialAssignments={worker.assignments.map((assignment) => ({
        id: assignment.id,
        workDate: assignment.workDate.toISOString(),
        description: assignment.description,
        days: Number(assignment.days),
      }))}
    />
  );
}
