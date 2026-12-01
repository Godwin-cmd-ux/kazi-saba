import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { PastWorkersView, type PastWorkerRow } from "@/components/hr/past-workers-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.past.title };
}

const PAGE_SIZE = 12;

export default async function PastWorkersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; saved?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertPageAccess(user, ["management.employees.view"]);

  const q = (params.q ?? "").trim();
  const page = Math.max(1, Number(params.page) || 1);
  const print = params.print === "1";
  const seqMatch =
    /^ks[- ]?emp[- ]?0*(\d+)$/i.exec(q)?.[1] ?? (/^0*\d+$/.test(q) ? q.replace(/^0+/, "") : null);

  const where: Prisma.EmployeeWhereInput = { status: "ARCHIVED" };
  if (q) {
    where.OR = [
      { fullName: { contains: q, mode: "insensitive" } },
      { phone: { contains: q } },
      ...(seqMatch ? [{ seq: Number(seqMatch) }] : []),
    ];
  }

  const [employees, total] = await Promise.all([
    prisma.employee.findMany({
      where,
      include: { department: true },
      orderBy: [{ archivedAt: "desc" }, { fullName: "asc" }],
      skip: print ? 0 : (page - 1) * PAGE_SIZE,
      take: print ? undefined : PAGE_SIZE,
    }),
    prisma.employee.count({ where }),
  ]);

  const rows: PastWorkerRow[] = employees.map((employee) => ({
    id: employee.id,
    seq: employee.seq,
    fullName: employee.fullName,
    phone: employee.phone,
    departmentName: employee.department.name,
    departmentNameSw: employee.department.nameSw,
    archivedAt: employee.archivedAt?.toISOString() ?? null,
    archiveReason: employee.archiveReason,
  }));

  return (
    <PastWorkersView
      t={t}
      locale={locale}
      initialRows={rows}
      initialTotal={total}
      initialQuery={q}
      initialPage={page}
      print={print}
      savedMessage={params.saved === "archived" ? t.management.employees.archived : null}
    />
  );
}
