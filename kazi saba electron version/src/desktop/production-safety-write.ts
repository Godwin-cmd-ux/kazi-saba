import type {
  DesktopProductionInput,
  DesktopSafetyCloseInput,
  DesktopSafetyInput,
} from "./types.js";

export class ProductionSafetyWriteError extends Error {
  readonly fieldErrors: Record<string, string[]>;

  constructor(message: string, fieldErrors: Record<string, string[]> = {}) {
    super(message);
    this.name = "ProductionSafetyWriteError";
    this.fieldErrors = fieldErrors;
  }
}

const SHIFTS = ["DAY", "NIGHT"] as const;
const SAFETY_TYPES = ["ROUTINE", "HAZARD", "INCIDENT"] as const;
const RISK_LEVELS = ["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;
const ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

function text(value: unknown, field: string, max: number): string {
  if (typeof value !== "string") throw new ProductionSafetyWriteError(`${field} must be text`);
  const trimmed = value.trim();
  if (trimmed.length > max) throw new ProductionSafetyWriteError(`${field} is too long`);
  return trimmed;
}

function optionalText(value: unknown, field: string, max: number): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = text(value, field, max);
  return trimmed.length > 0 ? trimmed : null;
}

function optionalNumber(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function isDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00.000Z`));
}

/** Validates a daily production report exactly as the Engineering form does. */
export function parseProductionInput(input: unknown): DesktopProductionInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new ProductionSafetyWriteError("Invalid production payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};

  const reportDate = text(raw.reportDate, "reportDate", 10).slice(0, 10);
  if (!isDate(reportDate)) fieldErrors.reportDate = ["Select the report date."];
  const shift = text(raw.shift, "shift", 16) || "DAY";
  if (!(SHIFTS as readonly string[]).includes(shift)) fieldErrors.shift = ["Select a valid shift."];

  const tonsMilled = optionalNumber(raw.tonsMilled);
  if (tonsMilled === null || tonsMilled <= 0 || tonsMilled > 100_000) {
    fieldErrors.tonsMilled = ["Enter a valid tonnage milled."];
  }
  const goldProduced = optionalNumber(raw.goldProduced);
  if (goldProduced === null || goldProduced <= 0 || goldProduced > 1_000_000) {
    fieldErrors.goldProduced = ["Enter a valid gold output."];
  }
  const headGrade = optionalNumber(raw.headGrade);
  if (headGrade !== null && (headGrade < 0 || headGrade > 10_000)) {
    fieldErrors.headGrade = ["Enter a valid head grade."];
  }
  const recoveryPct = optionalNumber(raw.recoveryPct);
  if (recoveryPct !== null && (recoveryPct < 0 || recoveryPct > 100)) {
    fieldErrors.recoveryPct = ["Enter a valid recovery percentage."];
  }
  const tailingsGrade = optionalNumber(raw.tailingsGrade);
  if (tailingsGrade !== null && (tailingsGrade < 0 || tailingsGrade > 10_000)) {
    fieldErrors.tailingsGrade = ["Enter a valid tailings grade."];
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new ProductionSafetyWriteError("Please correct the highlighted fields.", fieldErrors);
  }

  return {
    reportDate,
    shift: shift as DesktopProductionInput["shift"],
    machineId: optionalText(raw.machineId, "machineId", 64),
    tonsMilled: tonsMilled as number,
    goldProduced: goldProduced as number,
    headGrade,
    recoveryPct,
    tailingsGrade,
    notes: optionalText(raw.notes, "notes", 2_000),
  };
}

export function productionRowFromInput(
  input: DesktopProductionInput,
  options: { createdById: string },
): Record<string, unknown> {
  return {
    reportDate: input.reportDate,
    shift: input.shift,
    machineId: input.machineId ?? null,
    tonsMilled: String(input.tonsMilled),
    headGrade: String(input.headGrade ?? 0),
    recoveryPct: String(input.recoveryPct ?? 0),
    goldProduced: String(input.goldProduced),
    tailingsGrade:
      input.tailingsGrade === null || input.tailingsGrade === undefined
        ? null
        : String(input.tailingsGrade),
    notes: input.notes ?? null,
    createdById: options.createdById,
  };
}

/** Validates a safety inspection exactly as the Engineering form does. */
export function parseSafetyInput(input: unknown): DesktopSafetyInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new ProductionSafetyWriteError("Invalid safety payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};

  const inspectionDate = text(raw.inspectionDate, "inspectionDate", 10).slice(0, 10);
  if (!isDate(inspectionDate)) fieldErrors.inspectionDate = ["Select the inspection date."];
  const area = text(raw.area, "area", 120);
  if (area.length < 3) fieldErrors.area = ["Enter the inspection area."];
  const inspectionType = text(raw.inspectionType, "inspectionType", 16) || "ROUTINE";
  if (!(SAFETY_TYPES as readonly string[]).includes(inspectionType)) {
    fieldErrors.inspectionType = ["Select a valid inspection type."];
  }
  const riskLevel = text(raw.riskLevel, "riskLevel", 16) || "LOW";
  if (!(RISK_LEVELS as readonly string[]).includes(riskLevel)) {
    fieldErrors.riskLevel = ["Select a valid risk level."];
  }
  const findings = text(raw.findings, "findings", 4_000);
  if (findings.length < 3) fieldErrors.findings = ["Describe the findings."];

  if (Object.keys(fieldErrors).length > 0) {
    throw new ProductionSafetyWriteError("Please correct the highlighted fields.", fieldErrors);
  }

  return {
    inspectionDate,
    area,
    inspectionType: inspectionType as DesktopSafetyInput["inspectionType"],
    riskLevel: riskLevel as DesktopSafetyInput["riskLevel"],
    findings,
    correctiveAction: optionalText(raw.correctiveAction, "correctiveAction", 4_000),
    machineId: optionalText(raw.machineId, "machineId", 64),
  };
}

export function safetyRowFromInput(
  input: DesktopSafetyInput,
  options: { createdById: string },
): Record<string, unknown> {
  return {
    inspectionDate: input.inspectionDate,
    area: input.area,
    inspectionType: input.inspectionType,
    riskLevel: input.riskLevel,
    findings: input.findings,
    correctiveAction: input.correctiveAction ?? null,
    machineId: input.machineId ?? null,
    status: "OPEN",
    createdById: options.createdById,
  };
}

export function parseSafetyCloseInput(input: unknown): DesktopSafetyCloseInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new ProductionSafetyWriteError("Invalid safety close payload");
  }
  const raw = input as Record<string, unknown>;
  const id = text(raw.id, "id", 64);
  if (!ID_PATTERN.test(id)) throw new ProductionSafetyWriteError("Invalid inspection id");
  return { id, closeNote: optionalText(raw.closeNote, "closeNote", 4_000) };
}
