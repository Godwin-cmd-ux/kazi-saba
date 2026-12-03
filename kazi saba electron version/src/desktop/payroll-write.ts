export class PayrollWriteError extends Error {
  readonly fieldErrors: Record<string, string[]>;

  constructor(message: string, fieldErrors: Record<string, string[]> = {}) {
    super(message);
    this.name = "PayrollWriteError";
    this.fieldErrors = fieldErrors;
  }
}

export type PayeBand = {
  lowerBound: number;
  upperBound: number | null;
  fixedAmount: number;
  rate: number;
};

type Row = Record<string, unknown>;

export type PayrollGenerateInput = {
  year: number;
  month: number;
  notes: string | null;
};

function num(value: unknown): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function computePaye(taxable: number, bands: PayeBand[]): number {
  if (taxable <= 0 || bands.length === 0) return 0;
  const sorted = [...bands].sort((a, b) => a.lowerBound - b.lowerBound);
  let band = sorted[0];
  for (const candidate of sorted) {
    if (taxable >= candidate.lowerBound) band = candidate;
  }
  const upper = band.upperBound ?? taxable;
  const amount = band.fixedAmount + band.rate * Math.max(0, Math.min(taxable, upper) - band.lowerBound);
  return round2(Math.max(0, amount));
}

export function computeNssf(gross: number, rate: number): number {
  return round2(Math.max(0, gross) * Math.max(0, rate));
}

/** The bands in force at the period end, exactly as the server picks them. */
export function taxBandsFor(bands: Row[], onIso: string): PayeBand[] {
  const dated = bands
    .map((row) => ({ row, effectiveFrom: String(row.effectiveFrom ?? "").slice(0, 10) }))
    .filter((entry) => entry.effectiveFrom && entry.effectiveFrom <= onIso);
  if (dated.length === 0) return [];
  const latest = dated.reduce((best, entry) => (entry.effectiveFrom > best ? entry.effectiveFrom : best), "");
  return bands
    .filter((row) => String(row.effectiveFrom ?? "").slice(0, 10) === latest)
    .sort((a, b) => num(a.sortOrder) - num(b.sortOrder))
    .map((row) => ({
      lowerBound: num(row.lowerBound),
      upperBound: row.upperBound === null || row.upperBound === undefined ? null : num(row.upperBound),
      fixedAmount: num(row.fixedAmount),
      rate: num(row.rate),
    }));
}

export function monthEndIso(year: number, month: number): string {
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

export function nssfRates(settings: Row[]): { employee: number; employer: number } {
  const value = (key: string, fallback: number) => {
    const row = settings.find((setting) => String(setting.key) === key);
    return row ? num(row.value) : fallback;
  };
  return {
    employee: value("NSSF_EMPLOYEE_RATE", 0.1),
    employer: value("NSSF_EMPLOYER_RATE", 0.1),
  };
}

export function payrollItemId(runId: string, employeeId: string): string {
  return `pi-${runId}-${employeeId}`;
}

export function payrollRecoveryId(itemId: string): string {
  return `pr-${itemId}`;
}

/**
 * True when this computer holds the salary figures payroll needs. Employees the
 * signed-in user may not see the salary of arrive without the field at all, and
 * a run built from those rows would quietly leave people out — so it is refused
 * instead of being approximated.
 */
export function missingSalaryData(employees: Row[]): boolean {
  return employees.some(
    (row) => String(row.status) === "ACTIVE" && row.basicSalaryTzs === undefined,
  );
}

export type PayrollItemFigures = {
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

/** One employee's figures for the period, following the server's order of work. */
export function payrollFigures(input: {
  employeeId: string;
  basicSalary: number;
  bands: PayeBand[];
  employeeRate: number;
  employerRate: number;
  advances: Array<{
    id: string;
    amount: number;
    recoveryMonths: number;
    requestDate: string;
    recovered: number;
  }>;
}): PayrollItemFigures {
  const basic = round2(input.basicSalary);
  const paye = computePaye(basic, input.bands);
  const nssfEmployee = computeNssf(basic, input.employeeRate);
  const nssfEmployer = computeNssf(basic, input.employerRate);

  let advanceId: string | null = null;
  let recovery = 0;
  const advances = [...input.advances].sort((a, b) =>
    a.requestDate === b.requestDate ? a.id.localeCompare(b.id) : a.requestDate < b.requestDate ? -1 : 1,
  );
  for (const advance of advances) {
    const outstanding = round2(advance.amount - advance.recovered);
    if (outstanding <= 0.005) continue;
    const installment = round2(advance.amount / Math.max(1, advance.recoveryMonths));
    recovery = Math.min(installment, outstanding);
    advanceId = advance.id;
    break;
  }

  let net = round2(basic - paye - nssfEmployee - recovery);
  if (net < 0) {
    recovery = round2(Math.max(0, recovery + net));
    net = round2(basic - paye - nssfEmployee - recovery);
  }

  return {
    employeeId: input.employeeId,
    basicSalary: basic,
    grossSalary: basic,
    paye,
    nssfEmployee,
    nssfEmployer,
    advanceRecovery: recovery,
    netSalary: net,
    employerCost: round2(basic + nssfEmployer),
    advanceId: recovery > 0 ? advanceId : null,
  };
}

/**
 * Recoveries count against an advance only once the run that withheld them has
 * been posted — the same rule the server applies.
 */
export function recoveredByAdvance(
  recoveries: Row[],
  items: Row[],
  runs: Row[],
): Map<string, number> {
  const runStatus = new Map(runs.map((run) => [String(run.id), String(run.status)]));
  const itemRun = new Map(items.map((item) => [String(item.id), String(item.runId)]));
  const recovered = new Map<string, number>();
  for (const row of recoveries) {
    const runId = itemRun.get(String(row.payrollItemId));
    if (!runId || runStatus.get(runId) !== "POSTED") continue;
    const advanceId = String(row.advanceId);
    recovered.set(advanceId, round2((recovered.get(advanceId) ?? 0) + num(row.amount)));
  }
  return recovered;
}

export type PayrollRows = { items: Row[]; recoveries: Row[] };

/** The whole draft: one line per paid, active employee, plus their recoveries. */
export function buildPayrollRows(input: {
  runId: string;
  year: number;
  month: number;
  employees: Row[];
  bands: Row[];
  settings: Row[];
  advances: Row[];
  recoveries: Row[];
  items: Row[];
  runs: Row[];
}): PayrollRows {
  if (missingSalaryData(input.employees)) {
    throw new PayrollWriteError(
      "This computer does not have the salary figures payroll needs. Run payroll while connected.",
    );
  }
  const paid = input.employees
    .filter((row) => String(row.status) === "ACTIVE" && row.basicSalaryTzs !== null && row.basicSalaryTzs !== undefined)
    .sort((a, b) => num(a.seq) - num(b.seq));
  if (paid.length === 0) {
    throw new PayrollWriteError("There are no active employees with a basic salary.");
  }

  const bands = taxBandsFor(input.bands, monthEndIso(input.year, input.month));
  const rates = nssfRates(input.settings);
  const recovered = recoveredByAdvance(input.recoveries, input.items, input.runs);

  const items: Row[] = [];
  const recoveries: Row[] = [];
  for (const employee of paid) {
    const employeeId = String(employee.id);
    const advances = input.advances
      .filter((row) => String(row.employeeId) === employeeId && ["PAID", "CLOSED"].includes(String(row.status)))
      .map((row) => ({
        id: String(row.id),
        amount: num(row.amount),
        recoveryMonths: num(row.recoveryMonths) || 1,
        requestDate: String(row.requestDate ?? "").slice(0, 10),
        recovered: recovered.get(String(row.id)) ?? 0,
      }));
    const figures = payrollFigures({
      employeeId,
      basicSalary: num(employee.basicSalaryTzs),
      bands,
      employeeRate: rates.employee,
      employerRate: rates.employer,
      advances,
    });
    const itemId = payrollItemId(input.runId, employeeId);
    items.push({
      id: itemId,
      runId: input.runId,
      employeeId,
      basicSalary: String(figures.basicSalary),
      grossSalary: String(figures.grossSalary),
      paye: String(figures.paye),
      nssfEmployee: String(figures.nssfEmployee),
      nssfEmployer: String(figures.nssfEmployer),
      advanceRecovery: String(figures.advanceRecovery),
      netSalary: String(figures.netSalary),
      employerCost: String(figures.employerCost),
    });
    if (figures.advanceId && figures.advanceRecovery > 0) {
      recoveries.push({
        id: payrollRecoveryId(itemId),
        advanceId: figures.advanceId,
        payrollItemId: itemId,
        amount: String(figures.advanceRecovery),
      });
    }
  }
  return { items, recoveries };
}

export function payrollNetTotal(items: Row[]): number {
  return round2(items.reduce((sum, item) => sum + num(item.netSalary), 0));
}

export function parsePayrollGenerateInput(input: unknown): PayrollGenerateInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new PayrollWriteError("Invalid payroll payload");
  }
  const raw = input as Record<string, unknown>;
  const year = Number(raw.year);
  const month = Number(raw.month);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    throw new PayrollWriteError("Select a valid payroll year.", { year: ["Select a valid payroll year."] });
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new PayrollWriteError("Select a valid payroll month.", { month: ["Select a valid payroll month."] });
  }
  const notes = typeof raw.notes === "string" ? raw.notes.trim() : "";
  if (notes.length > 500) throw new PayrollWriteError("The note is too long.");
  return { year, month, notes: notes.length > 0 ? notes : null };
}

export function payrollRunRowFromInput(
  input: PayrollGenerateInput,
  options: { createdById: string },
): Row {
  return {
    year: input.year,
    month: input.month,
    notes: input.notes,
    status: "DRAFT",
    createdById: options.createdById,
  };
}

export function parsePayrollRunActionInput(input: unknown): { runId: string } {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new PayrollWriteError("Invalid payroll payload");
  }
  const raw = input as Record<string, unknown>;
  const runId = typeof raw.runId === "string" ? raw.runId.trim() : "";
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(runId)) throw new PayrollWriteError("Invalid payroll run id");
  return { runId };
}

export function payrollSubmittedRow(now: string): Row {
  return { status: "SUBMITTED", submittedAt: now };
}

export function payrollPostedRow(now: string, userId: string): Row {
  return { status: "POSTED", postedById: userId, postedAt: now };
}

export function payrollClearanceRow(input: {
  runId: string;
  year: number;
  month: number;
  netTotal: number;
  requestedById: string;
}): Row {
  return {
    id: `fc-${input.runId}`,
    sourceType: "payroll_run",
    sourceId: input.runId,
    departmentCode: "FIN",
    description: `Payroll ${input.year}-${String(input.month).padStart(2, "0")}`,
    amount: String(input.netTotal),
    status: "PENDING",
    requestedById: input.requestedById,
  };
}
