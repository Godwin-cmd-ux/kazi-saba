#!/usr/bin/env node
/**
 * Generates the local SQLite schema and field metadata from the existing
 * Prisma schema in the website project. The Prisma schema stays the single
 * source of truth, so the desktop snapshot cannot drift from the cloud model.
 *
 * Usage: node scripts/generate-schema.mjs [path/to/schema.prisma]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const prismaPath = path.resolve(
  process.argv[2] ?? path.join(projectRoot, "..", "prisma", "schema.prisma"),
);
const outDir = path.join(projectRoot, "src", "db", "generated");

if (!fs.existsSync(prismaPath)) {
  console.error(`Prisma schema not found at ${prismaPath}`);
  process.exit(1);
}

const source = fs.readFileSync(prismaPath, "utf8");
const lines = source.split(/\r?\n/);

const modelNames = new Set();
const enums = new Set();

// Pass 1: collect every model and enum so the second pass can tell relation
// fields apart from scalar columns regardless of declaration order.
for (const raw of lines) {
  const line = raw.trim();
  if (!line || line.startsWith("//")) continue;
  const modelStart = /^model\s+(\w+)\s*\{/.exec(line);
  if (modelStart) modelNames.add(modelStart[1]);
  const enumStart = /^enum\s+(\w+)\s*\{/.exec(line);
  if (enumStart) enums.add(enumStart[1]);
}

function parseFieldList(raw) {
  return raw
    .split(",")
    .map((part) => part.trim().split("(")[0].trim())
    .filter(Boolean);
}

const models = new Map();
let current = null;
let block = null;

// Pass 2: parse fields, indexes and uniques.
for (const raw of lines) {
  const line = raw.trim();
  if (!line || line.startsWith("//")) continue;

  const modelStart = /^model\s+(\w+)\s*\{/.exec(line);
  if (modelStart) {
    current = { name: modelStart[1], fields: [], indexes: [], uniques: [] };
    models.set(current.name, current);
    block = "model";
    continue;
  }
  const enumStart = /^enum\s+(\w+)\s*\{/.exec(line);
  if (enumStart) {
    block = "enum";
    current = null;
    continue;
  }
  if (line === "}") {
    block = null;
    current = null;
    continue;
  }
  if (block !== "model" || !current) continue;

  if (line.startsWith("@@")) {
    const indexMatch = /^@@index\(\[([^\]]+)\]/.exec(line);
    if (indexMatch) {
      current.indexes.push(parseFieldList(indexMatch[1]));
      continue;
    }
    const uniqueMatch = /^@@unique\(\[([^\]]+)\]/.exec(line);
    if (uniqueMatch) {
      current.uniques.push(parseFieldList(uniqueMatch[1]));
    }
    continue;
  }

  const fieldMatch = /^(\w+)\s+([A-Za-z_][\w.]*)(\[\])?(\?)?\s*(.*)$/.exec(line);
  if (!fieldMatch) continue;

  const [, name, type, listSuffix, optionalSuffix, rest] = fieldMatch;
  const isList = Boolean(listSuffix);
  const optional = Boolean(optionalSuffix);

  // Relation fields have a model type and no column of their own.
  if (modelNames.has(type)) continue;

  const isEnum = enums.has(type);
  const isId = /@id\b/.test(rest);
  const isUnique = /@unique\b/.test(rest);
  const isUpdatedAt = /@updatedAt\b/.test(rest);
  const hasDefault = /@default\(/.test(rest);
  const autoincrement = /@default\(\s*autoincrement\(\)\s*\)/.test(rest);

  current.fields.push({
    name,
    type,
    isEnum,
    isList,
    optional,
    isId,
    isUnique,
    isUpdatedAt,
    hasDefault,
    autoincrement,
  });
}

const SQL_TYPES = {
  String: "TEXT",
  Int: "INTEGER",
  BigInt: "TEXT",
  Float: "REAL",
  Decimal: "TEXT",
  Boolean: "INTEGER",
  DateTime: "TEXT",
  Json: "TEXT",
  Bytes: "BLOB",
  Unsupported: "TEXT",
};

const scalarKinds = new Set(Object.keys(SQL_TYPES));

function sqlType(field) {
  if (field.isList) return "TEXT"; // scalar lists are stored as JSON
  if (field.isEnum) return "TEXT";
  return SQL_TYPES[field.type] ?? "TEXT";
}

function quote(identifier) {
  return `"${String(identifier).replaceAll('"', '""')}"`;
}

/**
 * Columns the cloud deliberately withholds from a desktop snapshot (the
 * resource registry's `denyFields`). The server never sends them, so the local
 * column must accept NULL even when the Prisma model requires a value.
 * Without this, one withheld column rejects its whole row, which used to abort
 * the entire snapshot transaction and leave the desktop mirror empty.
 */
const WITHHELD_FIELDS = {
  HrDocument: ["storageKey"],
  User: ["passwordHash"],
};

const ddl = [];
const meta = {
  generatedFrom: path.relative(projectRoot, prismaPath).replaceAll("\\", "/"),
  enums: [...enums].sort(),
  withheldFields: WITHHELD_FIELDS,
  models: {},
};

for (const model of models.values()) {
  const scalarFields = model.fields.filter((field) => field.isEnum || scalarKinds.has(field.type));
  if (scalarFields.length === 0) continue;

  const primaryKey = scalarFields.filter((field) => field.isId).map((field) => field.name);
  const columns = [];

  for (const field of scalarFields) {
    const parts = [quote(field.name), sqlType(field)];
    // Defaults are generated by the cloud (cuid, autoincrement, now); locally
    // they must be optional until the record has synchronized.
    const withheld = WITHHELD_FIELDS[model.name]?.includes(field.name) ?? false;
    const requiredLocally = !field.optional && !field.hasDefault && !field.isUpdatedAt && !withheld;
    if (requiredLocally) parts.push("NOT NULL");
    if (primaryKey.length === 1 && field.name === primaryKey[0]) parts.push("PRIMARY KEY");
    columns.push(parts.join(" "));
  }

  if (primaryKey.length > 1) {
    columns.push(`PRIMARY KEY (${primaryKey.map(quote).join(", ")})`);
  }

  const statements = [
    `CREATE TABLE IF NOT EXISTS ${quote(model.name)} (\n  ${columns.join(",\n  ")}\n);`,
  ];

  const usedIndexNames = new Set();
  const addIndex = (name, fields, unique) => {
    const safe = name.replace(/[^A-Za-z0-9_]/g, "_");
    if (usedIndexNames.has(safe)) return;
    usedIndexNames.add(safe);
    statements.push(
      `CREATE ${unique ? "UNIQUE " : ""}INDEX IF NOT EXISTS ${quote(safe)} ON ${quote(model.name)} (${fields
        .map(quote)
        .join(", ")});`,
    );
  };

  for (const field of scalarFields) {
    if (field.isUnique && !field.isId) addIndex(`${model.name}_${field.name}_key`, [field.name], true);
  }
  for (const unique of model.uniques) {
    const fields = unique.filter((name) => scalarFields.some((field) => field.name === name));
    if (fields.length === unique.length && fields.length > 0) {
      addIndex(`${model.name}_${fields.join("_")}_key`, fields, true);
    }
  }
  for (const index of model.indexes) {
    const fields = index.filter((name) => scalarFields.some((field) => field.name === name));
    if (fields.length === index.length && fields.length > 0) {
      addIndex(`${model.name}_${fields.join("_")}_idx`, fields, false);
    }
  }

  ddl.push(statements.join("\n"));
  meta.models[model.name] = {
    primaryKey,
    versionField: scalarFields.some((field) => field.name === "updatedAt" && field.isUpdatedAt)
      ? "updatedAt"
      : null,
    fields: Object.fromEntries(
      scalarFields.map((field) => [
        field.name,
        {
          type: field.type,
          isEnum: field.isEnum,
          isList: field.isList,
          optional: field.optional,
          hasDefault: field.hasDefault,
          isId: field.isId,
          isUpdatedAt: field.isUpdatedAt,
          autoincrement: field.autoincrement,
          sqlType: sqlType(field),
        },
      ]),
    ),
  };
}

fs.mkdirSync(outDir, { recursive: true });
const header = `-- AUTO-GENERATED by scripts/generate-schema.mjs from ${meta.generatedFrom}.\n-- Do not edit by hand: run \`npm run schema:generate\`.\n\n`;
fs.writeFileSync(path.join(outDir, "schema.sql"), `${header}${ddl.join("\n\n")}\n`, "utf8");
fs.writeFileSync(path.join(outDir, "models.json"), `${JSON.stringify(meta, null, 2)}\n`, "utf8");

console.log(
  `Generated ${Object.keys(meta.models).length} tables from ${meta.generatedFrom} into ${path.relative(projectRoot, outDir)}`,
);
