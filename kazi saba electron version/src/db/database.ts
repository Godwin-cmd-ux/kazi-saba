import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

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
}

export function openInMemoryDatabase(): SqliteDatabase {
  return openDatabase(":memory:", { memory: true });
}
