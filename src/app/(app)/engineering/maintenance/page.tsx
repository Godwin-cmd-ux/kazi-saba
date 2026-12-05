import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { MaintenanceView, type WorkOrderRow } from "@/components/engineering/maintenance-view";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.engineering.maintenance.title };
}

const PAGE_SIZE = 15;
const STATUSES = ["REQUESTED", "APPROVED", "IN_PROGRESS", "COMPLETED", "CANCELLED"] as const;

export default async function MaintenancePage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; print?: string; saved?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertPageAccess(user, ["engineering.maintenance.view"]);

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const page = Math.max(1, Number(params.page) || 1);
  const print = params.print === "1";

  const where: Prisma.MaintenanceWorkOrderWhereInput = statusParam ? { status: statusParam } : {};

  const [orders, total] = await Promise.all([
    prisma.maintenanceWorkOrder.findMany({
      where,
      include: {
        machine: { select: { code: true } },
        requestedBy: { select: { fullName: true } },
      },
      orderBy: [{ createdAt: "desc" }],
      skip: print ? 0 : (page - 1) * PAGE_SIZE,
      take: print ? undefined : PAGE_SIZE,
    }),
    prisma.maintenanceWorkOrder.count({ where }),
  ]);

  const savedMessage =
    params.saved === "created"
      ? t.engineering.maintenance.created
      : params.saved === "approved"
        ? t.engineering.maintenance.approvedSaved
      : params.saved === "cancelled"
        ? t.engineering.maintenance.cancelledSaved
        : params.saved === "started"
          ? t.engineering.maintenance.startedSaved
          : params.saved === "completed"
            ? t.engineering.maintenance.completedSaved
            : null;

  const rows: WorkOrderRow[] = orders.map((order) => ({
    id: order.id,
    seq: order.seq,
    machineCode: order.machine.code,
    title: order.title,
    priority: order.priority,
    createdAt: order.createdAt.toISOString(),
    requestedByName: order.requestedBy.fullName,
    status: order.status,
  }));

  return (
    <MaintenanceView
      t={t}
      locale={locale}
      initialOrders={rows}
      initialTotal={total}
      initialPage={page}
      initialFilters={{ status: statusParam ?? "", page }}
      canCreate={canDo(user, "engineering.maintenance.create")}
      printMode={print}
      savedMessage={savedMessage}
    />
  );
}
