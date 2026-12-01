import type {
  DesktopExternalContractArchiveInput,
  DesktopExternalContractInput,
  DesktopExternalContractStatusInput,
} from "./types.js";
import { HrWriteError } from "./casual-contract-write.js";

export const EXTERNAL_CONTRACT_CATEGORIES = [
  "SUPPLIER",
  "CONTRACTOR",
  "SERVICE_PROVIDER",
  "CONSULTANT",
  "PARTNER",
  "OTHER",
] as const;

export const EXTERNAL_CONTRACT_ACTIVE_STATUSES = [
  "DRAFT",
  "ACTIVE",
  "COMPLETED",
  "TERMINATED",
] as const;

const ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

export function parseExternalContractInput(input: unknown): DesktopExternalContractInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new HrWriteError("Invalid external contract payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};

  const title = text(raw.title, "title", 160);
  if (title.length < 3) fieldErrors.title = ["Enter the contract title."];
  const reference = text(raw.reference, "reference", 80);
  if (reference.length < 3) fieldErrors.reference = ["Enter the contract reference."];
  const externalParty = text(raw.externalParty, "externalParty", 160);
  if (externalParty.length < 2) fieldErrors.externalParty = ["Enter the external party."];

  const category = text(raw.category, "category", 40);
  if (!EXTERNAL_CONTRACT_CATEGORIES.includes(category as (typeof EXTERNAL_CONTRACT_CATEGORIES)[number])) {
    fieldErrors.category = ["Select a valid category."];
  }

  const contactEmail = optionalText(raw.contactEmail, "contactEmail", 160);
  if (contactEmail && !EMAIL_PATTERN.test(contactEmail)) {
    fieldErrors.contactEmail = ["Enter a valid email address."];
  }

  const startDate = text(raw.startDate, "startDate", 10);
  if (!isDate(startDate)) fieldErrors.startDate = ["Enter a valid start date."];
  const endDate = optionalText(raw.endDate, "endDate", 10);
  if (endDate && !isDate(endDate)) fieldErrors.endDate = ["Enter a valid end date."];
  if (endDate && isDate(startDate) && endDate < startDate) {
    fieldErrors.endDate = ["The end date cannot be before the start date."];
  }

  let valueTzs: number | null = null;
  if (raw.valueTzs !== undefined && raw.valueTzs !== null && raw.valueTzs !== "") {
    const parsed = typeof raw.valueTzs === "number" ? raw.valueTzs : Number(raw.valueTzs);
    if (!Number.isFinite(parsed)) {
      fieldErrors.valueTzs = ["Enter a valid contract value."];
    } else if (parsed < 0.01) {
      fieldErrors.valueTzs = ["Enter a positive contract value."];
    } else if (parsed > 1_000_000_000_000) {
      fieldErrors.valueTzs = ["The contract value is too large."];
    } else {
      valueTzs = Math.round(parsed * 100) / 100;
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new HrWriteError("Please correct the highlighted fields.", fieldErrors);
  }

  const id = raw.id === undefined || raw.id === null ? undefined : idValue(raw.id, "id");
  return {
    ...(id ? { id } : {}),
    title,
    reference,
    externalParty,
    contactName: optionalText(raw.contactName, "contactName", 120),
    contactPhone: optionalText(raw.contactPhone, "contactPhone", 40),
    contactEmail,
    category,
    contractType: optionalText(raw.contractType, "contractType", 100),
    description: optionalText(raw.description, "description", 4000),
    startDate,
    endDate,
    valueTzs,
    terms: optionalText(raw.terms, "terms", 8000),
  };
}

export function parseExternalContractStatusInput(input: unknown): DesktopExternalContractStatusInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new HrWriteError("Invalid status payload");
  }
  const raw = input as Record<string, unknown>;
  const id = idValue(raw.id, "id");
  const status = text(raw.status, "status", 20);
  if (!EXTERNAL_CONTRACT_ACTIVE_STATUSES.includes(status as (typeof EXTERNAL_CONTRACT_ACTIVE_STATUSES)[number])) {
    throw new HrWriteError("Select a valid contract status.");
  }
  return { id, status: status as DesktopExternalContractStatusInput["status"] };
}

export function parseExternalContractArchiveInput(input: unknown): DesktopExternalContractArchiveInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new HrWriteError("Invalid archive payload");
  }
  const raw = input as Record<string, unknown>;
  const id = idValue(raw.id, "id");
  const reason = text(raw.reason, "archiveReason", 500);
  if (reason.length < 3) {
    throw new HrWriteError("Please correct the highlighted fields.", {
      archiveReason: ["Enter the archive reason."],
    });
  }
  return { id, reason };
}
