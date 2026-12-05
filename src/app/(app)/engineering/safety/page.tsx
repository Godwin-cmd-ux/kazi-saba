import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { SafetyView, type SafetyRow } from "@/components/engineering/safety-view";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.engineering.safety.title };
}

const PAGE_SIZE = 15;
const STATUSES = ["OPEN", "IN_PROGRESS", "CLOSED"] as const;
const RISKS = ["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;

export default async function SafetyReportsPage({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string;
    risk?: string;
    page?: string;
    print?: string;
    saved?: string;
  }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertPageAccess(user, ["engineering.safety.view"]);

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const riskParam = RISKS.includes(params.risk as (typeof RISKS)[number])
    ? (params.risk as (typeof RISKS)[number])
    : undefined;
  const page = Math.max(1, Number(params.page) || 1);
  const print = params.print === "1";

  const where: Prisma.SafetyInspectionWhereInput = {};
  if (statusParam) where.status = statusParam;
  if (riskParam) where.riskLevel = riskParam;

  const [inspections, total] = await Promise.all([
    prisma.safetyInspection.findMany({
      where,
      include: { machine: { select: { code: true } } },
      orderBy: [{ inspectionDate: "desc" }, { createdAt: "desc" }],
      skip: print ? 0 : (page - 1) * PAGE_SIZE,
      take: print ? undefined : PAGE_SIZE,
    }),
    prisma.safetyInspection.count({ where }),
  ]);

  const savedMessage = params.saved === "created" ? t.engineering.safety.created : null;

  const rows: SafetyRow[] = inspections.map((inspection) => ({
    id: inspection.id,
    seq: inspection.seq,
    inspectionDate: inspection.inspectionDate.toISOString(),
    area: inspection.area,
    machineCode: inspection.machine?.code ?? null,
    inspectionType: inspection.inspectionType,
    riskLevel: inspection.riskLevel,
    status: inspection.status,
  }));

  return (
    <SafetyView
      t={t}
      locale={locale}
      initialInspections={rows}
      initialTotal={total}
      initialPage={page}
      initialFilters={{ status: statusParam ?? "", risk: riskParam ?? "", page }}
      canCreate={canDo(user, "engineering.safety.create")}
      printMode={print}
      savedMessage={savedMessage}
    />
  );
}
