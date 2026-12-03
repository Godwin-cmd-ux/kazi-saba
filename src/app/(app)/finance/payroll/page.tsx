import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { toAmount } from "@/lib/finance/format";
import { PayrollView, type PayrollRunRow } from "@/components/finance/payroll-view";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.finance.payroll.title };
}

export default async function PayrollPage({
  searchParams,
}: {
  searchParams: Promise<{ print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  const printing = params.print === "1";
  assertPageAccess(user, ["finance.payroll.view"]);

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const runs = await prisma.payrollRun.findMany({
    include: {
      items: { select: { grossSalary: true, netSalary: true } },
    },
    orderBy: [{ year: "desc" }, { month: "desc" }],
    take: printing ? undefined : 24,
  });

  const rows: PayrollRunRow[] = runs.map((run) => ({
    id: run.id,
    seq: run.seq,
    year: run.year,
    month: run.month,
    status: run.status,
    employeeCount: run.items.length,
    gross: String(run.items.reduce((sum, item) => sum + toAmount(item.grossSalary), 0)),
    net: String(run.items.reduce((sum, item) => sum + toAmount(item.netSalary), 0)),
  }));

  return (
    <PayrollView
      t={t}
      localeKey={localeKey}
      initialRuns={rows}
      canCreate={canDo(user, "finance.payroll.create")}
    />
  );
}
