import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { RequisitionsView } from "@/components/procurement/requisitions-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.procurement.requisitions.title };
}

const PAGE_SIZE = 12;
const STATUSES = ["SUBMITTED", "APPROVED", "REJECTED"] as const;

export default async function RequisitionsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["procurement.requisitions.view"]);

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const page = Math.max(1, Number(params.page) || 1);
  const print = params.print === "1";
  const where: Prisma.RequisitionWhereInput = statusParam ? { status: statusParam } : {};

  const [requisitions, total] = await Promise.all([
    prisma.requisition.findMany({
      where,
      include: {
        department: { select: { name: true, nameSw: true } },
        _count: { select: { lines: true } },
      },
      orderBy: [{ requestDate: "desc" }, { createdAt: "desc" }],
      skip: print ? 0 : (page - 1) * PAGE_SIZE,
      take: print ? undefined : PAGE_SIZE,
    }),
    prisma.requisition.count({ where }),
  ]);

  return (
    <RequisitionsView
      t={t}
      locale={locale}
      initialTotal={total}
      initialPage={page}
      initialStatus={statusParam ?? ""}
      canCreate={canDo(user, "procurement.requisitions.create")}
      printMode={print}
      initialRows={requisitions.map((requisition) => ({
        id: requisition.id,
        seq: requisition.seq,
        requestDate: requisition.requestDate.toISOString(),
        purpose: requisition.purpose,
        departmentName: requisition.department
          ? locale === "sw"
            ? requisition.department.nameSw
            : requisition.department.name
          : null,
        lineCount: requisition._count.lines,
        estimatedTotal: Number(requisition.estimatedTotal.toString()),
        status: requisition.status,
        createdAt: requisition.createdAt.toISOString(),
      }))}
    />
  );
}
