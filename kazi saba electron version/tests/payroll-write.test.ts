import assert from "node:assert/strict";
import test from "node:test";
import {
  buildPayrollRows,
  computeNssf,
  computePaye,
  missingSalaryData,
  payrollClearanceRow,
  payrollFigures,
  payrollItemId,
  payrollNetTotal,
  payrollPostedRow,
  payrollSubmittedRow,
  PayrollWriteError,
  parsePayrollGenerateInput,
  recoveredByAdvance,
  taxBandsFor,
} from "../src/desktop/payroll-write.js";

const bands = [
  { id: "b1", effectiveFrom: "2026-07-01", sortOrder: 1, lowerBound: "0", upperBound: "270000", fixedAmount: "0", rate: "0" },
  { id: "b2", effectiveFrom: "2026-07-01", sortOrder: 2, lowerBound: "270000", upperBound: "520000", fixedAmount: "0", rate: "0.08" },
  { id: "b3", effectiveFrom: "2026-07-01", sortOrder: 3, lowerBound: "520000", upperBound: null, fixedAmount: "20000", rate: "0.2" },
  { id: "b0", effectiveFrom: "2025-01-01", sortOrder: 1, lowerBound: "0", upperBound: null, fixedAmount: "0", rate: "0.05" },
];

const employees = [
  { id: "emp-1", seq: 1, status: "ACTIVE", basicSalaryTzs: "600000" },
  { id: "emp-2", seq: 2, status: "ACTIVE", basicSalaryTzs: "260000" },
];

test("PAYE and NSSF follow the bands in force and the settings", () => {
  const current = taxBandsFor(bands, "2026-12-31");
  assert.equal(current.length, 3);
  assert.equal(computePaye(600000, current), 36000);
  assert.equal(computePaye(260000, current), 0);
  assert.equal(computePaye(0, current), 0);

  const older = taxBandsFor(bands, "2025-06-30");
  assert.equal(older.length, 1);
  assert.equal(computePaye(600000, older), 30000);
  assert.deepEqual(taxBandsFor(bands, "2024-12-31"), []);

  assert.equal(computeNssf(600000, 0.1), 60000);
  assert.equal(computeNssf(-5, 0.1), 0);
});

test("an advance is recovered from the oldest unpaid instalment", () => {
  const figures = payrollFigures({
    employeeId: "emp-1",
    basicSalary: 600000,
    bands: taxBandsFor(bands, "2026-12-31"),
    employeeRate: 0.1,
    employerRate: 0.1,
    advances: [
      { id: "adv-old", amount: 300000, recoveryMonths: 3, requestDate: "2026-01-05", recovered: 300000 },
      { id: "adv-new", amount: 200000, recoveryMonths: 2, requestDate: "2026-06-01", recovered: 0 },
    ],
  });
  assert.equal(figures.advanceId, "adv-new");
  assert.equal(figures.advanceRecovery, 100000);
  assert.equal(figures.paye, 36000);
  assert.equal(figures.nssfEmployee, 60000);
  assert.equal(figures.netSalary, 404000);
  assert.equal(figures.employerCost, 660000);
});

test("a recovery never takes the net pay below zero", () => {
  const figures = payrollFigures({
    employeeId: "emp-1",
    basicSalary: 100000,
    bands: taxBandsFor(bands, "2026-12-31"),
    employeeRate: 0.1,
    employerRate: 0.1,
    advances: [
      { id: "adv", amount: 900000, recoveryMonths: 1, requestDate: "2026-01-01", recovered: 0 },
    ],
  });
  assert.equal(figures.netSalary, 0);
  assert.equal(figures.advanceRecovery, 90000);
});

test("only posted runs count as recovered", () => {
  const recovered = recoveredByAdvance(
    [
      { advanceId: "adv-1", payrollItemId: "pi-1", amount: "50000" },
      { advanceId: "adv-1", payrollItemId: "pi-2", amount: "25000" },
      { advanceId: "adv-2", payrollItemId: "pi-2", amount: "90000" },
    ],
    [
      { id: "pi-1", runId: "run-posted" },
      { id: "pi-2", runId: "run-draft" },
    ],
    [
      { id: "run-posted", status: "POSTED" },
      { id: "run-draft", status: "DRAFT" },
    ],
  );
  assert.equal(recovered.get("adv-1"), 50000);
  assert.equal(recovered.get("adv-2"), undefined);
});

test("a draft run is built from the paid employees and refused without salaries", () => {
  const rows = buildPayrollRows({
    runId: "run-1",
    year: 2026,
    month: 12,
    employees,
    bands,
    settings: [],
    advances: [
      { id: "adv-1", employeeId: "emp-1", status: "PAID", amount: "200000", recoveryMonths: "2", requestDate: "2026-11-01" },
    ],
    recoveries: [],
    items: [],
    runs: [],
  });
  assert.equal(rows.items.length, 2);
  assert.equal(rows.recoveries.length, 1);
  assert.equal(rows.recoveries[0].advanceId, "adv-1");
  assert.equal(rows.items[0].id, payrollItemId("run-1", "emp-1"));
  assert.equal(rows.items[0].advanceRecovery, "100000");
  assert.equal(rows.items[1].advanceRecovery, "0");
  assert.equal(payrollNetTotal(rows.items), 404000 + 234000);

  assert.equal(missingSalaryData(employees), false);
  assert.equal(missingSalaryData([{ id: "emp-3", status: "ACTIVE" }]), true);
  assert.throws(
    () =>
      buildPayrollRows({
        runId: "run-1",
        year: 2026,
        month: 12,
        employees: [{ id: "emp-3", status: "ACTIVE" }],
        bands,
        settings: [],
        advances: [],
        recoveries: [],
        items: [],
        runs: [],
      }),
    PayrollWriteError,
  );
});

test("payroll input, patches and the claim carry the website's shape", () => {
  assert.deepEqual(parsePayrollGenerateInput({ year: 2026, month: 12, notes: "  " }), {
    year: 2026,
    month: 12,
    notes: null,
  });
  assert.throws(() => parsePayrollGenerateInput({ year: 2026, month: 13 }), PayrollWriteError);
  assert.throws(() => parsePayrollGenerateInput({ year: 1999, month: 1 }), PayrollWriteError);

  assert.deepEqual(payrollSubmittedRow("2026-12-01T00:00:00.000Z"), {
    status: "SUBMITTED",
    submittedAt: "2026-12-01T00:00:00.000Z",
  });
  assert.deepEqual(payrollPostedRow("2026-12-02T00:00:00.000Z", "user-1"), {
    status: "POSTED",
    postedById: "user-1",
    postedAt: "2026-12-02T00:00:00.000Z",
  });

  const clearance = payrollClearanceRow({
    runId: "run-1",
    year: 2026,
    month: 12,
    netTotal: 612000,
    requestedById: "user-1",
  });
  assert.equal(clearance.id, "fc-run-1");
  assert.equal(clearance.sourceType, "payroll_run");
  assert.equal(clearance.description, "Payroll 2026-12");
  assert.equal(clearance.amount, "612000");
});
