import type {
  DesktopElutionInput,
  DesktopElutionVerifyInput,
} from "./types.js";

export class ElutionWriteError extends Error {
  readonly fieldErrors: Record<string, string[]>;

  constructor(message: string, fieldErrors: Record<string, string[]> = {}) {
    super(message);
    this.name = "ElutionWriteError";
    this.fieldErrors = fieldErrors;
  }
}

const ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

function text(value: unknown, field: string, max: number): string {
  if (typeof value !== "string") throw new ElutionWriteError(`${field} must be text`);
  const trimmed = value.trim();
  if (trimmed.length > max) throw new ElutionWriteError(`${field} is too long`);
  return trimmed;
}

function optionalText(value: unknown, field: string, max: number): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = text(value, field, max);
  return trimmed.length > 0 ? trimmed : null;
}

function toDate(value: unknown): Date | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** The job date is the East Africa calendar date of the shift start. */
export function elutionJobDate(start: Date): string {
  const local = new Date(start.getTime() + 3 * 3_600_000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate())).toISOString();
}

export function elutionTotalHours(start: Date, end: Date): string {
  return String(Math.round(((end.getTime() - start.getTime()) / 3_600_000) * 100) / 100);
}

/** Validates an elution record exactly as the Engineering form does. */
export function parseElutionInput(input: unknown): DesktopElutionInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new ElutionWriteError("Invalid elution payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};

  const startedAt = toDate(raw.startedAt);
  const endedAt = toDate(raw.endedAt);
  if (!startedAt) fieldErrors.startedAt = ["Enter when the shift started."];
  if (!endedAt) fieldErrors.endedAt = ["Enter when the shift ended."];
  if (startedAt && endedAt && endedAt.getTime() <= startedAt.getTime()) {
    fieldErrors.endedAt = ["The end time must be after the start time."];
  }

  const machineId = text(raw.machineId, "machineId", 64);
  if (!machineId) fieldErrors.machineId = ["Select a machine."];
  const responsibleEmployeeId = text(raw.responsibleEmployeeId, "responsibleEmployeeId", 64);
  if (!responsibleEmployeeId) fieldErrors.responsibleEmployeeId = ["Select a responsible employee."];

  const customerName = text(raw.customerName, "customerName", 120);
  if (customerName.length < 2) fieldErrors.customerName = ["Enter the customer name."];

  const estimatedProduct =
    typeof raw.estimatedProduct === "number" ? raw.estimatedProduct : Number(raw.estimatedProduct);
  if (!Number.isFinite(estimatedProduct) || estimatedProduct <= 0 || estimatedProduct > 1_000_000) {
    fieldErrors.estimatedProduct = ["Enter a valid estimated output."];
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new ElutionWriteError("Please correct the highlighted fields.", fieldErrors);
  }

  return {
    startedAt: (startedAt as Date).toISOString(),
    endedAt: (endedAt as Date).toISOString(),
    machineId,
    responsibleEmployeeId,
    customerName,
    customerContact: optionalText(raw.customerContact, "customerContact", 80),
    estimatedProduct,
    notes: optionalText(raw.notes, "notes", 2_000),
  };
}

export function parseElutionVerifyInput(input: unknown): DesktopElutionVerifyInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new ElutionWriteError("Invalid elution verification");
  }
  const raw = input as Record<string, unknown>;
  const id = text(raw.id, "id", 64);
  if (!ID_PATTERN.test(id)) throw new ElutionWriteError("Invalid elution job id");

  const actual = typeof raw.actualVerifiedOutput === "number"
    ? raw.actualVerifiedOutput
    : Number(raw.actualVerifiedOutput);
  if (!Number.isFinite(actual) || actual <= 0 || actual > 1_000_000) {
    throw new ElutionWriteError("Enter a valid verified output.", {
      actualVerifiedOutput: ["Enter a valid verified output."],
    });
  }
  return {
    id,
    actualVerifiedOutput: actual,
    verificationNote: optionalText(raw.verificationNote, "verificationNote", 1_000),
  };
}

export function elutionRowFromInput(
  input: DesktopElutionInput,
  options: { createdById: string },
): Record<string, unknown> {
  const startedAt = new Date(input.startedAt);
  const endedAt = new Date(input.endedAt);
  return {
    jobDate: elutionJobDate(startedAt),
    startedAt: startedAt.toISOString(),
    endedAt: endedAt.toISOString(),
    totalHours: elutionTotalHours(startedAt, endedAt),
    responsibleEmployeeId: input.responsibleEmployeeId,
    customerName: input.customerName,
    customerContact: input.customerContact ?? null,
    machineId: input.machineId,
    estimatedProduct: String(input.estimatedProduct),
    status: "ESTIMATED",
    notes: input.notes ?? null,
    createdById: options.createdById,
  };
}
