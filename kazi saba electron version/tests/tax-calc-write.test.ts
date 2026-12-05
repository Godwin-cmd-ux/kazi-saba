import assert from "node:assert/strict";
import test from "node:test";
import { calculateCompanyTax, type CompanyTaxProfile, type EffectiveTaxRule } from "../src/desktop/tax-engine.js";
import {
  duplicateCalculation,
  localCalculationRow,
  parseTaxCalculationInput,
  TaxWriteError,
} from "../src/desktop/tax-write.js";

const profile: CompanyTaxProfile = {
  legalName: "KAZISABA Mining Company Limited",
  tin: "123-456-789",
  jurisdiction: "TANZANIA_MAINLAND",
  taxYearStartMonth: 1,
  configuration: {
    residence: "MAINLAND_RESIDENT",
    vatRegistration: true,
    vatRegistrationNumber: "VAT-0001",
    withholdingClasses: ["wht_professional_resident"],
    payrollHeadcount: 12,
  },
};

function rule(overrides: Partial<EffectiveTaxRule> = {}): EffectiveTaxRule {
  return {
    id: "rule-1",
    key: "cit_standard_30",
    taxType: "CIT",
    label: "CIT standard 30%",
    rate: 0.3,
    effectiveFrom: "2026-01-01T00:00:00.000Z",
    effectiveTo: null,
    threshold: 0,
    configuration: { allowedResidence: ["MAINLAND_RESIDENT"] },
    sourceTitle: "TRA",
    sourceUrl: "https://www.tra.go.tz/rates",
    notes: null,
    isActive: true,
    ...overrides,
  };
}

const citInputs = {
  periodStart: "2026-01-01",
  periodEnd: "2026-12-31",
  totalIncome: 1_000_000_000,
  deductibleExpenses: 400_000_000,
  capitalAllowances: 50_000_000,
  nonDeductibleAddbacks: 10_000_000,
  otherAdjustments: 0,
  eligibleLossesBroughtForward: 100_000_000,
  eligibleTaxCredits: 5_000_000,
  lossEligibilityConfirmed: true,
  incomeClassificationConfirmed: true,
  lossReliefRegime: "GENERAL",
};

test("the mirrored CIT engine values an estimate the way the server does", () => {
  const result = calculateCompanyTax("CIT", rule(), profile, citInputs);
  assert.equal(result.baseAmount, 1_000_000_000);
  assert.equal(result.deductions, 450_000_000);
  assert.equal(result.adjustments, 10_000_000);
  assert.equal(result.taxableAmount, 460_000_000);
  assert.equal(result.estimatedAmount, 133_000_000);
});

test("VAT, WHT and SDL follow the same engine", () => {
  const vat = calculateCompanyTax(
    "VAT",
    rule({ id: "rule-vat", key: "vat_standard_18", taxType: "VAT", rate: 0.18, configuration: {} }),
    profile,
    {
      periodStart: "2026-11-01",
      periodEnd: "2026-11-30",
      salesAmount: 1_180_000,
      salesIncludeVat: true,
      allowableInputTaxCredits: 20_000,
      otherOutputTax: 0,
      otherVatAdjustments: 0,
      withheldOutputTax: 0,
    },
  );
  assert.equal(vat.baseAmount, 1_000_000);
  assert.equal(vat.estimatedAmount, 160_000);

  const wht = calculateCompanyTax(
    "WHT",
    rule({
      id: "rule-wht",
      key: "wht_professional_resident",
      taxType: "WHT",
      rate: 0.1,
      configuration: {
        paymentCategory: "PROFESSIONAL_INDEPENDENT_SERVICES",
        expectedResidence: "RESIDENT",
      },
    }),
    profile,
    {
      periodStart: "2026-11-01",
      periodEnd: "2026-11-30",
      grossPayment: 1_000_000,
      exemptPortion: 0,
      recipientResidence: "RESIDENT",
      paymentCategory: "PROFESSIONAL_INDEPENDENT_SERVICES",
      withholdingClassConfirmed: true,
      treatyReliefChecked: true,
    },
  );
  assert.equal(wht.estimatedAmount, 100_000);

  const sdl = calculateCompanyTax(
    "SDL",
    rule({ id: "rule-sdl", key: "sdl_standard", taxType: "SDL", rate: 0.035, configuration: { minimumEmployees: 10 } }),
    profile,
    {
      periodStart: "2026-11-01",
      periodEnd: "2026-11-30",
      grossEmoluments: 100_000_000,
    },
  );
  assert.equal(sdl.estimatedAmount, 3_500_000);
});

test("an incomplete profile or a period the rule does not cover is refused", () => {
  assert.throws(
    () => calculateCompanyTax("CIT", rule(), { ...profile, tin: "" }, citInputs),
    /Complete institution configuration: tin/,
  );
  assert.throws(
    () => calculateCompanyTax("CIT", rule(), profile, { ...citInputs, periodEnd: "2026-11-30" }),
    /CIT must cover one complete configured tax year/,
  );
  assert.throws(
    () =>
      calculateCompanyTax(
        "VAT",
        rule({ key: "vat_standard_18", taxType: "VAT", rate: 0.18, configuration: {} }),
        { ...profile, configuration: { ...profile.configuration, vatRegistration: false } },
        { periodStart: "2026-11-01", periodEnd: "2026-11-30", salesAmount: 1000 },
      ),
    /Complete institution configuration: vatRegistration/,
  );
});

test("an estimate is parsed, valued and queued with the server's own payload", () => {
  const parsed = parseTaxCalculationInput({
    taxType: "CIT",
    ruleKey: "cit_standard_30",
    periodStart: "2026-01-01",
    periodEnd: "2026-12-31",
    notes: "  Year end  ",
    inputs: { ...citInputs, totalIncome: "1000000000", extraColumn: "ignored" },
  });
  assert.equal(parsed.notes, "Year end");
  assert.equal(parsed.inputs.totalIncome, 1_000_000_000);
  assert.equal(parsed.inputs.periodStart, "2026-01-01");
  assert.equal("extraColumn" in parsed.inputs, false);

  const { row, serverPayload } = localCalculationRow(parsed, rule(), profile, {
    id: "calc-local-1",
    userId: "user-1",
  });
  assert.equal(row.status, "ESTIMATED");
  assert.equal(row.estimatedAmount, "133000000");
  assert.equal(row.ruleId, "rule-1");
  assert.equal(row.createdById, "user-1");
  assert.equal(row.notes, "Year end");
  const snapshot = row.ruleSnapshot as Record<string, unknown>;
  assert.equal(snapshot.engineVersion, 2);
  assert.equal((snapshot.rule as Record<string, unknown>).key, "cit_standard_30");
  assert.equal((row.inputs as Record<string, unknown>).lossReliefRegime, "GENERAL");

  assert.deepEqual(Object.keys(serverPayload).sort(), [
    "inputs",
    "notes",
    "periodEnd",
    "periodStart",
    "ruleKey",
    "taxType",
  ]);
  assert.equal(serverPayload.estimatedAmount, undefined);
});

test("an estimate refuses bad input, an unofficial source and a duplicate period", () => {
  for (const bad of [
    { taxType: "PAYE", ruleKey: "x1", periodStart: "2026-01-01", periodEnd: "2026-12-31", inputs: {} },
    { taxType: "CIT", ruleKey: "", periodStart: "2026-01-01", periodEnd: "2026-12-31", inputs: {} },
    { taxType: "CIT", ruleKey: "cit_standard_30", periodStart: "2026-02-30", periodEnd: "2026-12-31", inputs: {} },
    { taxType: "CIT", ruleKey: "cit_standard_30", periodStart: "2026-12-31", periodEnd: "2026-01-01", inputs: {} },
  ]) {
    assert.throws(() => parseTaxCalculationInput(bad), TaxWriteError);
  }

  const parsed = parseTaxCalculationInput({
    taxType: "CIT",
    ruleKey: "cit_standard_30",
    periodStart: "2026-01-01",
    periodEnd: "2026-12-31",
    inputs: citInputs,
  });
  assert.throws(
    () =>
      localCalculationRow(
        parsed,
        rule({ sourceUrl: "https://example.com/rates" }),
        profile,
        { id: "calc-local-1", userId: "user-1" },
      ),
    /official TRA source/,
  );

  const rows = [
    { taxType: "CIT", periodStart: "2026-01-01T00:00:00.000Z", periodEnd: "2026-12-31T00:00:00.000Z", ruleId: "rule-1" },
  ];
  assert.equal(duplicateCalculation(rows, parsed, "rule-1"), true);
  assert.equal(duplicateCalculation(rows, parsed, "rule-2"), false);
  assert.equal(duplicateCalculation([], parsed, "rule-1"), false);
});
