import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { CasualWorkersView, type CasualFilterState } from "@/components/hr/casual-workers-view";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.casual.title };
}

const PAGE_SIZE = 12;

export default async function CasualWorkersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; page?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertPageAccess(user, ["management.casual_workers.view"]);

  const q = (params.q ?? "").trim();
  const status = params.status === "ALL" || params.status === "INACTIVE" ? params.status : "ACTIVE";
  const page = Math.max(1, Number(params.page) || 1);

  const seqMatch =
    /^ks[- ]?cw[- ]?0*(\d+)$/i.exec(q)?.[1] ?? (/^0*\d+$/.test(q) ? q.replace(/^0+/, "") : null);

  const where: Prisma.CasualWorkerWhereInput = {};
  if (status !== "ALL") where.status = status === "INACTIVE" ? "INACTIVE" : "ACTIVE";
  if (q) {
    where.OR = [
      { fullName: { contains: q, mode: "insensitive" } },
      { phone: { contains: q } },
      ...(seqMatch ? [{ seq: Number(seqMatch) }] : []),
    ];
  }

  const [workers, total] = await Promise.all([
    prisma.casualWorker.findMany({
      where,
      include: { department: true, _count: { select: { assignments: true } } },
      orderBy: [{ status: "asc" }, { fullName: "asc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    prisma.casualWorker.count({ where }),
  ]);

  const filters: CasualFilterState = {
    q,
    status: status as CasualFilterState["status"],
    page,
  };

  return (
    <CasualWorkersView
      t={t}
      locale={locale}
      initialWorkers={workers.map((worker) => ({
        id: worker.id,
        seq: worker.seq,
        fullName: worker.fullName,
        phone: worker.phone,
        departmentId: worker.departmentId,
        departmentName: worker.department.name,
        departmentNameSw: worker.department.nameSw,
        dailyRate: Number(worker.dailyRate),
        startDate: worker.startDate.toISOString(),
        status: worker.status,
        assignments: worker._count.assignments,
      }))}
      initialTotal={total}
      initialPage={page}
      initialFilters={filters}
      canCreate={canDo(user, "management.casual_workers.create")}
    />
  );
}
