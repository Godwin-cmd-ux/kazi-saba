import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { SalaryAdvanceForm } from "@/components/finance/salary-advance-forms";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { employeeNumber } from "@/lib/hr/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.finance.salaryAdvances.newTitle };
}

export default async function NewSalaryAdvancePage() {
  const [{ t }, user] = await Promise.all([getDictionary(), requireUser()]);
  assertPageAccess(user, ["finance.salary_advances.create"]);

  const employees = await prisma.employee.findMany({
    where: { status: "ACTIVE" },
    select: { id: true, fullName: true, seq: true },
    orderBy: { fullName: "asc" },
  });

  return (
    <div className="mx-auto max-w-[900px] space-y-5">
      <PageHeader
        eyebrow={t.finance.eyebrow}
        title={t.finance.salaryAdvances.newTitle}
        description={t.finance.salaryAdvances.newBody}
        backHref="/finance/salary-advances"
        backLabel={t.finance.salaryAdvances.title}
      />
      <SalaryAdvanceForm
        t={t}
        employees={employees.map((employee) => ({
          id: employee.id,
          label: `${employeeNumber(employee.seq)} · ${employee.fullName}`,
        }))}
        cancelHref="/finance/salary-advances"
      />
    </div>
  );
}
