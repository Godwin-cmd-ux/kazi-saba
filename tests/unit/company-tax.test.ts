import assert from "node:assert/strict";
import test from "node:test";
import {
  buildTaxSnapshot,
  calculateCompanyTax,
  companyTaxReference,
  parseTaxDate,
  previousRuleEnd,
  selectEffectiveRule,
  taxProfileMissing,
  validateTaxPeriod,
  type CompanyTaxProfile,
  type EffectiveTaxRule,
} from "../../src/lib/finance/tax";

const profile: CompanyTaxProfile = {
  id: "company",
  legalName: "KAZI SABA COMPANY LIMITED",
  tin: "TEST-TIN",
  jurisdiction: "TANZANIA_MAINLAND",
  taxYearStartMonth: 7,
  configuration: {
    residence: "MAINLAND_RESIDENT",
    vatRegistration: true,
    vatRegistrationNumber: "VAT-TEST",
    withholdingClasses: ["wht_resident_services", "wht_nonresident_services"],
    payrollHeadcount: 12,
  },
};

function rule(overrides: Partial<EffectiveTaxRule> = {}): EffectiveTaxRule {
  return {
    id: "rule-1",
    key: "cit_standard",
    taxType: "CIT",
    label: "Corporate income tax — standard rate",
    rate: 0.3,
    effectiveFrom: "2026-07-01",
    effectiveTo: null,
    configuration: { basis: "taxable_income" },
    sourceTitle: "The Income Tax Act",
    sourceUrl: "https://www.tra.go.tz/images/uploads/acts/The_Income_Tax_Act.pdf",
    notes: "Apply to taxable income, not revenue.",
    isActive: true,
    ...overrides,
  };
}

function citInputs(overrides: Record<string, unknown> = {}) {
  return {
    periodStart: "2026-07-01",
    periodEnd: "2027-06-30",
    totalIncome: "1000",
    deductibleExpenses: "400",
    capitalAllowances: "100",
    nonDeductibleAddbacks: "50",
    otherAdjustments: "20",
    eligibleLossesBroughtForward: "300",
    eligibleTaxCredits: "10",
    lossEligibilityConfirmed: true,
    incomeClassificationConfirmed: true,
    lossReliefRegime: "GENERAL",
    ...overrides,
  };
}

function vatRule(overrides: Partial<EffectiveTaxRule> = {}) {
  return rule({ key: "vat_standard", taxType: "VAT", rate: 0.18, effectiveFrom: "2026-07-01", configuration: {}, ...overrides });
}

function monthlyInputs(overrides: Record<string, unknown> = {}) {
  return { periodStart: "2026-08-01", periodEnd: "2026-08-31", ...overrides };
}

test("strict tax dates reject calendar rollover and malformed dates", () => {
  assert.equal(parseTaxDate("2026-02-30"), null);
  assert.equal(parseTaxDate("01/07/2026"), null);
  assert.equal(parseTaxDate("2026-07-01")?.toISOString().slice(0, 10), "2026-07-01");
  assert.equal(previousRuleEnd("2026-07-01").toISOString().slice(0, 10), "2026-06-30");
});

test("effective rule selection uses the period, not today's rule", () => {
  const old = rule({ id: "old", key: "cit_standard", effectiveFrom: "2024-07-01", effectiveTo: "2026-06-30", rate: 0.3 });
  const current = rule({ id: "new", effectiveFrom: "2026-07-01" });
  const selected = selectEffectiveRule([old, current], "CIT", { periodStart: new Date("2025-07-01"), periodEnd: new Date("2026-06-30") }, "cit_standard");
  assert.equal(selected.ok, true);
  if (selected.ok) assert.equal(selected.rule.id, "old");
});

test("period crossing a rule boundary is rejected", () => {
  const selected = selectEffectiveRule([
    rule({ effectiveFrom: "2025-07-01", effectiveTo: "2026-06-30" }),
    rule({ id: "new", effectiveFrom: "2026-07-01" }),
  ], "CIT", { periodStart: new Date("2026-01-01"), periodEnd: new Date("2026-12-31") }, "cit_standard");
  assert.equal(selected.ok, false);
  if (!selected.ok) assert.equal(selected.code, "RULE_BOUNDARY");
});

test("missing, inactive, uncovered and overlapping rules are rejected", () => {
  const period = { periodStart: new Date("2026-07-01"), periodEnd: new Date("2027-06-30") };
  assert.equal(selectEffectiveRule([], "CIT", period).ok, false);
  const inactive = selectEffectiveRule([rule({ isActive: false })], "CIT", period);
  const uncovered = selectEffectiveRule([rule({ effectiveFrom: "2027-07-01" })], "CIT", period);
  const overlap = selectEffectiveRule([rule(), rule({ id: "duplicate" })], "CIT", period);
  assert.equal(inactive.ok ? undefined : inactive.code, "RULE_INACTIVE");
  assert.equal(uncovered.ok ? undefined : uncovered.code, "RULE_UNCOVERED");
  assert.equal(overlap.ok ? undefined : overlap.code, "RULE_OVERLAP");
});

test("CIT requires a full configured tax year; periodic taxes require a calendar month", () => {
  assert.equal(validateTaxPeriod("CIT", "2026-07-01", "2027-06-30", 7).ok, true);
  assert.equal(validateTaxPeriod("CIT", "2026-07-01", "2026-12-31", 7).ok, false);
  assert.equal(validateTaxPeriod("CIT", "2026-01-01", "2026-12-31", 7).ok, false);
  assert.equal(validateTaxPeriod("VAT", "2026-08-01", "2026-08-31").ok, true);
  assert.equal(validateTaxPeriod("SDL", "2026-08-01", "2026-08-30").ok, false);
});

test("CIT applies deductions, allowances, add-backs, losses and credits to total income", () => {
  const result = calculateCompanyTax("CIT", rule(), profile, citInputs());
  assert.equal(result.baseAmount, 1000);
  assert.equal(result.deductions, 500);
  assert.equal(result.adjustments, 70);
  assert.equal(result.taxableAmount, 270);
  assert.equal(result.estimatedAmount, 71);
  assert.deepEqual(result.details, {
    preLossTaxable: 570,
    lossUsed: 300,
    unusedLosses: 0,
    minimumTaxable: 0,
    amountAtRate: 270,
    grossTax: 81,
    creditsApplied: 10,
    unusedCredits: 0,
  });
});

test("CIT does not calculate from gross revenue and can reach a zero floor", () => {
  const result = calculateCompanyTax("CIT", rule(), profile, citInputs({ totalIncome: "100", eligibleLossesBroughtForward: "500", eligibleTaxCredits: "0" }));
  assert.equal(result.taxableAmount, 0);
  assert.equal(result.estimatedAmount, 0);
  assert.equal(result.details.unusedLosses, 500);
});

test("CIT permits the mining loss floor only on an explicitly eligible verified rule", () => {
  const standard = rule();
  assert.throws(() => calculateCompanyTax("CIT", standard, profile, citInputs({ lossReliefRegime: "MINING_30_PERCENT_FLOOR" })), /does not permit/);
  const mining = rule({ configuration: { allowsMiningLossFloor: true, miningLossFloorPercent: 0.3 } });
  const result = calculateCompanyTax("CIT", mining, profile, citInputs({
    lossReliefRegime: "MINING_30_PERCENT_FLOOR",
    miningLossReliefEligibilityConfirmed: true,
    eligibleLossesBroughtForward: "1000",
    eligibleTaxCredits: "0",
  }));
  assert.equal(result.taxableAmount, 171);
  assert.equal(result.details.lossUsed, 399);
  assert.equal(result.details.unusedLosses, 601);
  assert.equal(result.estimatedAmount, 51.3);
});

test("CIT requires loss eligibility and income classification confirmations", () => {
  assert.throws(() => calculateCompanyTax("CIT", rule(), profile, citInputs({ lossEligibilityConfirmed: false })), /lossEligibilityConfirmed/);
  assert.throws(() => calculateCompanyTax("CIT", rule(), profile, citInputs({ incomeClassificationConfirmed: false })), /incomeClassificationConfirmed/);
});

test("CIT applies a configured threshold only to the amount at the rate", () => {
  const result = calculateCompanyTax("CIT", rule({ threshold: 70 }), profile, citInputs());
  assert.equal(result.taxableAmount, 270);
  assert.equal(result.details.amountAtRate, 200);
  assert.equal(result.estimatedAmount, 50);
});

test("VAT handles VAT-exclusive sales on its own base", () => {
  const result = calculateCompanyTax("VAT", vatRule(), profile, monthlyInputs({ salesAmount: "1000", salesIncludeVat: false, allowableInputTaxCredits: "100" }));
  assert.equal(result.baseAmount, 1000);
  assert.equal(result.details.outputTax, 180);
  assert.equal(result.estimatedAmount, 80);
});

test("VAT removes tax from inclusive sales and handles adjustments and valid withholding", () => {
  const result = calculateCompanyTax("VAT", vatRule(), profile, monthlyInputs({
    salesAmount: "1180", salesIncludeVat: true, allowableInputTaxCredits: "100", otherOutputTax: "20",
    otherVatAdjustments: "50", withheldOutputTax: "30", withheldCertificateConfirmed: true,
  }));
  assert.equal(result.baseAmount, 1000);
  assert.equal(result.details.outputTax, 200);
  assert.equal(result.adjustments, 20);
  assert.equal(result.estimatedAmount, 120);
});

test("VAT withholding requires a valid certificate confirmation", () => {
  assert.throws(() => calculateCompanyTax("VAT", vatRule(), profile, monthlyInputs({ salesAmount: "100", withheldOutputTax: "10" })), /withheldCertificateConfirmed/);
});

test("negative VAT is carried forward, not automatically refunded", () => {
  const result = calculateCompanyTax("VAT", vatRule(), profile, monthlyInputs({ salesAmount: "1000", allowableInputTaxCredits: "300" }));
  assert.equal(result.details.netVat, -120);
  assert.equal(result.estimatedAmount, 0);
  assert.equal(result.details.carriedForwardCredit, 120);
});

test("16% VAT discount requires eligible electronic-payment supplies and calculation confirmation", () => {
  const special = vatRule({ key: "vat_special_16", rate: 0.16, effectiveFrom: "2025-09-01" });
  assert.throws(() => calculateCompanyTax("VAT", special, profile, monthlyInputs({ salesAmount: "100" })), /Complete institution configuration/);
  const eligible = { ...profile, configuration: { ...profile.configuration, specialVatEligibilityNotice: "Eligibility evidence TEST", specialVatElectronicPayment: true } };
  assert.throws(() => calculateCompanyTax("VAT", special, eligible, monthlyInputs({ salesAmount: "100" })), /discountSupplyConfirmed/);
  const result = calculateCompanyTax("VAT", special, eligible, monthlyInputs({ salesAmount: "100", discountSupplyConfirmed: true }));
  assert.equal(result.estimatedAmount, 16);
  assert.equal(result.details.discountSupplyConfirmed, true);
  assert.ok(result.assumptions.includes("VAT_DISCOUNT_SUPPLY_CONFIRMED"));
});

test("resident and nonresident service WHT use distinct selected rules and confirmations", () => {
  const resident = rule({ key: "wht_resident_services", taxType: "WHT", rate: 0.1, effectiveFrom: "2025-07-01", configuration: { final: false, creditable: true } });
  const nonresident = rule({ key: "wht_nonresident_services", taxType: "WHT", rate: 0.15, effectiveFrom: "2025-07-01", configuration: { final: true, creditable: false } });
  const common = { withholdingClassConfirmed: true, treatyReliefChecked: true, paymentCategory: "PROFESSIONAL_INDEPENDENT_SERVICES" };
  const residentResult = calculateCompanyTax("WHT", resident, profile, monthlyInputs({ grossPayment: "1000", exemptPortion: "100", recipientResidence: "RESIDENT", ...common }));
  const nonresidentResult = calculateCompanyTax("WHT", nonresident, profile, monthlyInputs({ grossPayment: "1000", exemptPortion: "100", recipientResidence: "NON_RESIDENT", ...common }));
  assert.equal(residentResult.estimatedAmount, 90);
  assert.equal(residentResult.details.creditable, true);
  assert.equal(nonresidentResult.estimatedAmount, 135);
  assert.equal(nonresidentResult.details.final, true);
  assert.throws(() => calculateCompanyTax("WHT", resident, profile, monthlyInputs({ grossPayment: "1000", recipientResidence: "NON_RESIDENT", ...common })), /does not match/);
});

test("SDL uses gross emoluments and flags missing headcount", () => {
  const sdl = rule({ key: "sdl", taxType: "SDL", rate: 0.035, configuration: { minimumEmployees: 10 } });
  assert.equal(calculateCompanyTax("SDL", sdl, profile, monthlyInputs({ grossEmoluments: "1000000" })).estimatedAmount, 35000);
  const missing = { ...profile, configuration: {} };
  assert.throws(() => calculateCompanyTax("SDL", sdl, missing, monthlyInputs({ grossEmoluments: "1000000" })), /payrollHeadcount/);
});

test("SDL is zero below ten employees and applies at ten", () => {
  const sdl = rule({ key: "sdl", taxType: "SDL", rate: 0.035, configuration: { minimumEmployees: 10 } });
  const nine = { ...profile, configuration: { ...profile.configuration, payrollHeadcount: 9 } };
  const ten = { ...profile, configuration: { ...profile.configuration, payrollHeadcount: 10 } };
  const below = calculateCompanyTax("SDL", sdl, nine, monthlyInputs({ grossEmoluments: "1000000" }));
  const at = calculateCompanyTax("SDL", sdl, ten, monthlyInputs({ grossEmoluments: "1000000" }));
  assert.equal(below.details.liable, false);
  assert.equal(below.estimatedAmount, 0);
  assert.equal(at.details.liable, true);
  assert.equal(at.estimatedAmount, 35000);
});

test("profile checks recompute missing institution configuration", () => {
  assert.deepEqual(taxProfileMissing({ jurisdiction: "ZANZIBAR", taxYearStartMonth: null, configuration: {} }), ["legalName", "tin", "jurisdiction", "taxYearStartMonth", "residence", "withholdingClasses", "payrollHeadcount"]);
  assert.deepEqual(taxProfileMissing(profile, "VAT", "vat_special_16"), ["specialVatEligibilityNotice", "specialVatElectronicPayment"]);
  assert.deepEqual(taxProfileMissing(profile, "WHT", "custom_wht"), ["withholdingClass:custom_wht"]);
  assert.deepEqual(taxProfileMissing(profile, "SDL"), []);
});

test("nonresident standard CIT and unconfigured WHT class are blocked", () => {
  const nonresident = { ...profile, configuration: { ...profile.configuration, residence: "NON_RESIDENT" } };
  assert.throws(() => calculateCompanyTax("CIT", rule(), nonresident, citInputs()), /Mainland resident/);
  const wht = rule({ key: "custom_wht", taxType: "WHT", rate: 0.1, effectiveFrom: "2025-07-01", configuration: { expectedResidence: "RESIDENT" } });
  assert.throws(() => calculateCompanyTax("WHT", wht, profile, monthlyInputs({ grossPayment: "100", recipientResidence: "RESIDENT", paymentCategory: "PROFESSIONAL_INDEPENDENT_SERVICES", withholdingClassConfirmed: true, treatyReliefChecked: true })), /withholdingClass/);
});

test("snapshots are deep, date-normalized and immutable after source mutation", () => {
  const sourceRule = rule({ configuration: { basis: "taxable_income", nested: { value: "original" } } });
  const inputs = citInputs();
  const calculation = calculateCompanyTax("CIT", sourceRule, profile, inputs);
  const snapshot = buildTaxSnapshot(sourceRule, profile, calculation);
  sourceRule.rate = 0.99;
  (sourceRule.configuration?.nested as { value: string }).value = "changed";
  (inputs as Record<string, unknown>).totalIncome = "999999";
  calculation.inputs.totalIncome = 1;
  assert.equal(snapshot.ruleSnapshot.engineVersion, 2);
  assert.equal(snapshot.ruleSnapshot.verifiedOn, "2026-11-28");
  assert.equal((snapshot.ruleSnapshot.rule as Record<string, unknown>).rate, "0.3");
  assert.equal((((snapshot.ruleSnapshot.rule as Record<string, unknown>).configuration as Record<string, unknown>).nested as Record<string, unknown>).value, "original");
  assert.equal(snapshot.inputs.totalIncome, 1000);
  assert.equal((snapshot.ruleSnapshot.amounts as Record<string, unknown>).estimatedAmount, "71.00");
});

test("tax references and period rule keys remain stable", () => {
  assert.equal(companyTaxReference(new Date("2026-11-28T12:00:00Z"), 7), "KS-TAX-20261128-0007");
});
