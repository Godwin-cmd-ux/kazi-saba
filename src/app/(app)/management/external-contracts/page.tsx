import type { Metadata } from "next";
import { ExternalContractCategory, ExternalContractStatus, type Prisma } from "@prisma/client";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, assertDepartmentAccess, canDo } from "@/lib/hr/access";
import { todayUtc } from "@/lib/hr/format";
import {
  ExternalContractsView,
  type ExternalContractFilterState,
} from "@/components/hr/external-contracts-view";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.externalContracts.title };
}

const PAGE_SIZE = 15;
const STATUSES = ["DRAFT", "ACTIVE", "COMPLETED", "TERMINATED", "ARCHIVED", "ALL"] as const;
const CATEGORIES = ["SUPPLIER", "CONTRACTOR", "SERVICE_PROVIDER", "CONSULTANT", "PARTNER", "OTHER"] as const;

export default async function ExternalContractsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; category?: string; expiring?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertDepartmentAccess(user, "management");
  assertPageAccess(user, ["management.external_contracts.view"]);
  const q = (params.q ?? "").trim();
  const requestedStatus = STATUSES.includes(params.status as (typeof STATUSES)[number]) ? params.status! : "ACTIVE";
  const category = params.category && CATEGORIES.includes(params.category as (typeof CATEGORIES)[number])
    ? params.category as (typeof CATEGORIES)[number]
    : undefined;
  const expiring = params.expiring === "1";
  const status = expiring ? "ACTIVE" : requestedStatus;
  const print = params.print === "1";
  const page = Math.max(1, Number(params.page) || 1);
  const where: Prisma.ExternalContractWhereInput = {};
  if (status !== "ALL") where.status = status as ExternalContractStatus;
  if (category) where.category = category as ExternalContractCategory;
  if (expiring) {
    where.status = "ACTIVE";
    where.endDate = { gte: todayUtc(), lte: new Date(todayUtc().getTime() + 60 * 86_400_000) };
  }
  if (q) {
    where.OR = [
      { title: { contains: q, mode: "insensitive" } },
      { reference: { contains: q, mode: "insensitive" } },
      { externalParty: { contains: q, mode: "insensitive" } },
    ];
  }
  const [contracts, total] = await Promise.all([
    prisma.externalContract.findMany({
      where,
      orderBy: [{ status: "asc" }, { endDate: "asc" }, { createdAt: "desc" }],
      skip: print ? 0 : (page - 1) * PAGE_SIZE,
      take: print ? undefined : PAGE_SIZE,
    }),
    prisma.externalContract.count({ where }),
  ]);

  const filters: ExternalContractFilterState = {
    q,
    status: status as ExternalContractFilterState["status"],
    category: category ?? "",
    expiring,
    page,
  };

  return (
    <ExternalContractsView
      t={t}
      locale={locale}
      print={print}
      initialContracts={contracts.map((contract) => ({
        id: contract.id,
        seq: contract.seq,
        reference: contract.reference,
        title: contract.title,
        externalParty: contract.externalParty,
        category: contract.category,
        startDate: contract.startDate.toISOString(),
        endDate: contract.endDate?.toISOString() ?? null,
        valueTzs: contract.valueTzs === null ? null : String(contract.valueTzs),
        status: contract.status,
        createdAt: contract.createdAt.toISOString(),
      }))}
      initialTotal={total}
      initialPage={page}
      initialFilters={filters}
      canCreate={canDo(user, "management.external_contracts.create")}
    />
  );
}
