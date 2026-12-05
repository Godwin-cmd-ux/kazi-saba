/**
 * The company-tax engine, mirrored for the offline estimate.
 *
 * This is a straight port of `src/lib/finance/tax.ts` in the website. The two
 * copies must stay in step: the desktop values an estimate so the register can
 * show it while disconnected, and the server revalues the same inputs with its
 * own copy when the queued calculation arrives. Only the date handling differs —
 * the mirror stores dates as ISO strings, so strings are accepted here.
 *
 * `tests/tax-engine-parity.test.ts` runs the shared fixtures in
 * `tests/fixtures/company-tax-parity.json` through this copy and the website's,
 * so any change here that the website does not also make fails the suite.
 */

export const TAX_VERIFIED_ON = "2026-11-28";
export const TAX_ENGINE_VERSION = 2;

export const COMPANY_TAX_TYPES = ["CIT", "VAT", "WHT", "SDL"] as const;
export type CompanyTaxType = (typeof COMPANY_TAX_TYPES)[number];

/** The estimate form, the server and this client must agree on these fields. */
export const COMPANY_TAX_INPUT_KEYS = [
  "totalIncome",
  "deductibleExpenses",
  "capitalAllowances",
  "nonDeductibleAddbacks",
  "otherAdjustments",
  "eligibleLossesBroughtForward",
  "eligibleTaxCredits",
  "salesAmount",
  "allowableInputTaxCredits",
  "otherOutputTax",
  "otherVatAdjustments",
  "withheldOutputTax",
  "grossPayment",
  "exemptPortion",
  "grossEmoluments",
] as const;
export const COMPANY_TAX_CHECK_KEYS = [
  "lossEligibilityConfirmed",
  "incomeClassificationConfirmed",
  "miningLossReliefEligibilityConfirmed",
  "withheldCertificateConfirmed",
  "discountSupplyConfirmed",
  "withholdingClassConfirmed",
  "treatyReliefChecked",
] as const;
export const COMPANY_TAX_TEXT_KEYS = [
  "lossReliefRegime",
  "recipientResidence",
  "paymentCategory",
] as const;

type DateLike = Date | string;
type JsonObject = Record<string, unknown>;

export type EffectiveTaxRule = {
  id?: string;
  key: string;
  taxType: string;
  label: string;
  rate: number;
  effectiveFrom: DateLike;
  effectiveTo?: DateLike | null;
  threshold?: number | null;
  configuration?: JsonObject;
  sourceTitle: string;
  sourceUrl: string;
  notes?: string | null;
  isActive: boolean;
};

export type CompanyTaxProfile = {
  id?: string;
  legalName?: string | null;
  tin?: string | null;
  jurisdiction?: string | null;
  taxYearStartMonth?: number | null;
  configuration?: JsonObject;
};

export type TaxPeriod = { periodStart: Date; periodEnd: Date };
export type RuleSelection = { ok: true; rule: EffectiveTaxRule } | { ok: false; code: string; message: string };
export type TaxValidation = { ok: true } | { ok: false; code: string; message: string };
export type CompanyTaxInputs = JsonObject;

export type CompanyTaxCalculation = {
  baseAmount: number;
  deductions: number;
  adjustments: number;
  taxableAmount: number;
  rate: number;
  estimatedAmount: number;
  inputs: JsonObject;
  details: JsonObject;
  assumptions: string[];
};

const MAX_MONEY = 100_000_000_000_000;

export function money(value: number): number {
  if (!Number.isFinite(value) || Math.abs(value) > MAX_MONEY) {
    throw new Error("Amount is outside the supported range.");
  }
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function utcDate(value: DateLike): Date | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime())
      ? null
      : new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
  }
  const raw = String(value);
  if (!raw.trim()) return null;
  // The website passes date-only strings; the mirror passes full ISO timestamps.
  const date = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T00:00:00.000Z`) : new Date(raw);
  return Number.isNaN(date.getTime())
    ? null
    : new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export function parseTaxDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = utcDate(value);
  return date?.toISOString().slice(0, 10) === value ? date : null;
}

export function taxDateValue(value: DateLike): string {
  const date = utcDate(value);
  if (!date) throw new Error("Invalid tax date.");
  return date.toISOString().slice(0, 10);
}

export function validateTaxPeriod(
  taxType: CompanyTaxType,
  periodStart: DateLike,
  periodEnd: DateLike,
  taxYearStartMonth?: number | null,
): TaxValidation {
  const start = utcDate(periodStart);
  const end = utcDate(periodEnd);
  if (!start || !end || start > end) {
    return { ok: false, code: "INVALID_PERIOD", message: "Enter a valid period with the start on or before the end." };
  }

  if (taxType === "CIT") {
    const month = Number(taxYearStartMonth);
    if (!Number.isInteger(month) || month < 1 || month > 12) {
      return { ok: false, code: "TAX_YEAR_REQUIRED", message: "Configure the tax-year start month before calculating CIT." };
    }
    const expectedEnd = new Date(Date.UTC(start.getUTCFullYear() + 1, start.getUTCMonth(), 0));
    if (start.getUTCDate() !== 1 || start.getUTCMonth() + 1 !== month || end.getTime() !== expectedEnd.getTime()) {
      return { ok: false, code: "CIT_YEAR_MISMATCH", message: "CIT must cover one complete configured tax year." };
    }
  } else if (
    start.getUTCDate() !== 1 ||
    start.getUTCFullYear() !== end.getUTCFullYear() ||
    start.getUTCMonth() !== end.getUTCMonth() ||
    end.getUTCDate() !== new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate()
  ) {
    return { ok: false, code: "MONTH_REQUIRED", message: `${taxType} must cover one complete calendar month.` };
  }
  return { ok: true };
}

export function selectEffectiveRule(
  rules: EffectiveTaxRule[],
  taxType: CompanyTaxType,
  period: TaxPeriod,
  ruleKey?: string,
): RuleSelection {
  const start = utcDate(period.periodStart);
  const end = utcDate(period.periodEnd);
  if (!start || !end || start > end) {
    return { ok: false, code: "INVALID_PERIOD", message: "The calculation period is invalid." };
  }
  const sameType = rules.filter((rule) => rule.taxType === taxType && (!ruleKey || rule.key === ruleKey));
  if (sameType.length === 0) {
    return { ok: false, code: "RULE_MISSING", message: `No ${taxType} rule exists${ruleKey ? ` for ${ruleKey}` : ""}.` };
  }
  const active = sameType.filter((rule) => rule.isActive);
  if (active.length === 0) {
    return { ok: false, code: "RULE_INACTIVE", message: "The selected rule is inactive and cannot be used." };
  }
  const covering = active.filter((rule) => {
    const from = utcDate(rule.effectiveFrom);
    const to = rule.effectiveTo ? utcDate(rule.effectiveTo) : null;
    return from && (!to || to >= from) && from <= start && (!to || to >= end);
  });
  if (covering.length === 0) {
    const intersecting = active.filter((rule) => {
      const from = utcDate(rule.effectiveFrom);
      const to = rule.effectiveTo ? utcDate(rule.effectiveTo) : null;
      return from && from <= end && (!to || to >= start);
    });
    return intersecting.length
      ? {
          ok: false,
          code: "RULE_BOUNDARY",
          message: "This period crosses a rule boundary. Split it or add a rule covering the entire period.",
        }
      : {
          ok: false,
          code: "RULE_UNCOVERED",
          message: "No active rule covers this entire period. Historical rates must not be inferred.",
        };
  }
  if (covering.length > 1) {
    return { ok: false, code: "RULE_OVERLAP", message: "Multiple active rules cover this period. Resolve the overlap before calculating." };
  }
  return { ok: true, rule: covering[0] };
}

/** Only TRA's own published pages may back a tax rule. */
export function isOfficialTanzaniaSource(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && (url.hostname === "go.tz" || url.hostname.endsWith(".go.tz"));
  } catch {
    return false;
  }
}

function config(rule: EffectiveTaxRule): JsonObject {
  return rule.configuration && typeof rule.configuration === "object" ? rule.configuration : {};
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function profileConfig(profile: CompanyTaxProfile): JsonObject {
  return profile.configuration && typeof profile.configuration === "object" ? profile.configuration : {};
}

export function taxProfileMissing(
  profile: CompanyTaxProfile,
  taxType?: CompanyTaxType,
  ruleKey?: string,
): string[] {
  const missing: string[] = [];
  const configuration = profileConfig(profile);
  if (!text(profile.legalName)) missing.push("legalName");
  if (!text(profile.tin)) missing.push("tin");
  if (profile.jurisdiction !== "TANZANIA_MAINLAND") missing.push("jurisdiction");
  if (!taxType || taxType === "CIT") {
    const month = Number(profile.taxYearStartMonth);
    if (
      profile.taxYearStartMonth === null ||
      profile.taxYearStartMonth === undefined ||
      !Number.isInteger(month) ||
      month < 1 ||
      month > 12
    ) {
      missing.push("taxYearStartMonth");
    }
  }
  if ((!taxType || taxType === "CIT") && !text(configuration.residence)) missing.push("residence");
  if (taxType === "VAT") {
    if (configuration.vatRegistration !== true) missing.push("vatRegistration");
    if (!text(configuration.vatRegistrationNumber)) missing.push("vatRegistrationNumber");
  }
  if (ruleKey === "vat_special_16") {
    if (!text(configuration.specialVatEligibilityNotice)) missing.push("specialVatEligibilityNotice");
    if (configuration.specialVatElectronicPayment !== true) missing.push("specialVatElectronicPayment");
  }
  if ((!taxType || taxType === "WHT") && !Array.isArray(configuration.withholdingClasses)) missing.push("withholdingClasses");
  if (
    taxType === "WHT" &&
    ruleKey &&
    Array.isArray(configuration.withholdingClasses) &&
    !configuration.withholdingClasses.includes(ruleKey)
  ) {
    missing.push(`withholdingClass:${ruleKey}`);
  }
  if (
    (!taxType || taxType === "SDL") &&
    (!Number.isInteger(Number(configuration.payrollHeadcount)) || Number(configuration.payrollHeadcount) < 0)
  ) {
    missing.push("payrollHeadcount");
  }
  return [...new Set(missing)];
}

export function validateInstitutionConfiguration(
  profile: CompanyTaxProfile,
  taxType: CompanyTaxType,
  rule: EffectiveTaxRule,
): TaxValidation {
  const missing = taxProfileMissing(profile, taxType, rule.key);
  if (missing.length) {
    return { ok: false, code: "PROFILE_INCOMPLETE", message: `Complete institution configuration: ${missing.join(", ")}.` };
  }
  const residence = text(profileConfig(profile).residence).toUpperCase();
  const allowed = config(rule).allowedResidence;
  if (taxType === "CIT" && residence !== "MAINLAND_RESIDENT") {
    return {
      ok: false,
      code: "UNSUPPORTED_RESIDENCE",
      message: "The standard company rule supports a Mainland resident corporation only. Add a verified rule for another residence.",
    };
  }
  if (Array.isArray(allowed) && allowed.length && !allowed.includes(residence)) {
    return {
      ok: false,
      code: "UNSUPPORTED_RESIDENCE",
      message: "The institution residence is not covered by the selected rule.",
    };
  }
  return { ok: true };
}

function amount(inputs: CompanyTaxInputs, key: string, defaultValue = 0, signed = false): number {
  const raw = inputs[key] === undefined || inputs[key] === "" ? defaultValue : Number(inputs[key]);
  if (!Number.isFinite(raw) || (!signed && raw < 0)) {
    throw new Error(`${key} must be ${signed ? "a valid" : "a non-negative"} amount.`);
  }
  return money(raw);
}

function requiredText(inputs: CompanyTaxInputs, key: string, expected?: string): string {
  const value = text(inputs[key]);
  if (!value) throw new Error(`${key} is required.`);
  if (expected && value !== expected) throw new Error(`${key} does not match the selected rule.`);
  return value;
}

function confirmed(inputs: CompanyTaxInputs, key: string): true {
  if (inputs[key] !== true) throw new Error(`${key} must be confirmed.`);
  return true;
}

function calculateCit(rule: EffectiveTaxRule, profile: CompanyTaxProfile, inputs: CompanyTaxInputs): CompanyTaxCalculation {
  const period = validateTaxPeriod("CIT", text(inputs.periodStart), text(inputs.periodEnd), profile.taxYearStartMonth);
  if (!period.ok) throw new Error(period.message);
  const totalIncome = amount(inputs, "totalIncome");
  const deductibleExpenses = amount(inputs, "deductibleExpenses");
  const capitalAllowances = amount(inputs, "capitalAllowances");
  const nonDeductibleAddbacks = amount(inputs, "nonDeductibleAddbacks");
  const otherAdjustments = amount(inputs, "otherAdjustments", 0, true);
  const losses = amount(inputs, "eligibleLossesBroughtForward");
  const credits = amount(inputs, "eligibleTaxCredits");
  confirmed(inputs, "lossEligibilityConfirmed");
  confirmed(inputs, "incomeClassificationConfirmed");
  const regime = text(inputs.lossReliefRegime);
  if (regime !== "GENERAL" && regime !== "MINING_30_PERCENT_FLOOR") {
    throw new Error("Select a supported loss-relief regime.");
  }
  let floor = 0;
  if (regime === "MINING_30_PERCENT_FLOOR") {
    if (config(rule).allowsMiningLossFloor !== true) {
      throw new Error("The selected rule does not permit the mining loss floor. Add a verified sector rule.");
    }
    confirmed(inputs, "miningLossReliefEligibilityConfirmed");
    const configuredFloor = Number(config(rule).miningLossFloorPercent ?? 0.3);
    if (!Number.isFinite(configuredFloor) || configuredFloor < 0 || configuredFloor > 1) {
      throw new Error("The mining loss floor must be between 0% and 100%.");
    }
    floor = configuredFloor;
  }
  const deductions = money(deductibleExpenses + capitalAllowances);
  const adjustments = money(nonDeductibleAddbacks + otherAdjustments);
  const preLossTaxable = money(Math.max(0, totalIncome - deductions + adjustments));
  const minimumTaxable = money(preLossTaxable * floor);
  const maximumLossUse = money(Math.max(0, preLossTaxable - minimumTaxable));
  const lossUsed = money(Math.min(losses, maximumLossUse));
  const taxableAmount = money(preLossTaxable - lossUsed);
  const threshold = money(Math.max(0, Number(rule.threshold ?? 0)));
  const amountAtRate = money(Math.max(0, taxableAmount - threshold));
  const grossTax = money(amountAtRate * rule.rate);
  const estimatedAmount = money(Math.max(0, grossTax - credits));
  const normalized = {
    totalIncome,
    deductibleExpenses,
    capitalAllowances,
    nonDeductibleAddbacks,
    otherAdjustments,
    eligibleLossesBroughtForward: losses,
    eligibleTaxCredits: credits,
    lossEligibilityConfirmed: true as const,
    incomeClassificationConfirmed: true as const,
    lossReliefRegime: regime,
    miningLossReliefEligibilityConfirmed: inputs.miningLossReliefEligibilityConfirmed === true,
    periodStart: text(inputs.periodStart),
    periodEnd: text(inputs.periodEnd),
  };
  return {
    baseAmount: totalIncome,
    deductions,
    adjustments,
    taxableAmount,
    rate: rule.rate,
    estimatedAmount,
    inputs: normalized,
    details: {
      preLossTaxable,
      lossUsed,
      unusedLosses: money(losses - lossUsed),
      minimumTaxable,
      amountAtRate,
      grossTax,
      creditsApplied: Math.min(credits, grossTax),
      unusedCredits: money(Math.max(0, credits - grossTax)),
    },
    assumptions: [
      "CIT_TOTAL_INCOME_NOT_REVENUE",
      "DEDUCTIONS_WHOLY_EXCLUSIVELY",
      "LOSS_ELIGIBILITY_CONFIRMED",
      ...(regime === "MINING_30_PERCENT_FLOOR" ? ["MINING_LOSS_FLOOR_CONFIRMED"] : []),
    ],
  };
}

function calculateVat(rule: EffectiveTaxRule, inputs: CompanyTaxInputs): CompanyTaxCalculation {
  const discountSupply = rule.key === "vat_special_16";
  if (discountSupply) confirmed(inputs, "discountSupplyConfirmed");
  const sales = amount(inputs, "salesAmount");
  const includeVat = inputs.salesIncludeVat === true;
  const inputTax = amount(inputs, "allowableInputTaxCredits");
  const otherOutputTax = amount(inputs, "otherOutputTax");
  const otherAdjustments = amount(inputs, "otherVatAdjustments", 0, true);
  const withheldOutputTax = amount(inputs, "withheldOutputTax");
  if (withheldOutputTax > 0) confirmed(inputs, "withheldCertificateConfirmed");
  const netTaxableSales = money(includeVat ? sales / (1 + rule.rate) : sales);
  const outputTax = money(netTaxableSales * rule.rate + otherOutputTax);
  const adjustments = money(otherAdjustments - withheldOutputTax);
  const netVat = money(outputTax - inputTax + adjustments);
  const normalized = {
    salesAmount: sales,
    salesIncludeVat: includeVat,
    allowableInputTaxCredits: inputTax,
    otherOutputTax,
    otherVatAdjustments: otherAdjustments,
    withheldOutputTax,
    withheldCertificateConfirmed: withheldOutputTax > 0,
    discountSupplyConfirmed: discountSupply,
    periodStart: text(inputs.periodStart),
    periodEnd: text(inputs.periodEnd),
  };
  return {
    baseAmount: netTaxableSales,
    deductions: inputTax,
    adjustments,
    taxableAmount: netTaxableSales,
    rate: rule.rate,
    estimatedAmount: money(Math.max(0, netVat)),
    inputs: normalized,
    details: {
      outputTax,
      netVat,
      carriedForwardCredit: money(Math.max(0, -netVat)),
      vatInclusiveSales: includeVat,
      discountSupplyConfirmed: discountSupply,
    },
    assumptions: [
      "VAT_SEPARATE_FROM_INCOME_TAX",
      "VALID_INPUT_TAX_CONFIRMED",
      ...(discountSupply ? ["VAT_DISCOUNT_SUPPLY_CONFIRMED"] : []),
      ...(withheldOutputTax > 0 ? ["VAT_WITHHELD_CERTIFICATE_CONFIRMED"] : []),
    ],
  };
}

function expectedResidence(rule: EffectiveTaxRule): string | undefined {
  const configured = text(config(rule).expectedResidence);
  if (configured) return configured;
  if (rule.key.includes("nonresident")) return "NON_RESIDENT";
  if (rule.key.includes("resident")) return "RESIDENT";
  return undefined;
}

function calculateWht(rule: EffectiveTaxRule, inputs: CompanyTaxInputs): CompanyTaxCalculation {
  const grossPayment = amount(inputs, "grossPayment");
  const exemptPortion = amount(inputs, "exemptPortion");
  if (exemptPortion > grossPayment) throw new Error("Exempt portion cannot exceed the gross payment.");
  requiredText(inputs, "recipientResidence", expectedResidence(rule));
  requiredText(inputs, "paymentCategory", text(config(rule).paymentCategory) || "PROFESSIONAL_INDEPENDENT_SERVICES");
  confirmed(inputs, "withholdingClassConfirmed");
  confirmed(inputs, "treatyReliefChecked");
  const taxableAmount = money(grossPayment - exemptPortion);
  const estimatedAmount = money(taxableAmount * rule.rate);
  const normalized = {
    grossPayment,
    exemptPortion,
    recipientResidence: text(inputs.recipientResidence),
    paymentCategory: text(inputs.paymentCategory),
    withholdingClassConfirmed: true as const,
    treatyReliefChecked: true as const,
    periodStart: text(inputs.periodStart),
    periodEnd: text(inputs.periodEnd),
  };
  return {
    baseAmount: grossPayment,
    deductions: exemptPortion,
    adjustments: 0,
    taxableAmount,
    rate: rule.rate,
    estimatedAmount,
    inputs: normalized,
    details: { final: config(rule).final === true, creditable: config(rule).creditable === true },
    assumptions: ["WHT_PAYMENT_CLASSIFICATION_CONFIRMED", "WHT_NOT_OFFSET_AGAINST_CIT", "TREATY_RELIEF_CHECKED"],
  };
}

function calculateSdl(rule: EffectiveTaxRule, profile: CompanyTaxProfile, inputs: CompanyTaxInputs): CompanyTaxCalculation {
  const emoluments = amount(inputs, "grossEmoluments");
  const headcount = Number(profileConfig(profile).payrollHeadcount);
  if (!Number.isInteger(headcount) || headcount < 0) {
    throw new Error("Configure payrollHeadcount before calculating SDL.");
  }
  const minimum = Number(config(rule).minimumEmployees ?? 10);
  if (!Number.isInteger(minimum) || minimum < 0) throw new Error("The SDL rule minimum employee count is invalid.");
  const liable = headcount >= minimum;
  const estimatedAmount = liable ? money(emoluments * rule.rate) : 0;
  const normalized = {
    grossEmoluments: emoluments,
    payrollHeadcount: headcount,
    periodStart: text(inputs.periodStart),
    periodEnd: text(inputs.periodEnd),
  };
  return {
    baseAmount: emoluments,
    deductions: 0,
    adjustments: 0,
    taxableAmount: emoluments,
    rate: rule.rate,
    estimatedAmount,
    inputs: normalized,
    details: { liable, minimumEmployees: minimum, headcount },
    assumptions: ["SDL_SEPARATE_FROM_PAYE", "GROSS_EMOLUMENTS_AND_HEADCOUNT_CONFIRMED"],
  };
}

export function calculateCompanyTax(
  taxType: CompanyTaxType,
  rule: EffectiveTaxRule,
  profile: CompanyTaxProfile,
  rawInputs: CompanyTaxInputs,
): CompanyTaxCalculation {
  if (rule.taxType !== taxType) throw new Error("The selected rule belongs to a different tax type.");
  if (!rule.isActive || !Number.isFinite(rule.rate) || rule.rate < 0 || rule.rate > 1) {
    throw new Error("The selected rule is inactive or has an invalid rate.");
  }
  const period = validateTaxPeriod(taxType, text(rawInputs.periodStart), text(rawInputs.periodEnd), profile.taxYearStartMonth);
  if (!period.ok) throw new Error(period.message);
  const institution = validateInstitutionConfiguration(profile, taxType, rule);
  if (!institution.ok) throw new Error(institution.message);
  const inputs = { ...rawInputs };
  if (taxType === "CIT") return calculateCit(rule, profile, inputs);
  if (taxType === "VAT") return calculateVat(rule, inputs);
  if (taxType === "WHT") return calculateWht(rule, inputs);
  if (taxType === "SDL") return calculateSdl(rule, profile, inputs);
  throw new Error("Unsupported company tax type.");
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function decimal(value: number): string {
  return money(value).toFixed(2);
}

export function buildTaxSnapshot(
  rule: EffectiveTaxRule,
  profile: CompanyTaxProfile,
  calculation: CompanyTaxCalculation,
): { ruleSnapshot: JsonObject; inputs: JsonObject } {
  const configuration = profileConfig(profile);
  const snapshot = clone({
    engineVersion: TAX_ENGINE_VERSION,
    verifiedOn: TAX_VERIFIED_ON,
    rule: {
      id: rule.id ?? null,
      key: rule.key,
      taxType: rule.taxType,
      label: rule.label,
      effectiveFrom: taxDateValue(rule.effectiveFrom),
      effectiveTo: rule.effectiveTo ? taxDateValue(rule.effectiveTo) : null,
      rate: String(rule.rate),
      threshold: rule.threshold === null || rule.threshold === undefined ? null : decimal(Number(rule.threshold)),
      configuration: config(rule),
      sourceTitle: rule.sourceTitle,
      sourceUrl: rule.sourceUrl,
      notes: rule.notes ?? null,
    },
    profile: {
      legalName: text(profile.legalName),
      tin: text(profile.tin),
      jurisdiction: profile.jurisdiction,
      taxYearStartMonth: profile.taxYearStartMonth ?? null,
      residence: configuration.residence ?? null,
      vatRegistration: configuration.vatRegistration === true,
      vatRegistrationNumber: configuration.vatRegistrationNumber ?? null,
      specialVatEligibilityNotice: configuration.specialVatEligibilityNotice ?? null,
      specialVatElectronicPayment: configuration.specialVatElectronicPayment === true,
      withholdingClasses: configuration.withholdingClasses ?? [],
      payrollHeadcount: configuration.payrollHeadcount ?? null,
    },
    amounts: {
      baseAmount: decimal(calculation.baseAmount),
      deductions: decimal(calculation.deductions),
      adjustments: decimal(calculation.adjustments),
      taxableAmount: decimal(calculation.taxableAmount),
      rate: String(calculation.rate),
      estimatedAmount: decimal(calculation.estimatedAmount),
    },
    derived: calculation.details,
    assumptions: calculation.assumptions,
  });
  return { ruleSnapshot: snapshot, inputs: clone(calculation.inputs) };
}
