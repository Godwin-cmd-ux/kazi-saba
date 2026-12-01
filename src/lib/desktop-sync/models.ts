import { Prisma } from "@prisma/client";

type DmmfField = {
  name: string;
  kind: string;
  type: string;
  isList: boolean;
  isRequired: boolean;
  hasDefaultValue: boolean;
};

type DmmfModel = {
  name: string;
  fields: DmmfField[];
};

type DmmfDatamodel = {
  models: DmmfModel[];
  enums: { name: string; values: { name: string }[] }[];
};

const dmmf = (
  Prisma as unknown as { dmmf?: { datamodel?: DmmfDatamodel } }
).dmmf?.datamodel;

if (!dmmf) {
  throw new Error("Prisma DMMF metadata is unavailable; desktop synchronization cannot start.");
}

export const PRISMA_MODELS = new Map<string, DmmfModel>(
  dmmf.models.map((model) => [model.name, model]),
);

export const PRISMA_ENUMS = new Map<string, string[]>(
  dmmf.enums.map((entry) => [entry.name, entry.values.map((value) => value.name)]),
);

export class SyncModelError extends Error {
  readonly code = "SYNC_MODEL_ERROR";

  constructor(message: string) {
    super(message);
    this.name = "SyncModelError";
  }
}

export function getDmmfModel(modelName: string): DmmfModel {
  const model = PRISMA_MODELS.get(modelName);
  if (!model) throw new SyncModelError(`Unknown model ${modelName}`);
  return model;
}

/** Scalar and enum fields only; relations and unsupported fields never leave the server. */
export function readableFieldNames(modelName: string): string[] {
  return getDmmfModel(modelName)
    .fields.filter(
      (field) =>
        (field.kind === "scalar" || field.kind === "enum") &&
        field.type !== "Bytes",
    )
    .map((field) => field.name);
}

export function versionFieldOf(modelName: string): string | null {
  const model = getDmmfModel(modelName);
  const field = model.fields.find(
    (entry) => entry.name === "updatedAt" && entry.kind === "scalar" && entry.type === "DateTime",
  );
  return field ? field.name : null;
}

export function fieldOf(modelName: string, fieldName: string): DmmfField | null {
  return getDmmfModel(modelName).fields.find((field) => field.name === fieldName) ?? null;
}

/**
 * Builds a Prisma `select` with only JSON-safe scalar fields. `deny` is for
 * credentials and other fields that must never be replicated to a desktop.
 */
export function buildSelect(
  modelName: string,
  deny: readonly string[] = [],
  extra: readonly string[] = [],
): Record<string, true> {
  const denied = new Set(deny);
  const select: Record<string, true> = {};
  for (const name of readableFieldNames(modelName)) {
    if (!denied.has(name)) select[name] = true;
  }
  for (const name of extra) select[name] = true;
  // The primary key is always required for reconciliation.
  select.id = true;
  return select;
}

/**
 * Converts a Prisma row into JSON-safe values. Decimal and BigInt become
 * strings so no precision is lost over JSON or SQLite.
 */
export function serializeRow(
  modelName: string,
  row: Record<string, unknown>,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  const fields = new Map(getDmmfModel(modelName).fields.map((field) => [field.name, field]));

  for (const [name, value] of Object.entries(row)) {
    const field = fields.get(name);
    if (!field) continue;
    if (value === null || value === undefined) {
      result[name] = null;
      continue;
    }
    if (value instanceof Date) {
      result[name] = value.toISOString();
      continue;
    }
    if (typeof value === "bigint") {
      result[name] = value.toString();
      continue;
    }
    if (Buffer.isBuffer(value)) {
      result[name] = value.toString("base64");
      continue;
    }
    if (
      typeof value === "object" &&
      value !== null &&
      typeof (value as { toFixed?: unknown }).toFixed === "function"
    ) {
      // Prisma Decimal
      result[name] = String(value);
      continue;
    }
    result[name] = value;
  }

  return result;
}

export function enumValuesOf(fieldType: string): string[] {
  return PRISMA_ENUMS.get(fieldType) ?? [];
}
