import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { IssueDetailView } from "@/components/chemicals/issue-detail-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canBypassMakerChecker, canDo } from "@/lib/hr/access";
import { stockSnapshot } from "@/lib/chemicals/ledger";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.chemicals.issues.title };
}

export default async function IssueDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; print?: string }>;
}) {
  const [{ t, locale }, user, { id }, query] = await Promise.all([
    getDictionary(),
    requireUser(),
    params,
    searchParams,
  ]);
  assertPageAccess(user, ["chemical.issues.view"]);

  const issue = await prisma.chemicalIssue.findUnique({
    where: { id },
    include: {
      requestedBy: { select: { fullName: true } },
      decidedBy: { select: { fullName: true } },
      lines: {
        include: {
          batch: {
            include: {
              chemical: { select: { code: true, name: true, baseUnit: true } },
              location: { select: { name: true } },
            },
          },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!issue) notFound();

  const batchIds = [...new Set(issue.lines.map((line) => line.batchId))];
  const { balances, reservations } = await stockSnapshot(prisma, batchIds);

  const savedMessage =
    query.saved === "created"
      ? t.chemicals.issues.created
      : query.saved === "approved"
        ? t.chemicals.issues.approved
        : query.saved === "rejected"
          ? t.chemicals.issues.rejected
          : null;
  const isPending = issue.status === "PENDING";
  const isRequester = issue.requestedById === user.id;
  const canDecide =
    isPending && (!isRequester || canBypassMakerChecker(user)) && canDo(user, "chemical.issues.approve");

  return (
    <IssueDetailView
      t={t}
      locale={locale}
      savedMessage={savedMessage}
      canDecide={canDecide}
      isRequester={isRequester}
      initialIssue={{
        id: issue.id,
        seq: issue.seq,
        issueDate: issue.issueDate.toISOString(),
        requestedFor: issue.requestedFor,
        purpose: issue.purpose,
        notes: issue.notes,
        status: issue.status,
        requestedByName: issue.requestedBy.fullName,
        decidedByName: issue.decidedBy?.fullName ?? null,
        decidedAt: issue.decidedAt?.toISOString() ?? null,
        decisionNote: issue.decisionNote,
        lines: issue.lines.map((line) => ({
          id: line.id,
          chemicalCode: line.batch.chemical.code,
          chemicalName: line.batch.chemical.name,
          baseUnit: line.batch.chemical.baseUnit,
          batchId: line.batchId,
          batchNumber: line.batch.batchNumber,
          locationName: line.batch.location.name,
          quantity: String(line.quantity),
          available: (balances.get(line.batchId) ?? 0) - (reservations.get(line.batchId) ?? 0),
          createdAt: line.createdAt.toISOString(),
        })),
      }}
    />
  );
}
