import type { FieldMeta } from "./models.js";

export class ValueConversionError extends Error {
  readonly code = "VALUE_CONVERSION";

  constructor(field: string, message: string) {
    super(`${field}: ${message}`);
    this.name = "ValueConversionError";
  }
}

/**
 * Converts a JSON / JS value into the representation stored in SQLite.
 * Dates become ISO strings, Decimals and BigInts become strings (no precision
 * loss), booleans become 0/1, scalar lists and Json become JSON text.
 */
export function toStorageValue(field: FieldMeta, value: unknown, fieldName = "value"): unknown {
  if (value === undefined || value === null) return null;

  if (field.isList) {
    if (!Array.isArray(value)) throw new ValueConversionError(fieldName, "expected an array");
    return JSON.stringify(value);
  }

  switch (field.type) {
    case "String":
      return typeof value === "string" ? value : String(value);
    case "Int": {
      const numeric = typeof value === "number" ? value : Number(value);
      if (!Number.isInteger(numeric)) throw new ValueConversionError(fieldName, "expected an integer");
      return numeric;
    }
    case "Float": {
      const numeric = typeof value === "number" ? value : Number(value);
      if (!Number.isFinite(numeric)) throw new ValueConversionError(fieldName, "expected a number");
      return numeric;
    }
    case "Boolean":
      return value === true || value === 1 || value === "1" || value === "true" ? 1 : 0;
    case "DateTime": {
      const date = value instanceof Date ? value : new Date(String(value));
      if (Number.isNaN(date.getTime())) throw new ValueConversionError(fieldName, "expected a valid date");
      return date.toISOString();
    }
    case "Decimal":
    case "BigInt":
      return String(value);
    case "Json":
      return JSON.stringify(value);
    case "Bytes":
      return value;
    default:
      return value;
  }
}

/** Converts a stored SQLite value back into a JSON-safe value. */
export function fromStorageValue(field: FieldMeta, value: unknown): unknown {
  if (value === undefined || value === null) return null;

  if (field.isList) {
    if (typeof value !== "string") return value;
    try {
      return JSON.parse(value);
    } catch {
      return null;
    }
  }

  switch (field.type) {
    case "Boolean":
      return value === 1 || value === "1" || value === true;
    case "Int":
    case "Float":
      return typeof value === "number" ? value : Number(value);
    case "Json":
      if (typeof value !== "string") return value;
      try {
        return JSON.parse(value);
      } catch {
        return null;
      }
    case "Decimal":
    case "BigInt":
      return String(value);
    case "Bytes":
      return value;
    default:
      return value;
  }
}
