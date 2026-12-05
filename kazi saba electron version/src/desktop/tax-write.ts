import {
  buildTaxSnapshot,
  calculateCompanyTax,
  COMPANY_TAX_CHECK_KEYS,
  COMPANY_TAX_INPUT_KEYS,
  COMPANY_TAX_TEXT_KEYS,
  COMPANY_TAX_TYPES,
  isOfficialTanzaniaSource,
  parseTaxDate,
  type CompanyTaxProfile,
  type CompanyTaxType,
  type EffectiveTaxRule,
} from "./tax-engine.js";

export class TaxWriteError extends Error {
  readonly fieldErrors: Record<string, string[]>;

  constructor(message: string, fieldErrors: Record<string, string[]> = {}) {
    super(message);
    this.name = "TaxWriteError";
    this.fieldErrors = fieldErrors;
  }
}

export type TaxAssessmentInput = {
  calculationId: string;
  assessedAmount: number;
  assessmentDate: string;
  assessmentReference: string;
};

export type TaxPaymentInput = {
  calculationId: string;
  paymentAmount: number;
  paymentDate: string;
  paymentReference: string;
};

const MAX_AMOUNT = 100_000_000_000_000;

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function isDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && value === new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10);
}

function text(raw: Record<string, unknown>, key: string): string {
  const value = raw[key];
  return typeof value === "string" ? value.trim() : "";
}

function id(value: string): string {
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(value)) throw new TaxWriteError("Invalid calculation id");
  return value;
}

function confirmed(raw: Record<string, unknown>, key: string): boolean {
  return raw[key] === true || raw[key] === "on" || raw[key] === "true";
}

export function parseTaxAssessmentInput(input: unknown): TaxAssessmentInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new TaxWriteError("Invalid assessment payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};
  const calculationId = id(text(raw, "calculationId"));
  const assessedAmount = Number(raw.assessedAmount);
  if (!Number.isFinite(assessedAmount) || assessedAmount < 0 || assessedAmount > MAX_AMOUNT) {
    fieldErrors.assessedAmount = ["Enter the assessed amount."];
  }
  const assessmentDate = text(raw, "assessmentDate").slice(0, 10);
  if (!isDate(assessmentDate)) fieldErrors.assessmentDate = ["Select the assessment date."];
  const assessmentReference = text(raw, "assessmentReference");
  if (assessmentReference.length < 3 || assessmentReference.length > 200) {
    fieldErrors.assessmentReference = ["Enter the assessment reference."];
  }
  if (!confirmed(raw, "externalAssessmentConfirmed")) {
    fieldErrors.externalAssessmentConfirmed = ["Confirm this is an external assessment."];
  }
  if (Object.keys(fieldErrors).length > 0) {
    throw new TaxWriteError("Please correct the highlighted fields.", fieldErrors);
  }
  return {
    calculationId,
    assessedAmount: round2(assessedAmount),
    assessmentDate,
    assessmentReference,
  };
}

export function taxAssessmentRow(input: TaxAssessmentInput, options: { userId: string }): Record<string, unknown> {
  return {
    assessedAmount: String(input.assessedAmount),
    status: "ASSESSED",
    updatedById: options.userId,
  };
}

export function parseTaxPaymentInput(input: unknown): TaxPaymentInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new TaxWriteError("Invalid payment payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};
  const calculationId = id(text(raw, "calculationId"));
  const paymentAmount = Number(raw.paymentAmount);
  if (!Number.isFinite(paymentAmount) || paymentAmount <= 0 || paymentAmount > MAX_AMOUNT) {
    fieldErrors.paymentAmount = ["Enter the payment amount."];
  }
  const paymentDate = text(raw, "paymentDate").slice(0, 10);
  if (!isDate(paymentDate)) fieldErrors.paymentDate = ["Select the payment date."];
  const paymentReference = text(raw, "paymentReference");
  if (paymentReference.length < 3 || paymentReference.length > 200) {
    fieldErrors.paymentReference = ["Enter the payment reference."];
  }
  if (!confirmed(raw, "externalPaymentConfirmed")) {
    fieldErrors.externalPaymentConfirmed = ["Confirm this payment was made outside the system."];
  }
  if (Object.keys(fieldErrors).length > 0) {
    throw new TaxWriteError("Please correct the highlighted fields.", fieldErrors);
  }
  return {
    calculationId,
    paymentAmount: round2(paymentAmount),
    paymentDate,
    paymentReference,
  };
}

export function calculationOutstanding(assessed: number | null, paid: number): number {
  if (assessed === null) return 0;
  return round2(Math.max(0, assessed - paid));
}

/**
 * Recording tax paid outside the system: the calculation must be assessed, the
 * payment cannot exceed what is still owed, and paying the balance in full marks
 * it PAID — the same three rules the website applies.
 */
export function taxPaymentRow(
  calculation: { status: string; assessedAmount: unknown; paidAmount: unknown },
  input: TaxPaymentInput,
  options: { userId: string },
): Record<string, unknown> {
  if (calculation.status === "PAID") {
    throw new TaxWriteError("This calculation is already paid.");
  }
  if (calculation.status !== "ASSESSED" || calculation.assessedAmount === null || calculation.assessedAmount === undefined) {
    throw new TaxWriteError("Record the TRA assessment before recording a payment.");
  }
  const assessed = Number(calculation.assessedAmount) || 0;
  const paid = Number(calculation.paidAmount) || 0;
  const outstanding = calculationOutstanding(assessed, paid);
  if (input.paymentAmount > outstanding + 0.005) {
    throw new TaxWriteError("The payment is more than the outstanding tax.");
  }
  const paidAmount = round2(paid + input.paymentAmount);
  return {
    paidAmount: String(paidAmount),
    paidAt: input.paymentDate,
    status: paidAmount >= assessed ? "PAID" : "ASSESSED",
    updatedById: options.userId,
  };
}

export type TaxCalculationInput = {
  taxType: CompanyTaxType;
  ruleKey: string;
  periodStart: string;
  periodEnd: string;
  notes: string | null;
  inputs: Record<string, unknown>;
};

function dateOnly(raw: Record<string, unknown>, key: string): string {
  const value = text(raw, key).slice(0, 10);
  return parseTaxDate(value) ? value : "";
}

function calculationInputs(raw: unknown, periodStart: string, periodEnd: string): Record<string, unknown> {
  const source =
    typeof raw === "object" && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const inputs: Record<string, unknown> = {
    periodStart,
    periodEnd,
    salesIncludeVat: source.salesIncludeVat === true,
  };
  for (const key of COMPANY_TAX_INPUT_KEYS) {
    const value = source[key];
    if (value === undefined || value === null || value === "") continue;
    const parsed = Number(value);
    if (Number.isFinite(parsed)) inputs[key] = parsed;
  }
  for (const key of COMPANY_TAX_CHECK_KEYS) inputs[key] = source[key] === true;
  for (const key of COMPANY_TAX_TEXT_KEYS) inputs[key] = typeof source[key] === "string" ? (source[key] as string).trim() : "";
  return inputs;
}

/** A company-tax estimate created while offline, before it is valued locally. */
export function parseTaxCalculationInput(input: unknown): TaxCalculationInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new TaxWriteError("Invalid calculation payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};
  const taxType = text(raw, "taxType");
  if (!(COMPANY_TAX_TYPES as readonly string[]).includes(taxType)) {
    fieldErrors.taxType = ["Choose a valid tax type."];
  }
  const ruleKey = text(raw, "ruleKey");
  if (ruleKey.length < 2 || ruleKey.length > 100) fieldErrors.ruleKey = ["Choose the rule in force."];
  const periodStart = dateOnly(raw, "periodStart");
  if (!periodStart) fieldErrors.periodStart = ["Select a valid period start."];
  const periodEnd = dateOnly(raw, "periodEnd");
  if (!periodEnd) fieldErrors.periodEnd = ["Select a valid period end."];
  if (periodStart && periodEnd && periodStart > periodEnd) {
    fieldErrors.periodEnd = ["The period must end on or after it starts."];
  }
  const notes = text(raw, "notes").slice(0, 2000) || null;
  if (Object.keys(fieldErrors).length > 0) {
    throw new TaxWriteError("Please correct the highlighted fields.", fieldErrors);
  }
  return {
    taxType: taxType as CompanyTaxType,
    ruleKey,
    periodStart,
    periodEnd,
    notes,
    inputs: calculationInputs(raw.inputs, periodStart, periodEnd),
  };
}

/**
 * Values the estimate against the mirrored rule and profile, so the offline
 * register can show the same figures the server will recompute on sync.
 * The row carries the server's own payload: only the inputs the server needs,
 * never the local amounts it must recalculate for itself.
 */
export function localCalculationRow(
  input: TaxCalculationInput,
  rule: EffectiveTaxRule,
  profile: CompanyTaxProfile,
  options: { id: string; userId: string },
): { row: Record<string, unknown>; serverPayload: Record<string, unknown> } {
  if (!isOfficialTanzaniaSource(String(rule.sourceUrl ?? ""))) {
    throw new TaxWriteError("The selected rule is not backed by an official TRA source.");
  }
  const calculation = calculateCompanyTax(input.taxType, rule, profile, input.inputs);
  const snapshot = buildTaxSnapshot(rule, profile, calculation);
  const row: Record<string, unknown> = {
    id: options.id,
    taxType: input.taxType,
    periodStart: `${input.periodStart}T00:00:00.000Z`,
    periodEnd: `${input.periodEnd}T00:00:00.000Z`,
    status: "ESTIMATED",
    baseAmount: String(calculation.baseAmount),
    deductions: String(calculation.deductions),
    adjustments: String(calculation.adjustments),
    taxableAmount: String(calculation.taxableAmount),
    rate: String(calculation.rate),
    estimatedAmount: String(calculation.estimatedAmount),
    ruleId: rule.id ?? null,
    ruleSnapshot: snapshot.ruleSnapshot,
    inputs: snapshot.inputs,
    notes: input.notes,
    createdById: options.userId,
  };
  const serverPayload: Record<string, unknown> = {
    taxType: input.taxType,
    ruleKey: rule.key,
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
    notes: input.notes,
    inputs: snapshot.inputs,
  };
  return { row, serverPayload };
}

/** The same period and rule may only be estimated once, locally or on the server. */
export function duplicateCalculation(
  rows: Array<Record<string, unknown>>,
  input: TaxCalculationInput,
  ruleId: string | null,
): boolean {
  const day = (value: unknown) => String(value ?? "").slice(0, 10);
  return rows.some(
    (row) =>
      row.taxType === input.taxType &&
      day(row.periodStart) === input.periodStart &&
      day(row.periodEnd) === input.periodEnd &&
      String(row.ruleId ?? "") === String(ruleId ?? ""),
  );
}

/** The amount still owed on a local calculation row, for the payment form. */
export function localOutstanding(calculation: Record<string, unknown>): number {
  const assessed = calculation.assessedAmount === null || calculation.assessedAmount === undefined
    ? null
    : Number(calculation.assessedAmount);
  const paid = Number(calculation.paidAmount) || 0;
  return calculationOutstanding(Number.isFinite(assessed as number) ? (assessed as number) : null, paid);
}
