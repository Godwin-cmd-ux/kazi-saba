import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { debtorBalances } from "@/lib/finance/ledger";
import { MinerAdvancesView } from "@/components/finance/miner-advances-view";
import type { DebtAccountRow } from "@/components/finance/debts-view";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.finance.minerAdvances.title };
}

export default async function MinerAdvancesPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string }>;
}) {
  const [{ t }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertPageAccess(user, ["finance.miner_advances.view"]);

  const accounts = await prisma.debtorAccount.findMany({
    where: { type: "MINER" },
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
    <MinerAdvancesView
      t={t}
      initialAccounts={rows}
      canCreate={canDo(user, "finance.miner_advances.create")}
      savedDeleted={params.saved === "debtorDeleted"}
    />
  );
}
