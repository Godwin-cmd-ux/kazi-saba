import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { todayUtc } from "@/lib/hr/format";
import { ContractsView, type ContractFilterState } from "@/components/hr/contracts-view";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.contracts.title };
}

const PAGE_SIZE = 12;

export default async function ContractsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; filter?: string; page?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertPageAccess(user, ["management.contracts.view"]);

  const q = (params.q ?? "").trim();
  const filter = params.filter === "expiring" ? "expiring" : "";
  const requestedStatus =
    params.status === "RENEWED" || params.status === "TERMINATED" || params.status === "ALL"
      ? params.status
      : "ACTIVE";
  const status = filter === "expiring" ? "ACTIVE" : requestedStatus;
  const page = Math.max(1, Number(params.page) || 1);
  const today = todayUtc();
  const soon = new Date(today.getTime() + 60 * 86_400_000);

  const where: Prisma.EmploymentContractWhereInput = {};
  if (status !== "ALL") where.status = status as "ACTIVE" | "RENEWED" | "TERMINATED";
  if (filter === "expiring") {
    where.status = "ACTIVE";
    where.endDate = { gte: today, lte: soon };
  }
  if (q) {
    const seqMatch = /^ks[- ]?ctr[- ]?[0-9-]*?0*(\d+)$/i.exec(q)?.[1] ?? (/^\d+$/.test(q) ? q : null);
    where.OR = [
      { employee: { fullName: { contains: q, mode: "insensitive" } } },
      ...(seqMatch ? [{ seq: Number(seqMatch) }] : []),
    ];
  }

  const [contracts, total] = await Promise.all([
    prisma.employmentContract.findMany({
      where,
      include: { employee: true },
      orderBy: [{ status: "asc" }, { startDate: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    prisma.employmentContract.count({ where }),
  ]);

  const filters: ContractFilterState = {
    q,
    status: status as ContractFilterState["status"],
    expiring: filter === "expiring",
    page,
  };

  return (
    <ContractsView
      t={t}
      locale={locale}
      initialContracts={contracts.map((contract) => ({
        id: contract.id,
        seq: contract.seq,
        employeeId: contract.employeeId,
        employeeName: contract.employee.fullName,
        version: contract.version,
        startDate: contract.startDate.toISOString(),
        endDate: contract.endDate?.toISOString() ?? null,
        status: contract.status,
      }))}
      initialTotal={total}
      initialPage={page}
      initialFilters={filters}
      canCreate={canDo(user, "management.contracts.create")}
    />
  );
}
