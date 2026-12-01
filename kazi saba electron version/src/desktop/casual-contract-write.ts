import type {
  DesktopCasualAssignmentInput,
  DesktopCasualWorkerInput,
  DesktopContractInput,
} from "./types.js";

export class HrWriteError extends Error {
  readonly fieldErrors: Record<string, string[]>;

  constructor(message: string, fieldErrors: Record<string, string[]> = {}) {
    super(message);
    this.name = "HrWriteError";
    this.fieldErrors = fieldErrors;
  }
}

const PHONE_PATTERN = /^\+?[0-9][0-9\s()-]{6,19}$/;
const ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

function text(value: unknown, field: string, max: number): string {
  if (typeof value !== "string") throw new HrWriteError(`${field} must be text`);
  const trimmed = value.trim();
  if (trimmed.length > max) throw new HrWriteError(`${field} is too long`);
  return trimmed;
}

function optionalText(value: unknown, field: string, max: number): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = text(value, field, max);
  return trimmed.length > 0 ? trimmed : null;
}

function isDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00.000Z`));
}

function numberValue(value: unknown, field: string): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) throw new HrWriteError(`${field} must be a number`);
  return parsed;
}

export function parseCasualWorkerInput(input: unknown): DesktopCasualWorkerInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new HrWriteError("Invalid casual worker payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};

  const fullName = text(raw.fullName, "fullName", 120);
  if (fullName.length < 3) fieldErrors.fullName = ["Enter the casual worker's full name."];
  const phone = text(raw.phone, "phone", 20);
  if (!PHONE_PATTERN.test(phone)) fieldErrors.phone = ["Enter a valid phone number."];
  const departmentId = text(raw.departmentId, "departmentId", 64);
  if (!departmentId) fieldErrors.departmentId = ["Select a department."];
  const dailyRate = numberValue(raw.dailyRate, "dailyRate");
  if (dailyRate <= 0 || dailyRate > 10_000_000) {
    fieldErrors.dailyRate = ["Enter a valid daily rate."];
  }
  const startDate = text(raw.startDate, "startDate", 10);
  if (!isDate(startDate)) fieldErrors.startDate = ["Enter a valid start date."];

  if (Object.keys(fieldErrors).length > 0) {
    throw new HrWriteError("Please correct the highlighted fields.", fieldErrors);
  }

  return {
    fullName,
    phone,
    fromField: optionalText(raw.fromField, "fromField", 160),
    relativeContacts: optionalText(raw.relativeContacts, "relativeContacts", 200),
    departmentId,
    dailyRate,
    startDate,
    notes: optionalText(raw.notes, "notes", 2000),
  };
}

export function parseCasualAssignmentInput(input: unknown): DesktopCasualAssignmentInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new HrWriteError("Invalid assignment payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};
  const workerId = text(raw.workerId, "workerId", 64);
  if (!ID_PATTERN.test(workerId)) fieldErrors.workerId = ["Select a valid casual worker."];
  const workDate = text(raw.workDate, "workDate", 10);
  if (!isDate(workDate)) fieldErrors.workDate = ["Enter a valid work date."];
  const description = text(raw.description, "description", 500);
  if (description.length < 3) fieldErrors.description = ["Describe the work done."];
  const days = numberValue(raw.days ?? 1, "days");
  if (days <= 0 || days > 31) fieldErrors.days = ["Enter between 0.1 and 31 days."];

  if (Object.keys(fieldErrors).length > 0) {
    throw new HrWriteError("Please correct the highlighted fields.", fieldErrors);
  }

  return { workerId, workDate, description, days };
}

export function parseContractInput(input: unknown): DesktopContractInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new HrWriteError("Invalid contract payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};
  const employeeId = text(raw.employeeId, "employeeId", 64);
  if (!ID_PATTERN.test(employeeId)) fieldErrors.employeeId = ["Select a valid employee."];
  const startDate = text(raw.startDate, "startDate", 10);
  if (!isDate(startDate)) fieldErrors.startDate = ["Enter a valid start date."];
  const endDate = optionalText(raw.endDate, "endDate", 10);
  if (endDate && !isDate(endDate)) fieldErrors.endDate = ["Enter a valid end date."];
  if (endDate && isDate(startDate) && endDate < startDate) {
    fieldErrors.endDate = ["The end date cannot be before the start date."];
  }
  const previousContractId = optionalText(raw.previousContractId, "previousContractId", 64);
  if (previousContractId && !ID_PATTERN.test(previousContractId)) {
    fieldErrors.previousContractId = ["Invalid contract."];
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new HrWriteError("Please correct the highlighted fields.", fieldErrors);
  }

  return {
    employeeId,
    startDate,
    endDate,
    notes: optionalText(raw.notes, "notes", 2000),
    previousContractId,
  };
}

export function parseCasualWorkerId(input: unknown): string {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new HrWriteError("Invalid worker payload");
  }
  const id = text((input as Record<string, unknown>).id, "id", 64);
  if (!ID_PATTERN.test(id)) throw new HrWriteError("Invalid casual worker id");
  return id;
}
