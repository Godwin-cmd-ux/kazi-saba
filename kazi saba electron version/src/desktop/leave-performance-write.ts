import type {
  DesktopLeaveDecisionInput,
  DesktopLeaveRequestInput,
  DesktopPerformanceReportInput,
  DesktopPerformanceReviewInput,
} from "./types.js";
import { HrWriteError } from "./casual-contract-write.js";

export const LEAVE_TYPES = [
  "ANNUAL",
  "SICK",
  "MATERNITY",
  "PATERNITY",
  "COMPASSIONATE",
  "UNPAID",
] as const;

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

function idValue(value: unknown, field: string): string {
  const id = text(value, field, 64);
  if (!ID_PATTERN.test(id)) throw new HrWriteError(`Invalid ${field}`);
  return id;
}

/** Inclusive calendar days between two YYYY-MM-DD dates (website rule). */
export function inclusiveDays(startDate: string, endDate: string): number {
  const start = Date.parse(`${startDate}T00:00:00.000Z`);
  const end = Date.parse(`${endDate}T00:00:00.000Z`);
  return Math.max(1, Math.floor((end - start) / 86_400_000) + 1);
}

function todayUtcString(): string {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()))
    .toISOString()
    .slice(0, 10);
}

export function parseLeaveRequestInput(input: unknown): DesktopLeaveRequestInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new HrWriteError("Invalid leave request payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};

  const mode = text(raw.mode, "mode", 20);
  if (mode !== "self" && mode !== "management") {
    if (mode === "department") {
      throw new HrWriteError("Leave requests for other departments require a connection.");
    }
    throw new HrWriteError("Invalid leave request mode");
  }

  const employeeId = text(raw.employeeId, "employeeId", 64);
  if (!ID_PATTERN.test(employeeId)) fieldErrors.employeeId = ["Select an employee."];

  const type = text(raw.type, "type", 20);
  if (!LEAVE_TYPES.includes(type as (typeof LEAVE_TYPES)[number])) {
    fieldErrors.type = ["Select a valid leave type."];
  }

  const startDate = text(raw.startDate, "startDate", 10);
  if (!isDate(startDate)) fieldErrors.startDate = ["Enter a valid start date."];
  const endDate = text(raw.endDate, "endDate", 10);
  if (!isDate(endDate)) fieldErrors.endDate = ["Enter a valid end date."];
  if (isDate(startDate) && isDate(endDate) && endDate < startDate) {
    fieldErrors.endDate = ["The end date cannot be before the start date."];
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new HrWriteError("Please correct the highlighted fields.", fieldErrors);
  }

  return {
    mode,
    employeeId,
    type,
    startDate,
    endDate,
    reason: optionalText(raw.reason, "reason", 1000),
  };
}

export function parseLeaveDecisionInput(input: unknown): DesktopLeaveDecisionInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new HrWriteError("Invalid leave decision payload");
  }
  const raw = input as Record<string, unknown>;
  const id = idValue(raw.id, "id");
  const decision = text(raw.decision, "decision", 20);
  if (decision !== "approve" && decision !== "reject") {
    throw new HrWriteError("Select a valid decision.");
  }
  const note = optionalText(raw.note, "decisionNote", 1000);
  if (decision === "reject" && (note ?? "").length < 3) {
    throw new HrWriteError("Please correct the highlighted fields.", {
      decisionNote: ["Enter the decision note."],
    });
  }
  return { id, decision, note };
}

export function parsePerformanceReportInput(input: unknown): DesktopPerformanceReportInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new HrWriteError("Invalid performance report payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};

  const reportId =
    raw.reportId === undefined || raw.reportId === null || raw.reportId === ""
      ? null
      : idValue(raw.reportId, "reportId");
  const employeeId = text(raw.employeeId, "employeeId", 64);
  if (!ID_PATTERN.test(employeeId)) fieldErrors.employeeId = ["Select an employee."];
  const departmentId = text(raw.departmentId, "departmentId", 64);
  if (!ID_PATTERN.test(departmentId)) fieldErrors.departmentId = ["Select a department."];

  const reportDate = text(raw.reportDate, "reportDate", 10);
  if (!isDate(reportDate)) {
    fieldErrors.reportDate = ["Enter a valid report date."];
  } else if (reportDate > todayUtcString()) {
    fieldErrors.reportDate = ["The report date cannot be in the future."];
  }

  const workCompleted = text(raw.workCompleted, "workCompleted", 20_000);
  if (workCompleted.length < 5) {
    fieldErrors.workCompleted = ["Describe the work completed."];
  }

  const intent = text(raw.intent, "intent", 10);
  if (intent !== "draft" && intent !== "submit") {
    fieldErrors.intent = ["Select a valid action."];
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new HrWriteError("Please correct the highlighted fields.", fieldErrors);
  }

  return {
    reportId,
    employeeId,
    departmentId,
    reportDate,
    workCompleted,
    activities: optionalText(raw.activities, "activities", 4000),
    achievements: optionalText(raw.achievements, "achievements", 4000),
    challenges: optionalText(raw.challenges, "challenges", 4000),
    intent: intent as DesktopPerformanceReportInput["intent"],
  };
}

export function parsePerformanceReviewInput(input: unknown): DesktopPerformanceReviewInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new HrWriteError("Invalid performance review payload");
  }
  const raw = input as Record<string, unknown>;
  const id = idValue(raw.id, "id");
  const decision = text(raw.decision, "decision", 20);
  if (decision !== "review" && decision !== "return") {
    throw new HrWriteError("Select a valid decision.");
  }
  const comment = optionalText(raw.comment, "comment", 4000);
  if (decision === "return" && (comment ?? "").length < 3) {
    throw new HrWriteError("Please correct the highlighted fields.", {
      comment: ["Enter the reason for returning the report."],
    });
  }
  return { id, decision, comment };
}
