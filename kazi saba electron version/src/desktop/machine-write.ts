import type { DesktopMachineInput, DesktopMachineStatusInput } from "./types.js";

export class MachineWriteError extends Error {
  readonly fieldErrors: Record<string, string[]>;

  constructor(message: string, fieldErrors: Record<string, string[]> = {}) {
    super(message);
    this.name = "MachineWriteError";
    this.fieldErrors = fieldErrors;
  }
}

const CODE_PATTERN = /^[A-Z0-9-]{3,20}$/;
export const MACHINE_CATEGORIES = [
  "ELUTION_PLANT",
  "CRUSHER",
  "MILL",
  "CONCENTRATOR",
  "GENERATOR",
  "VEHICLE",
  "OTHER",
] as const;
export const MACHINE_STATUSES = [
  "OPERATIONAL",
  "UNDER_MAINTENANCE",
  "OUT_OF_SERVICE",
  "RETIRED",
] as const;

function text(value: unknown, field: string, max: number): string {
  if (typeof value !== "string") throw new MachineWriteError(`${field} must be text`);
  const trimmed = value.trim();
  if (trimmed.length > max) throw new MachineWriteError(`${field} is too long`);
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

/** Validates a machine registration exactly as the Engineering form does. */
export function parseMachineInput(input: unknown): DesktopMachineInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new MachineWriteError("Invalid machine payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};

  const code = text(raw.code, "code", 20).toUpperCase();
  if (!CODE_PATTERN.test(code)) {
    fieldErrors.code = ["Use 3–20 capital letters, digits or dashes."];
  }
  const name = text(raw.name, "name", 120);
  if (name.length < 3) fieldErrors.name = ["Enter the machine name."];

  const category = text(raw.category, "category", 32) || "OTHER";
  if (!(MACHINE_CATEGORIES as readonly string[]).includes(category)) {
    fieldErrors.category = ["Select a valid category."];
  }
  const status = text(raw.status, "status", 32) || "OPERATIONAL";
  if (!(MACHINE_STATUSES as readonly string[]).includes(status)) {
    fieldErrors.status = ["Select a valid status."];
  }

  const commissionedAt = optionalText(raw.commissionedAt, "commissionedAt", 10);
  if (commissionedAt && !isDate(commissionedAt)) {
    fieldErrors.commissionedAt = ["Enter a valid commissioning date."];
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new MachineWriteError("Please correct the highlighted fields.", fieldErrors);
  }

  return {
    code,
    name,
    category: category as DesktopMachineInput["category"],
    status: status as DesktopMachineInput["status"],
    location: optionalText(raw.location, "location", 120),
    commissionedAt,
    notes: optionalText(raw.notes, "notes", 2000),
  };
}

export function parseMachineStatusInput(input: unknown): DesktopMachineStatusInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new MachineWriteError("Invalid machine status payload");
  }
  const raw = input as Record<string, unknown>;
  const id = text(raw.id, "id", 64);
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) throw new MachineWriteError("Invalid machine id");
  const status = text(raw.status, "status", 32);
  if (!(MACHINE_STATUSES as readonly string[]).includes(status)) {
    throw new MachineWriteError("Select a valid machine status.");
  }
  return { id, status: status as DesktopMachineStatusInput["status"] };
}

type MachineRow = Record<string, unknown>;

/** Local duplicate prevention mirrors the server's code and name rules. */
export function assertNotDuplicateMachine(rows: MachineRow[], input: DesktopMachineInput): void {
  const code = input.code.toUpperCase();
  const name = normalizedName(input.name);
  const duplicateCode = rows.find((row) => String(row.code ?? "").toUpperCase() === code);
  if (duplicateCode) {
    throw new MachineWriteError("A machine with this code already exists.", {
      code: ["A machine with this code already exists."],
    });
  }
  const duplicateName = rows.find((row) => normalizedName(String(row.name ?? "")) === name);
  if (duplicateName) {
    throw new MachineWriteError("A machine with this name already exists.", {
      name: ["A machine with this name already exists."],
    });
  }
}

export function machineRowFromInput(
  input: DesktopMachineInput,
  options: { createdById: string },
): Record<string, unknown> {
  return {
    code: input.code,
    name: input.name,
    category: input.category,
    status: input.status,
    location: input.location ?? null,
    commissionedAt: input.commissionedAt ?? null,
    notes: input.notes ?? null,
    createdById: options.createdById,
  };
}
