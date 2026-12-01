import type { DesktopEmployeeInput } from "./types.js";

export class EmployeeWriteError extends Error {
  readonly fieldErrors: Record<string, string[]>;

  constructor(message: string, fieldErrors: Record<string, string[]> = {}) {
    super(message);
    this.name = "EmployeeWriteError";
    this.fieldErrors = fieldErrors;
  }
}

const PHONE_PATTERN = /^\+?[0-9][0-9\s()-]{6,19}$/;
const ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
const CATEGORIES = new Set(["PERMANENT", "FIXED_TERM", "PROBATION"]);
export const EMPLOYEE_SENSITIVE_FIELDS = [
  "nidaNumber",
  "salaryGrade",
  "basicSalaryTzs",
  "bankName",
  "bankAccount",
] as const;

function text(value: unknown, field: string, max: number): string {
  if (typeof value !== "string") throw new EmployeeWriteError(`${field} must be text`);
  const trimmed = value.trim();
  if (trimmed.length > max) throw new EmployeeWriteError(`${field} is too long`);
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

function normalizedName(value: string): string {
  return value.trim().toLocaleLowerCase("en").replace(/\s+/g, " ");
}

function normalizedPhone(value: string): string {
  const digits = value.replace(/\D/g, "");
  return digits.length === 10 && digits.startsWith("0") ? `255${digits.slice(1)}` : digits;
}

function normalizedNida(value: string | null | undefined): string {
  return (value ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Validates an Employee form payload before it reaches SQLite and the outbox. */
export function parseEmployeeInput(input: unknown): DesktopEmployeeInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new EmployeeWriteError("Invalid employee payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};

  const fullName = text(raw.fullName, "fullName", 120);
  if (fullName.length < 3) fieldErrors.fullName = ["Enter the employee's full name."];
  const phone = text(raw.phone, "phone", 20);
  if (!PHONE_PATTERN.test(phone)) fieldErrors.phone = ["Enter a valid phone number."];
  const email = optionalText(raw.email, "email", 160);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fieldErrors.email = ["Enter a valid email address."];

  const departmentId = text(raw.departmentId, "departmentId", 64);
  if (!departmentId) fieldErrors.departmentId = ["Select a department."];
  const positionId = optionalText(raw.positionId, "positionId", 64);
  const supervisorId = optionalText(raw.supervisorId, "supervisorId", 64);
  const category = text(raw.category, "category", 32) || "PERMANENT";
  if (!CATEGORIES.has(category)) fieldErrors.category = ["Select a valid category."];

  const hiredAt = text(raw.hiredAt, "hiredAt", 10);
  if (!isDate(hiredAt)) fieldErrors.hiredAt = ["Enter a valid hire date."];
  const dateOfBirth = optionalText(raw.dateOfBirth, "dateOfBirth", 10);
  if (dateOfBirth && !isDate(dateOfBirth)) fieldErrors.dateOfBirth = ["Enter a valid date of birth."];

  let basicSalaryTzs: number | null = null;
  if (raw.basicSalaryTzs !== undefined && raw.basicSalaryTzs !== null && raw.basicSalaryTzs !== "") {
    const value = typeof raw.basicSalaryTzs === "number" ? raw.basicSalaryTzs : Number(raw.basicSalaryTzs);
    if (!Number.isFinite(value) || value < 0 || value > 1_000_000_000_000) {
      fieldErrors.basicSalaryTzs = ["Enter a valid salary amount."];
    } else {
      basicSalaryTzs = value;
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new EmployeeWriteError("Please correct the highlighted fields.", fieldErrors);
  }

  return {
    id: raw.id === undefined || raw.id === null || raw.id === "" ? undefined : text(raw.id, "id", 64),
    fullName,
    phone,
    email,
    dateOfBirth,
    nidaNumber: optionalText(raw.nidaNumber, "nidaNumber", 40),
    fromField: optionalText(raw.fromField, "fromField", 160),
    relativeName: optionalText(raw.relativeName, "relativeName", 120),
    relativePhone: optionalText(raw.relativePhone, "relativePhone", 20),
    sponsor1Name: optionalText(raw.sponsor1Name, "sponsor1Name", 120),
    sponsor1Phone: optionalText(raw.sponsor1Phone, "sponsor1Phone", 20),
    sponsor2Name: optionalText(raw.sponsor2Name, "sponsor2Name", 120),
    sponsor2Phone: optionalText(raw.sponsor2Phone, "sponsor2Phone", 20),
    departmentId,
    positionId,
    supervisorId,
    category: category as DesktopEmployeeInput["category"],
    salaryGrade: optionalText(raw.salaryGrade, "salaryGrade", 40),
    basicSalaryTzs,
    bankName: optionalText(raw.bankName, "bankName", 80),
    bankAccount: optionalText(raw.bankAccount, "bankAccount", 40),
    hiredAt,
    notes: optionalText(raw.notes, "notes", 2000),
  };
}

export function parseArchiveInput(input: unknown): { id: string; reason: string } {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new EmployeeWriteError("Invalid archive payload");
  }
  const raw = input as Record<string, unknown>;
  const id = text(raw.id, "id", 64);
  if (!ID_PATTERN.test(id)) throw new EmployeeWriteError("Invalid employee id");
  const reason = text(raw.reason, "reason", 500);
  if (reason.length < 3) {
    throw new EmployeeWriteError("Enter a reason for archiving.", { reason: ["Enter a reason for archiving."] });
  }
  return { id, reason };
}

/** Fields that require `management.sensitive.view` before they may be stored. */
export function sensitiveFieldsPresent(input: DesktopEmployeeInput): (typeof EMPLOYEE_SENSITIVE_FIELDS)[number][] {
  return EMPLOYEE_SENSITIVE_FIELDS.filter((field) => {
    const value = input[field];
    return value !== null && value !== undefined && value !== "" && value !== 0;
  });
}

type EmployeeRow = Record<string, unknown>;

function sameIdentity(candidate: EmployeeRow, input: DesktopEmployeeInput): boolean {
  const name = normalizedName(String(candidate.fullName ?? ""));
  const candidatePhone = normalizedPhone(String(candidate.phone ?? ""));
  const phone = normalizedPhone(input.phone);
  const dob = typeof candidate.dateOfBirth === "string" ? candidate.dateOfBirth.slice(0, 10) : null;
  const email = typeof candidate.email === "string" ? candidate.email.trim().toLowerCase() : null;
  const nida = normalizedNida(typeof candidate.nidaNumber === "string" ? candidate.nidaNumber : null);
  return (
    (name === normalizedName(input.fullName) && candidatePhone === phone) ||
    (input.dateOfBirth && name === normalizedName(input.fullName) && dob === input.dateOfBirth) ||
    Boolean(input.email && email === input.email.trim().toLowerCase()) ||
    Boolean(input.nidaNumber && nida === normalizedNida(input.nidaNumber) && nida.length > 0)
  );
}

/** Local duplicate prevention mirrors the server's name/phone/DOB/email/NIDA rules. */
export function assertNotDuplicate(
  rows: EmployeeRow[],
  input: DesktopEmployeeInput,
  exceptId?: string,
): void {
  const duplicate = rows.find((row) => row.id !== exceptId && sameIdentity(row, input));
  if (!duplicate) return;
  const errors: Record<string, string[]> = { fullName: ["An employee with these details already exists."] };
  if (input.email) errors.email = ["An employee with these details already exists."];
  if (input.nidaNumber) errors.nidaNumber = ["An employee with these details already exists."];
  throw new EmployeeWriteError("A matching employee already exists.", errors);
}

export function employeeRowFromInput(
  input: DesktopEmployeeInput,
  options: { createdById: string; canSeeSensitive: boolean },
): Record<string, unknown> {
  return {
    fullName: input.fullName,
    phone: input.phone,
    email: input.email ?? null,
    dateOfBirth: input.dateOfBirth ?? null,
    nidaNumber: options.canSeeSensitive ? input.nidaNumber ?? null : null,
    fromField: input.fromField ?? null,
    relativeName: input.relativeName ?? null,
    relativePhone: input.relativePhone ?? null,
    sponsor1Name: input.sponsor1Name ?? null,
    sponsor1Phone: input.sponsor1Phone ?? null,
    sponsor2Name: input.sponsor2Name ?? null,
    sponsor2Phone: input.sponsor2Phone ?? null,
    departmentId: input.departmentId,
    positionId: input.positionId ?? null,
    supervisorId: input.supervisorId ?? null,
    category: input.category,
    salaryGrade: options.canSeeSensitive ? input.salaryGrade ?? null : null,
    basicSalaryTzs:
      options.canSeeSensitive && input.basicSalaryTzs !== null ? String(input.basicSalaryTzs) : null,
    bankName: options.canSeeSensitive ? input.bankName ?? null : null,
    bankAccount: options.canSeeSensitive ? input.bankAccount ?? null : null,
    status: "ACTIVE",
    hiredAt: input.hiredAt,
    notes: input.notes ?? null,
    createdById: options.createdById,
  };
}
