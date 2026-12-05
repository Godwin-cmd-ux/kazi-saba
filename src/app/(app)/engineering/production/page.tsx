import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { ProductionView, type ProductionRow } from "@/components/engineering/production-view";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.engineering.production.title };
}

const PAGE_SIZE = 15;
const SHIFTS = ["DAY", "NIGHT"] as const;

export default async function ProductionReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ shift?: string; page?: string; saved?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertPageAccess(user, ["engineering.production.view"]);

  const shiftParam = SHIFTS.includes(params.shift as (typeof SHIFTS)[number])
    ? (params.shift as (typeof SHIFTS)[number])
    : undefined;
  const page = Math.max(1, Number(params.page) || 1);
  const print = params.print === "1";

  const where: Prisma.ProductionReportWhereInput = shiftParam ? { shift: shiftParam } : {};

  const [reports, total, totals] = await Promise.all([
    prisma.productionReport.findMany({
      where,
      include: { machine: { select: { code: true } } },
      orderBy: [{ reportDate: "desc" }, { createdAt: "desc" }],
      skip: print ? 0 : (page - 1) * PAGE_SIZE,
      take: print ? undefined : PAGE_SIZE,
    }),
    prisma.productionReport.count({ where }),
    prisma.productionReport.aggregate({
      where,
      _sum: { tonsMilled: true, goldProduced: true },
    }),
  ]);

  const savedMessage = params.saved === "created" ? t.engineering.production.created : null;

  const rows: ProductionRow[] = reports.map((report) => ({
    id: report.id,
    seq: report.seq,
    reportDate: report.reportDate.toISOString(),
    shift: report.shift,
    machineCode: report.machine?.code ?? null,
    tonsMilled: report.tonsMilled.toString(),
    goldProduced: report.goldProduced.toString(),
  }));

  return (
    <ProductionView
      t={t}
      locale={locale}
      initialReports={rows}
      initialTotal={total}
      initialPage={page}
      initialFilters={{ shift: shiftParam ?? "", page }}
      initialTotals={{
        tonsMilled: totals._sum.tonsMilled?.toString() ?? "0",
        goldProduced: totals._sum.goldProduced?.toString() ?? "0",
      }}
      canCreate={canDo(user, "engineering.production.create")}
      printMode={print}
      savedMessage={savedMessage}
    />
  );
}
