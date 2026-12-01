import type { DesktopRecordListArgs } from "./types.js";

export class IpcValidationError extends Error {
  readonly code = "IPC_VALIDATION";

  constructor(message: string) {
    super(message);
    this.name = "IpcValidationError";
  }
}

const RESOURCE_PATTERN = /^[A-Za-z][A-Za-z0-9]{0,63}$/;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;
const FIELD_PATTERN = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;

function asObject(input: unknown): Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new IpcValidationError("Arguments must be an object");
  }
  return input as Record<string, unknown>;
}

function knownResource(value: unknown, hasResource: (resource: string) => boolean): string {
  if (typeof value !== "string" || !RESOURCE_PATTERN.test(value)) {
    throw new IpcValidationError("Invalid resource name");
  }
  if (!hasResource(value)) {
    throw new IpcValidationError(`Unknown resource: ${value}`);
  }
  return value;
}

function optionalInteger(value: unknown, fallback: number, minimum: number, maximum: number): number {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "number" || !Number.isInteger(value) || value < minimum || value > maximum) {
    throw new IpcValidationError(`Expected an integer between ${minimum} and ${maximum}`);
  }
  return value;
}

function parseWhere(value: unknown): Record<string, string | number | boolean | null> | undefined {
  if (value === undefined || value === null) return undefined;
  const object = asObject(value);
  const entries = Object.entries(object);
  if (entries.length > 10) throw new IpcValidationError("Too many filters");
  const where: Record<string, string | number | boolean | null> = {};
  for (const [key, raw] of entries) {
    if (!FIELD_PATTERN.test(key)) throw new IpcValidationError(`Invalid filter field: ${key}`);
    if (typeof raw === "string") {
      if (raw.length > 500) throw new IpcValidationError("Filter value is too long");
      where[key] = raw;
    } else if (typeof raw === "number") {
      if (!Number.isFinite(raw)) throw new IpcValidationError("Invalid numeric filter");
      where[key] = raw;
    } else if (typeof raw === "boolean" || raw === null) {
      where[key] = raw;
    } else {
      throw new IpcValidationError("Unsupported filter value");
    }
  }
  return where;
}

/** Validates the read-only local database bridge used by the page. */
export function parseListArgs(
  input: unknown,
  hasResource: (resource: string) => boolean,
): DesktopRecordListArgs {
  const args = asObject(input);
  const resource = knownResource(args.resource, hasResource);
  const limit = optionalInteger(args.limit, 100, 1, 5_000);
  const offset = optionalInteger(args.offset, 0, 0, 1_000_000);
  const where = parseWhere(args.where);
  let search: string | undefined;
  if (args.search !== undefined && args.search !== null) {
    if (typeof args.search !== "string" || args.search.length > 120) {
      throw new IpcValidationError("Invalid search text");
    }
    search = args.search;
  }
  return { resource, limit, offset, where, search };
}

export function parseGetArgs(
  input: unknown,
  hasResource: (resource: string) => boolean,
): { resource: string; id: string } {
  const args = asObject(input);
  const resource = knownResource(args.resource, hasResource);
  if (typeof args.id !== "string" || !ID_PATTERN.test(args.id)) {
    throw new IpcValidationError("Invalid record id");
  }
  return { resource, id: args.id };
}

export function parseCountArgs(
  input: unknown,
  hasResource: (resource: string) => boolean,
): { resource: string; where?: Record<string, string | number | boolean | null>; search?: string } {
  const parsed = parseListArgs(input, hasResource);
  return { resource: parsed.resource, where: parsed.where, search: parsed.search };
}
