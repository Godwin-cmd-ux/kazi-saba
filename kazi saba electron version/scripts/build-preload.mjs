#!/usr/bin/env node
/**
 * Bundles the sandboxed-free preload as CommonJS (dist/preload.cjs).
 *
 * Electron preload scripts run in a special context: with contextIsolation
 * enabled the bridge must use `contextBridge`, and the file may only require
 * Electron APIs. Bundling keeps the preload a single .cjs file regardless of
 * the project's ESM main process.
 */
import esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// TypeScript source imports use the ESM `.js` specifier; resolve it to `.ts`.
const typescriptSpecifier = {
  name: "typescript-specifier",
  setup(build) {
    build.onResolve({ filter: /\.js$/ }, (args) => {
      if (!args.path.startsWith(".")) return undefined;
      const candidate = path.join(args.resolveDir, args.path.replace(/\.js$/, ".ts"));
      return fs.existsSync(candidate) ? { path: candidate } : undefined;
    });
  },
};

await esbuild.build({
  entryPoints: [path.join(projectRoot, "src", "desktop", "preload.ts")],
  outfile: path.join(projectRoot, "dist", "preload.cjs"),
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node20",
  external: ["electron"],
  sourcemap: true,
  logLevel: "warning",
  plugins: [typescriptSpecifier],
});

console.log("Built dist/preload.cjs");
