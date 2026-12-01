#!/usr/bin/env node
/**
 * Copies the SQL schema and generated model metadata next to the compiled
 * JavaScript. They are read at runtime by src/db/database.ts and models.ts.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(projectRoot, "src", "db");
const target = path.join(projectRoot, "dist", "db");

if (!fs.existsSync(path.join(projectRoot, "dist"))) {
  console.error("dist/ is missing: run the TypeScript build first.");
  process.exit(1);
}

fs.mkdirSync(path.join(target, "generated"), { recursive: true });
fs.copyFileSync(path.join(source, "local-schema.sql"), path.join(target, "local-schema.sql"));
for (const file of ["schema.sql", "models.json"]) {
  fs.copyFileSync(path.join(source, "generated", file), path.join(target, "generated", file));
}

const desktopSource = path.join(projectRoot, "src", "desktop");
const desktopTarget = path.join(projectRoot, "dist", "desktop");
fs.mkdirSync(desktopTarget, { recursive: true });
fs.copyFileSync(path.join(desktopSource, "offline.html"), path.join(desktopTarget, "offline.html"));

console.log(
  `Copied local-schema.sql, generated schema assets and desktop/offline.html into ${path.relative(projectRoot, target)}`,
);
