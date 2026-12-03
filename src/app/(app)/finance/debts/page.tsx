import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { debtorBalances } from "@/lib/finance/ledger";
import { DebtsView, type DebtAccountRow } from "@/components/finance/debts-view";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.finance.debts.title };
}

const TYPES = ["MINER", "CUSTOMER", "SUPPLIER", "OTHER"] as const;

export default async function DebtsPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; saved?: string }>;
}) {
  const [{ t }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertPageAccess(user, ["finance.debts.view"]);

  const typeParam = TYPES.includes(params.type as (typeof TYPES)[number])
    ? (params.type as (typeof TYPES)[number])
    : undefined;
  const where: Prisma.DebtorAccountWhereInput = typeParam ? { type: typeParam } : {};

  const accounts = await prisma.debtorAccount.findMany({
    where,
    include: { _count: { select: { transactions: true } } },
    orderBy: { name: "asc" },
  });
  const balances = await debtorBalances(prisma, accounts.map((account) => account.id));

  const rows: DebtAccountRow[] = accounts.map((account) => ({
    id: account.id,
    seq: account.seq,
    name: account.name,
    type: account.type,
    phone: account.phone,
    transactionCount: account._count.transactions,
    balance: String(balances.get(account.id) ?? 0),
  }));

  return (
    <DebtsView
      t={t}
      initialAccounts={rows}
      initialType={typeParam ?? ""}
      canManage={canDo(user, "finance.debts.manage")}
      savedDeleted={params.saved === "debtorDeleted"}
    />
  );
}
