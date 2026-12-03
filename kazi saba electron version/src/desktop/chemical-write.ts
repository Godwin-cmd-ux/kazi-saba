import type { DesktopChemicalInput } from "./types.js";

export class ChemicalWriteError extends Error {
  readonly fieldErrors: Record<string, string[]>;

  constructor(message: string, fieldErrors: Record<string, string[]> = {}) {
    super(message);
    this.name = "ChemicalWriteError";
    this.fieldErrors = fieldErrors;
  }
}

const CODE_PATTERN = /^[A-Z0-9-]{2,20}$/;
export const CHEMICAL_UNITS = ["KG", "G", "L", "ML", "UNIT"] as const;

function text(value: unknown, field: string, max: number): string {
  if (typeof value !== "string") throw new ChemicalWriteError(`${field} must be text`);
  const trimmed = value.trim();
  if (trimmed.length > max) throw new ChemicalWriteError(`${field} is too long`);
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

/** Validates a chemical registration exactly as the register form does. */
export function parseChemicalInput(input: unknown): DesktopChemicalInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new ChemicalWriteError("Invalid chemical payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};

  const code = text(raw.code, "code", 20).toUpperCase();
  if (!CODE_PATTERN.test(code)) {
    fieldErrors.code = ["Use 2–20 capital letters, digits or dashes."];
  }
  const name = text(raw.name, "name", 120);
  if (name.length < 3) fieldErrors.name = ["Enter the chemical name."];

  const baseUnitRaw = typeof raw.baseUnit === "string" ? raw.baseUnit.trim() : "";
  const baseUnit = baseUnitRaw.toUpperCase() || "KG";
  if (!(CHEMICAL_UNITS as readonly string[]).includes(baseUnit)) {
    fieldErrors.baseUnit = ["Select a valid base unit."];
  }

  let reorderLevel: number | null = null;
  if (raw.reorderLevel !== undefined && raw.reorderLevel !== null && raw.reorderLevel !== "") {
    const value = typeof raw.reorderLevel === "number" ? raw.reorderLevel : Number(raw.reorderLevel);
    if (!Number.isFinite(value) || value < 0 || value > 1_000_000) {
      fieldErrors.reorderLevel = ["Enter a reorder level of 0 or more."];
    } else {
      reorderLevel = value;
    }
  }

  const gclaPermitExpiry = optionalText(raw.gclaPermitExpiry, "gclaPermitExpiry", 10);
  if (gclaPermitExpiry && !isDate(gclaPermitExpiry)) {
    fieldErrors.gclaPermitExpiry = ["Enter a valid permit expiry date."];
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new ChemicalWriteError("Please correct the highlighted fields.", fieldErrors);
  }

  return {
    code,
    name,
    casNumber: optionalText(raw.casNumber, "casNumber", 40),
    hazardClass: optionalText(raw.hazardClass, "hazardClass", 60),
    baseUnit: baseUnit as DesktopChemicalInput["baseUnit"],
    reorderLevel,
    gclaRegistration: optionalText(raw.gclaRegistration, "gclaRegistration", 60),
    gclaPermitExpiry,
    sdsVersion: optionalText(raw.sdsVersion, "sdsVersion", 40),
    defaultLocationId: optionalText(raw.defaultLocationId, "defaultLocationId", 64),
    notes: optionalText(raw.notes, "notes", 2000),
  };
}

type ChemicalRow = Record<string, unknown>;

/** Local duplicate prevention mirrors the server's code and name rules. */
export function assertNotDuplicateChemical(
  rows: ChemicalRow[],
  input: DesktopChemicalInput,
): void {
  const code = input.code.toUpperCase();
  const name = normalizedName(input.name);
  const duplicateCode = rows.find((row) => String(row.code ?? "").toUpperCase() === code);
  if (duplicateCode) {
    throw new ChemicalWriteError("A chemical with this code already exists.", {
      code: ["A chemical with this code already exists."],
    });
  }
  const duplicateName = rows.find((row) => normalizedName(String(row.name ?? "")) === name);
  if (duplicateName) {
    throw new ChemicalWriteError("A chemical with this name already exists.", {
      name: ["A chemical with this name already exists."],
    });
  }
}

export function chemicalRowFromInput(
  input: DesktopChemicalInput,
  options: { createdById: string },
): Record<string, unknown> {
  return {
    code: input.code,
    name: input.name,
    casNumber: input.casNumber ?? null,
    hazardClass: input.hazardClass ?? null,
    baseUnit: input.baseUnit,
    reorderLevel: input.reorderLevel === null || input.reorderLevel === undefined
      ? null
      : String(input.reorderLevel),
    gclaRegistration: input.gclaRegistration ?? null,
    gclaPermitExpiry: input.gclaPermitExpiry
      ? `${input.gclaPermitExpiry}T00:00:00.000Z`
      : null,
    sdsVersion: input.sdsVersion ?? null,
    defaultLocationId: input.defaultLocationId ?? null,
    notes: input.notes ?? null,
    isActive: true,
    createdById: options.createdById,
  };
}
