import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertDepartmentAccess, assertPageAccess } from "@/lib/hr/access";
import { formatDay } from "@/lib/hr/format";
import { ClearanceView, type ClearanceRow } from "@/components/finance/clearance-view";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.finance.clearance.title };
}

const PAGE_SIZE = 20;
const STATUSES = ["PENDING", "CLEARED", "REJECTED"] as const;

export default async function FinanceClearancePage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; department?: string; q?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertDepartmentAccess(user, "finance");
  assertPageAccess(user, ["finance.clearance.view"]);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const printing = params.print === "1";
  const status = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const department = params.department?.trim() || undefined;
  const q = params.q?.trim().slice(0, 120) || undefined;
  const page = printing ? 1 : Math.max(1, Number(params.page) || 1);

  const where: Prisma.FinanceClearanceWhereInput = {
    ...(status ? { status } : {}),
    ...(department ? { departmentCode: department } : {}),
    ...(q
      ? {
          OR: [
            { description: { contains: q, mode: "insensitive" } },
            { sourceType: { contains: q, mode: "insensitive" } },
            { requestedBy: { fullName: { contains: q, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [departments, pendingCount, rows, total] = await Promise.all([
    prisma.department.findMany({
      select: { code: true, name: true, nameSw: true },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.financeClearance.count({ where: { status: "PENDING" } }),
    prisma.financeClearance.findMany({
      where,
      include: {
        requestedBy: { select: { fullName: true } },
        decidedBy: { select: { fullName: true } },
      },
      orderBy: [{ requestedAt: "desc" }, { seq: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: printing ? undefined : PAGE_SIZE,
    }),
    prisma.financeClearance.count({ where }),
  ]);

  const clearances: ClearanceRow[] = rows.map((row) => ({
    id: row.id,
    seq: row.seq,
    sourceType: row.sourceType,
    sourceId: row.sourceId,
    departmentCode: row.departmentCode,
    description: row.description,
    amount: row.amount.toString(),
    requestedByName: row.requestedBy?.fullName ?? null,
    requestedAt: row.requestedAt.toISOString(),
    status: row.status,
  }));

  return (
    <ClearanceView
      t={t}
      locale={locale}
      initialRows={clearances}
      initialTotal={total}
      initialPending={pendingCount}
      initialPage={page}
      initialFilters={{ status: status ?? "", department: department ?? "", q: q ?? "" }}
      departments={departments.map((item) => ({
        code: item.code,
        label: locale === "sw" ? item.nameSw : item.name,
      }))}
      printedOn={formatDay(new Date(), localeKey)}
      printMode={printing}
    />
  );
}
