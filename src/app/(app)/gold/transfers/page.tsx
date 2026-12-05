import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { TransfersView, type TransferListRow } from "@/components/gold/transfers-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.gold.transfers.title };
}

const PAGE_SIZE = 12;
const STATUSES = ["IN_TRANSIT", "RECEIVED"] as const;

export default async function TransfersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["gold.transfers.view"]);
  const printing = params.print === "1";

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const page = printing ? 1 : Math.max(1, Number(params.page) || 1);

  const where: Prisma.GoldTransferWhereInput = statusParam ? { status: statusParam } : {};
  const [rows, total] = await Promise.all([
    prisma.goldTransfer.findMany({
      where,
      include: {
        fromLocation: { select: { name: true } },
        toLocation: { select: { name: true } },
      },
      orderBy: [{ transferDate: "desc" }, { createdAt: "desc" }],
      skip: printing ? 0 : (page - 1) * PAGE_SIZE,
      take: printing ? undefined : PAGE_SIZE,
    }),
    prisma.goldTransfer.count({ where }),
  ]);

  const viewRows: TransferListRow[] = rows.map((row) => ({
    id: row.id,
    seq: row.seq,
    transferDate: row.transferDate.toISOString(),
    fromName: row.fromLocation.name,
    toName: row.toLocation.name,
    fineWeight: Number(row.fineWeight),
    status: row.status,
    createdAt: row.createdAt.toISOString(),
  }));

  return (
    <TransfersView
      t={t}
      locale={locale}
      canCreate={canDo(user, "gold.transfers.create")}
      initialRows={viewRows}
      initialTotal={total}
      initialPage={page}
      initialStatus={statusParam ?? ""}
      printMode={printing}
    />
  );
}
