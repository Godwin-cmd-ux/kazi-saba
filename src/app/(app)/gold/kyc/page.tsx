import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { KycView, type KycListRow } from "@/components/gold/kyc-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.gold.kyc.title };
}

const PAGE_SIZE = 12;
const STATUSES = ["PENDING", "VERIFIED", "REJECTED"] as const;

export default async function KycListPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["gold.kyc.view"]);
  const printing = params.print === "1";

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const q = params.q?.trim() ?? "";
  const page = Math.max(1, Number(params.page) || 1);

  const where: Prisma.SellerKycWhereInput = {
    ...(statusParam ? { status: statusParam } : {}),
    ...(q
      ? {
          OR: [
            { legalName: { contains: q, mode: "insensitive" } },
            { idNumber: { contains: q, mode: "insensitive" } },
            { phone: { contains: q, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.sellerKyc.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      skip: printing ? 0 : (page - 1) * PAGE_SIZE,
      take: printing ? undefined : PAGE_SIZE,
    }),
    prisma.sellerKyc.count({ where }),
  ]);

  const viewRows: KycListRow[] = rows.map((row) => ({
    id: row.id,
    seq: row.seq,
    legalName: row.legalName,
    idType: row.idType,
    idNumber: row.idNumber,
    phone: row.phone,
    riskRating: row.riskRating ?? "MEDIUM",
    status: row.status,
    createdAt: row.createdAt ? row.createdAt.toISOString() : "",
  }));

  return (
    <KycView
      t={t}
      locale={locale}
      canCreate={canDo(user, "gold.kyc.create")}
      initialRows={viewRows}
      initialTotal={total}
      initialPage={page}
      initialStatus={statusParam ?? ""}
      initialQuery={q}
      printMode={printing}
    />
  );
}
