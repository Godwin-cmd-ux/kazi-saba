import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { ExpenseForm } from "@/components/finance/expense-forms";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.finance.expenses.newTitle };
}

export default async function NewExpensePage() {
  const [{ t, locale }, user] = await Promise.all([getDictionary(), requireUser()]);
  assertPageAccess(user, ["finance.expenses.create"]);

  const departments = await prisma.department.findMany({
    select: { id: true, name: true, nameSw: true },
    orderBy: { sortOrder: "asc" },
  });

  return (
    <div className="mx-auto max-w-[1000px] space-y-5">
      <PageHeader
        eyebrow={t.finance.eyebrow}
        title={t.finance.expenses.newTitle}
        description={t.finance.expenses.newBody}
        backHref="/finance/expenses"
        backLabel={t.finance.expenses.title}
      />
      <ExpenseForm
        t={t}
        departments={departments.map((department) => ({
          id: department.id,
          label: locale === "sw" ? department.nameSw : department.name,
        }))}
        cancelHref="/finance/expenses"
      />
    </div>
  );
}
