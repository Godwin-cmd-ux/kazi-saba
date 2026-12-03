import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { WITHHELD_FIELDS } from "./models.js";

const here = path.dirname(fileURLToPath(import.meta.url));

export type SqliteDatabase = Database.Database;

export type OpenDatabaseOptions = {
  /** Skip WAL (used for in-memory databases in tests). */
  memory?: boolean;
};

/**
 * Opens the persistent local snapshot database. The file lives in the
 * application data directory (never in the install directory), so Windows
 * updates cannot delete it.
 */
export function openDatabase(databasePath: string, options: OpenDatabaseOptions = {}): SqliteDatabase {
  if (databasePath !== ":memory:") {
    fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  }
  const db = new Database(databasePath);
  if (!options.memory && databasePath !== ":memory:") {
    db.pragma("journal_mode = WAL");
    db.pragma("synchronous = NORMAL");
  }
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  applySchema(db);
  return db;
}

/**
 * Applies the desktop tables first and then the generated cloud-shaped tables.
 * `CREATE ... IF NOT EXISTS` keeps this safe to run on every start.
 */
export function applySchema(db: SqliteDatabase): void {
  const localSchema = fs.readFileSync(path.join(here, "local-schema.sql"), "utf8");
  const generatedSchema = fs.readFileSync(path.join(here, "generated", "schema.sql"), "utf8");
  db.exec(localSchema);
  db.exec(generatedSchema);
  migrateWithheldColumns(db, generatedSchema);
}

function tableInfo(db: SqliteDatabase, table: string): Array<{ name: string; notnull: number }> {
  return db.prepare(`PRAGMA table_info(${JSON.stringify(table)})`).all() as Array<{
    name: string;
    notnull: number;
  }>;
}

/**
 * `CREATE TABLE IF NOT EXISTS` never changes a table that already exists, so a
 * database created before withheld columns became nullable keeps a NOT NULL
 * rule the server can never satisfy. Such a table is rebuilt from the current
 * generated DDL, copying the rows it already holds.
 */
function migrateWithheldColumns(db: SqliteDatabase, generatedSchema: string): void {
  let rebuilt = false;
  for (const [model, withheld] of Object.entries(WITHHELD_FIELDS)) {
    const columns = tableInfo(db, model);
    const strict = columns.some(
      (column) => withheld.includes(column.name) && column.notnull === 1,
    );
    if (!strict) continue;

    const create = new RegExp(
      `CREATE TABLE IF NOT EXISTS "${model}" \\([\\s\\S]*?\\n\\);`,
    ).exec(generatedSchema)?.[0];
    if (!create) continue;

    const staging = `_ks_rebuild_${model}`;
    db.transaction(() => {
      db.exec(`ALTER TABLE "${model}" RENAME TO "${staging}"`);
      db.exec(create);
      const next = new Set(tableInfo(db, model).map((column) => column.name));
      const shared = tableInfo(db, staging)
        .map((column) => column.name)
        .filter((name) => next.has(name));
      if (shared.length > 0) {
        const list = shared.map((name) => `"${name}"`).join(", ");
        db.exec(`INSERT INTO "${model}" (${list}) SELECT ${list} FROM "${staging}"`);
      }
      db.exec(`DROP TABLE "${staging}"`);
    })();
    rebuilt = true;
  }
  // The rebuilt tables took their indexes with them; recreate them once.
  if (rebuilt) db.exec(generatedSchema);
}

export function openInMemoryDatabase(): SqliteDatabase {
  return openDatabase(":memory:", { memory: true });
}
