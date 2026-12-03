import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { ExpenseView, type ExpenseRow } from "@/components/finance/expense-view";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.finance.expenses.title };
}

const PAGE_SIZE = 12;
const STATUSES = ["SUBMITTED", "APPROVED", "PAID", "REJECTED"] as const;

export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["finance.expenses.view"]);

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const printing = params.print === "1";
  const page = printing ? 1 : Math.max(1, Number(params.page) || 1);
  const where: Prisma.ExpenseWhereInput = statusParam ? { status: statusParam } : {};

  const [expenses, total] = await Promise.all([
    prisma.expense.findMany({
      where,
      include: {
        department: { select: { name: true } },
        createdBy: { select: { fullName: true } },
      },
      orderBy: [{ expenseDate: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: printing ? undefined : PAGE_SIZE,
    }),
    prisma.expense.count({ where }),
  ]);

  const rows: ExpenseRow[] = expenses.map((expense) => ({
    id: expense.id,
    seq: expense.seq,
    expenseDate: expense.expenseDate.toISOString(),
    payee: expense.payee,
    category: expense.category,
    departmentName: expense.department?.name ?? null,
    creatorName: expense.createdBy?.fullName ?? null,
    amount: expense.amount.toString(),
    status: expense.status,
  }));

  return (
    <ExpenseView
      t={t}
      locale={locale}
      initialExpenses={rows}
      initialTotal={total}
      initialPage={page}
      initialStatus={statusParam ?? ""}
      canCreate={canDo(user, "finance.expenses.create")}
      printMode={printing}
    />
  );
}
