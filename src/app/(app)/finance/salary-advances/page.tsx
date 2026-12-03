import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { salaryAdvanceBalances } from "@/lib/finance/ledger";
import { actualSalaryAdvanceOutstanding } from "@/lib/finance/visibility";
import { SalaryAdvancesView, type SalaryAdvanceRow } from "@/components/finance/salary-advances-view";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.finance.salaryAdvances.title };
}

const PAGE_SIZE = 12;
const STATUSES = ["PENDING", "APPROVED", "PAID", "CLOSED", "REJECTED"] as const;

export default async function SalaryAdvancesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["finance.salary_advances.view"]);

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const printing = params.print === "1";
  const page = printing ? 1 : Math.max(1, Number(params.page) || 1);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const where: Prisma.SalaryAdvanceWhereInput = statusParam ? { status: statusParam } : {};

  const [advances, total] = await Promise.all([
    prisma.salaryAdvance.findMany({
      where,
      include: {
        employee: { select: { fullName: true, seq: true } },
      },
      orderBy: [{ requestDate: "desc" }, { seq: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: printing ? undefined : PAGE_SIZE,
    }),
    prisma.salaryAdvance.count({ where }),
  ]);
  const balances = await salaryAdvanceBalances(
    prisma,
    advances
      .filter((advance) => advance.status === "PAID" || advance.status === "CLOSED")
      .map((advance) => advance.id),
  );

  const rows: SalaryAdvanceRow[] = advances.map((advance) => ({
    id: advance.id,
    seq: advance.seq,
    employeeId: advance.employeeId,
    employeeName: advance.employee.fullName,
    employeeSeq: advance.employee.seq,
    requestDate: advance.requestDate.toISOString().slice(0, 10),
    recoveryMonths: advance.recoveryMonths,
    amount: String(Number(advance.amount)),
    balance: String(
      actualSalaryAdvanceOutstanding(advance.status, balances.get(advance.id)),
    ),
    status: advance.status,
  }));

  return (
    <SalaryAdvancesView
      t={t}
      localeKey={localeKey}
      initialRows={rows}
      initialStatus={statusParam ?? ""}
      initialTotal={total}
      initialPage={page}
      canCreate={canDo(user, "finance.salary_advances.create")}
      printMode={printing}
    />
  );
}
