import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { todayUtc } from "@/lib/hr/format";
import {
  formatGrams,
  monthStartUtc,
} from "@/lib/engineering/format";
import { recentDayBuckets, seriesStart, sumByDay } from "@/lib/charts";
import {
  EngineeringOverviewView,
  type EngineeringOverviewData,
} from "@/components/engineering/engineering-overview";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.engineering.title };
}

export default async function EngineeringOverviewPage() {
  const [{ t, locale }, user] = await Promise.all([getDictionary(), requireUser()]);
  assertPageAccess(user, [
    "engineering.machinery.view",
    "engineering.elution.view",
    "engineering.production.view",
    "engineering.safety.view",
    "engineering.maintenance.view",
  ]);

  const today = todayUtc();
  const monthStart = monthStartUtc();
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const trendBuckets = recentDayBuckets(7, localeKey);
  const trendStart = seriesStart(trendBuckets);
  const openStatuses = ["REQUESTED", "APPROVED", "IN_PROGRESS"] as const;

  const [
    machineGroups,
    openWorkOrderCount,
    openSafetyCount,
    goldThisMonth,
    elutionPending,
    reportsToday,
    openWorkOrders,
    openSafety,
    recentElution,
    recentProduction,
    goldTrendRows,
  ] = await Promise.all([
    prisma.machine.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.maintenanceWorkOrder.count({ where: { status: { in: [...openStatuses] } } }),
    prisma.safetyInspection.count({ where: { status: { not: "CLOSED" } } }),
    prisma.productionReport.aggregate({
      _sum: { goldProduced: true },
      where: { reportDate: { gte: monthStart } },
    }),
    prisma.elutionJob.count({ where: { status: "ESTIMATED" } }),
    prisma.productionReport.count({ where: { reportDate: today } }),
    prisma.maintenanceWorkOrder.findMany({
      where: { status: { in: [...openStatuses] } },
      include: { machine: { select: { code: true, name: true } } },
      orderBy: [{ createdAt: "desc" }],
      take: 5,
    }),
    prisma.safetyInspection.findMany({
      where: { status: { not: "CLOSED" } },
      include: { machine: { select: { code: true } } },
      orderBy: [{ inspectionDate: "desc" }, { createdAt: "desc" }],
      take: 5,
    }),
    prisma.elutionJob.findMany({
      include: { machine: { select: { code: true } } },
      orderBy: [{ jobDate: "desc" }, { createdAt: "desc" }],
      take: 5,
    }),
    prisma.productionReport.findMany({
      include: { machine: { select: { code: true } } },
      orderBy: [{ reportDate: "desc" }, { createdAt: "desc" }],
      take: 5,
    }),
    prisma.productionReport.findMany({
      where: { reportDate: { gte: trendStart } },
      select: { reportDate: true, goldProduced: true },
    }),
  ]);

  const machineCount = machineGroups.reduce((sum, group) => sum + group._count._all, 0);
  const operationalCount =
    machineGroups.find((group) => group.status === "OPERATIONAL")?._count._all ?? 0;

  const machineTones = {
    OPERATIONAL: "success",
    UNDER_MAINTENANCE: "orange",
    OUT_OF_SERVICE: "danger",
    RETIRED: "steel",
  } as const;
  const machineMix: EngineeringOverviewData["machines"]["mix"] = machineGroups.map((group) => ({
    label: t.engineering.machines.statuses[group.status],
    value: group._count._all,
    tone: machineTones[group.status] ?? "steel",
  }));

  const goldByDay = sumByDay(
    goldTrendRows,
    (row) => row.reportDate,
    (row) => Number(row.goldProduced),
    trendBuckets,
  );

  const data: EngineeringOverviewData = {
    machines: { total: machineCount, operational: operationalCount, mix: machineMix },
    openWorkOrders: openWorkOrderCount,
    openSafety: openSafetyCount,
    goldThisMonth: Number(goldThisMonth._sum.goldProduced ?? 0),
    elutionPending,
    reportsToday,
    workOrders: openWorkOrders.map((order) => ({
      id: order.id,
      title: order.title,
      machineCode: order.machine.code,
      machineName: order.machine.name,
      priority: order.priority,
      status: order.status,
    })),
    safetyItems: openSafety.map((inspection) => ({
      id: inspection.id,
      area: inspection.area,
      date: inspection.inspectionDate.toISOString().slice(0, 10),
      machineCode: inspection.machine?.code ?? null,
      riskLevel: inspection.riskLevel,
      status: inspection.status,
    })),
    production: recentProduction.map((report) => ({
      id: report.id,
      date: report.reportDate.toISOString().slice(0, 10),
      shift: report.shift,
      machineCode: report.machine?.code ?? null,
      gold: Number(report.goldProduced),
    })),
    elution: recentElution.map((job) => ({
      id: job.id,
      customerName: job.customerName,
      machineCode: job.machine.code,
      date: job.jobDate.toISOString().slice(0, 10),
      amount: Number(
        job.status === "VERIFIED" && job.actualVerifiedOutput
          ? job.actualVerifiedOutput
          : job.estimatedProduct,
      ),
      status: job.status,
    })),
    goldTrend: trendBuckets.map((bucket, index) => ({
      label: bucket.label,
      value: goldByDay[index],
    })),
  };

  return (
    <EngineeringOverviewView
      t={t}
      localeKey={localeKey}
      data={data}
      can={{
        addMachine: canDo(user, "engineering.machinery.create"),
        recordElution: canDo(user, "engineering.elution.create"),
        submitProduction: canDo(user, "engineering.production.create"),
        logSafety: canDo(user, "engineering.safety.create"),
        raiseMaintenance: canDo(user, "engineering.maintenance.create"),
        viewMachinery: canDo(user, "engineering.machinery.view"),
      }}
    />
  );
}
