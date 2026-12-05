import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { IssuesView } from "@/components/chemicals/issues-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.chemicals.issues.title };
}

const PAGE_SIZE = 12;
const STATUSES = ["PENDING", "APPROVED", "REJECTED"] as const;

export default async function IssuesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["chemical.issues.view"]);
  const printing = params.print === "1";

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const page = Math.max(1, Number(params.page) || 1);
  const where: Prisma.ChemicalIssueWhereInput = statusParam ? { status: statusParam } : {};

  const [issues, total] = await Promise.all([
    prisma.chemicalIssue.findMany({
      where,
      include: {
        requestedBy: { select: { fullName: true } },
        _count: { select: { lines: true } },
      },
      orderBy: [{ issueDate: "desc" }, { createdAt: "desc" }],
      skip: printing ? 0 : (page - 1) * PAGE_SIZE,
      take: printing ? undefined : PAGE_SIZE,
    }),
    prisma.chemicalIssue.count({ where }),
  ]);

  return (
    <IssuesView
      t={t}
      locale={locale}
      initialTotal={total}
      initialPage={page}
      initialStatus={statusParam ?? ""}
      printMode={printing}
      canCreate={canDo(user, "chemical.issues.create")}
      initialRows={issues.map((issue) => ({
        id: issue.id,
        seq: issue.seq,
        issueDate: issue.issueDate.toISOString(),
        requestedFor: issue.requestedFor,
        purpose: issue.purpose,
        requestedByName: issue.requestedBy.fullName,
        lineCount: issue._count.lines,
        status: issue.status,
        createdAt: issue.createdAt.toISOString(),
      }))}
    />
  );
}
