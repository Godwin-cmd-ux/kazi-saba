import type { Prisma } from "@prisma/client";
import { computeNssf, computePaye, monthEnd, taxBandsFor } from "./ledger";
import { roundMoney } from "./format";

type Tx = Prisma.TransactionClient;

export class NoPayrollEmployeesError extends Error {
  constructor() {
    super("NO_EMPLOYEES");
    this.name = "NoPayrollEmployeesError";
  }
}

export type ComputedPayrollItem = {
  employeeId: string;
  basicSalary: number;
  grossSalary: number;
  paye: number;
  nssfEmployee: number;
  nssfEmployer: number;
  advanceRecovery: number;
  netSalary: number;
  employerCost: number;
  advanceId: string | null;
};

/**
 * One employee's payroll figures for a period: basic pay, PAYE from the bands
 * in force at the month end, NSSF from the Finance settings, and the next
 * instalment of the oldest advance still being recovered.
 */
export async function computePayrollItem(
  tx: Tx,
  employeeId: string,
  year: number,
  month: number,
): Promise<ComputedPayrollItem | null> {
  const employee = await tx.employee.findUnique({
    where: { id: employeeId },
    select: { id: true, basicSalaryTzs: true, status: true },
  });
  if (!employee || employee.status !== "ACTIVE" || employee.basicSalaryTzs === null) {
    return null;
  }
  const basic = roundMoney(Number(employee.basicSalaryTzs));

  const bands = await taxBandsFor(tx, monthEnd(year, month));
  const settings = await tx.financeSetting.findMany({
    where: { key: { in: ["NSSF_EMPLOYEE_RATE", "NSSF_EMPLOYER_RATE"] } },
  });
  const settingValue = (key: string, fallback: number) =>
    Number(settings.find((setting) => setting.key === key)?.value ?? fallback);
  const employeeRate = settingValue("NSSF_EMPLOYEE_RATE", 0.1);
  const employerRate = settingValue("NSSF_EMPLOYER_RATE", 0.1);

  const advances = await tx.salaryAdvance.findMany({
    where: { employeeId, status: { in: ["PAID", "CLOSED"] } },
    include: {
      recoveries: {
        where: { payrollItem: { run: { status: "POSTED" } } },
        select: { amount: true },
      },
    },
    orderBy: { requestDate: "asc" },
  });

  let advanceId: string | null = null;
  let recovery = 0;
  for (const advance of advances) {
    const recovered = advance.recoveries.reduce((sum, row) => sum + Number(row.amount), 0);
    const outstanding = roundMoney(Number(advance.amount) - recovered);
    if (outstanding <= 0.005) continue;
    const installment = roundMoney(Number(advance.amount) / Math.max(1, advance.recoveryMonths));
    recovery = Math.min(installment, outstanding);
    advanceId = advance.id;
    break;
  }

  const paye = computePaye(basic, bands);
  const nssfEmployee = computeNssf(basic, employeeRate);
  const nssfEmployer = computeNssf(basic, employerRate);
  let net = roundMoney(basic - paye - nssfEmployee - recovery);
  if (net < 0) {
    recovery = roundMoney(Math.max(0, recovery + net));
    net = roundMoney(basic - paye - nssfEmployee - recovery);
  }

  return {
    employeeId,
    basicSalary: basic,
    grossSalary: basic,
    paye,
    nssfEmployee,
    nssfEmployer,
    advanceRecovery: recovery,
    netSalary: net,
    employerCost: roundMoney(basic + nssfEmployer),
    advanceId: recovery > 0 ? advanceId : null,
  };
}

/**
 * Fills a run with one line per active employee who is paid a basic salary.
 * The desktop passes its own id factory so the rows it already queued keep the
 * same ids on the server.
 */
export async function buildPayrollItems(
  tx: Tx,
  runId: string,
  year: number,
  month: number,
  options: { idFor?: (employeeId: string) => string } = {},
): Promise<number> {
  const employees = await tx.employee.findMany({
    where: { status: "ACTIVE", basicSalaryTzs: { not: null } },
    select: { id: true, basicSalaryTzs: true },
    orderBy: { seq: "asc" },
  });
  if (employees.length === 0) throw new NoPayrollEmployeesError();

  for (const employee of employees) {
    const computed = await computePayrollItem(tx, employee.id, year, month);
    if (!computed) continue;
    await tx.payrollItem.create({
      data: {
        ...(options.idFor ? { id: options.idFor(computed.employeeId) } : {}),
        runId,
        employeeId: computed.employeeId,
        basicSalary: String(computed.basicSalary),
        grossSalary: String(computed.grossSalary),
        paye: String(computed.paye),
        nssfEmployee: String(computed.nssfEmployee),
        nssfEmployer: String(computed.nssfEmployer),
        advanceRecovery: String(computed.advanceRecovery),
        netSalary: String(computed.netSalary),
        employerCost: String(computed.employerCost),
        recoveries:
          computed.advanceId && computed.advanceRecovery > 0
            ? {
                create: [
                  {
                    advanceId: computed.advanceId,
                    amount: String(computed.advanceRecovery),
                  },
                ],
              }
            : undefined,
      },
    });
  }

  return employees.length;
}

/** The next instalment for an advance, as a fraction of the payroll month. */
export function payrollItemId(runId: string, employeeId: string): string {
  return `pi-${runId}-${employeeId}`;
}

export function payrollRecoveryId(payrollItem: string): string {
  return `pr-${payrollItem}`;
}
