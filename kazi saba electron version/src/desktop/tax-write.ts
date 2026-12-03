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

/** The amount still owed on a local calculation row, for the payment form. */
export function localOutstanding(calculation: Record<string, unknown>): number {
  const assessed = calculation.assessedAmount === null || calculation.assessedAmount === undefined
    ? null
    : Number(calculation.assessedAmount);
  const paid = Number(calculation.paidAmount) || 0;
  return calculationOutstanding(Number.isFinite(assessed as number) ? (assessed as number) : null, paid);
}
