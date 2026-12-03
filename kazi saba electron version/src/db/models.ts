import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export type FieldMeta = {
  /** Prisma scalar type: String, Int, DateTime, Decimal, Boolean, Json, ... */
  type: string;
  isEnum: boolean;
  isList: boolean;
  optional: boolean;
  hasDefault: boolean;
  isId: boolean;
  isUpdatedAt: boolean;
  autoincrement: boolean;
  sqlType: string;
};

export type ModelMeta = {
  primaryKey: string[];
  versionField: string | null;
  fields: Record<string, FieldMeta>;
};

export class UnknownResourceError extends Error {
  readonly code = "UNKNOWN_RESOURCE";

  constructor(resource: string) {
    super(`Unknown sync resource: ${resource}`);
    this.name = "UnknownResourceError";
  }
}

type GeneratedMetadata = {
  generatedFrom: string;
  enums: string[];
  models: Record<string, ModelMeta>;
  withheldFields?: Record<string, string[]>;
};

const here = path.dirname(fileURLToPath(import.meta.url));
const metadataPath = path.join(here, "generated", "models.json");

if (!fs.existsSync(metadataPath)) {
  throw new Error(
    `Generated model metadata is missing (${metadataPath}). Run \`npm run schema:generate\` first.`,
  );
}

const generated = JSON.parse(fs.readFileSync(metadataPath, "utf8")) as GeneratedMetadata;

export const MODEL_META: Record<string, ModelMeta> = generated.models;
export const GENERATED_FROM: string = generated.generatedFrom;

/**
 * Columns the cloud never sends to a desktop (the server registry's
 * `denyFields`). Their local columns are nullable, and an older database that
 * was created before that rule is migrated on open.
 */
export const WITHHELD_FIELDS: Record<string, string[]> = generated.withheldFields ?? {};

export function hasModel(resource: string): boolean {
  return Object.prototype.hasOwnProperty.call(MODEL_META, resource);
}

export function modelMeta(resource: string): ModelMeta {
  const meta = MODEL_META[resource];
  if (!meta) throw new UnknownResourceError(resource);
  return meta;
}

export function modelNames(): string[] {
  return Object.keys(MODEL_META);
}

export function versionField(resource: string): string | null {
  return modelMeta(resource).versionField;
}
