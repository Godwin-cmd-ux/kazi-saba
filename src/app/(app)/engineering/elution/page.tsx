import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { ElutionView, type ElutionRow } from "@/components/engineering/elution-view";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.engineering.elution.title };
}

const PAGE_SIZE = 12;
const STATUSES = ["ESTIMATED", "VERIFIED"] as const;

export default async function ElutionPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; print?: string; saved?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertPageAccess(user, ["engineering.elution.view"]);

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const page = Math.max(1, Number(params.page) || 1);
  const print = params.print === "1";
  const reportHref = statusParam
    ? `/engineering/elution/report?status=${encodeURIComponent(statusParam)}`
    : "/engineering/elution/report";

  const where: Prisma.ElutionJobWhereInput = statusParam ? { status: statusParam } : {};

  const [jobs, total] = await Promise.all([
    prisma.elutionJob.findMany({
      where,
      include: {
        machine: { select: { code: true, name: true } },
        responsibleEmployee: { select: { fullName: true } },
      },
      orderBy: [{ jobDate: "desc" }, { createdAt: "desc" }],
      skip: print ? 0 : (page - 1) * PAGE_SIZE,
      take: print ? undefined : PAGE_SIZE,
    }),
    prisma.elutionJob.count({ where }),
  ]);

  const savedMessage = params.saved === "created" ? t.engineering.elution.created : null;

  const rows: ElutionRow[] = jobs.map((job) => ({
    id: job.id,
    seq: job.seq,
    jobDate: job.jobDate.toISOString(),
    customerName: job.customerName,
    machineCode: job.machine.code,
    startedAt: job.startedAt ? job.startedAt.toISOString() : null,
    endedAt: job.endedAt ? job.endedAt.toISOString() : null,
    totalHours: job.totalHours === null ? null : job.totalHours.toString(),
    responsibleName: job.responsibleEmployee?.fullName ?? null,
    estimatedProduct: job.estimatedProduct.toString(),
    actualVerifiedOutput:
      job.actualVerifiedOutput === null ? null : job.actualVerifiedOutput.toString(),
    status: job.status,
  }));

  return (
    <ElutionView
      t={t}
      locale={locale}
      initialJobs={rows}
      initialTotal={total}
      initialPage={page}
      initialFilters={{ status: statusParam ?? "", page }}
      canCreate={canDo(user, "engineering.elution.create")}
      reportHref={reportHref}
      printMode={print}
      savedMessage={savedMessage}
    />
  );
}
