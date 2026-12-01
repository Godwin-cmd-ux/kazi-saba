#!/usr/bin/env node
/**
 * Headless Electron smoke check.
 *
 * Starts a tiny local page (so no external network is required), launches the
 * packaged main process with KAZISABA_SMOKE_TEST=1 (no window is shown),
 * verifies that the secure preload bridge and the desktop-only indicator were
 * injected, prints the result and exits non-zero on failure.
 *
 * Usage: npm run smoke
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import electronPath from "electron";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const page = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>KAZISABA smoke</title></head>
  <body><h1>KAZISABA smoke page</h1><p>Desktop integration check.</p></body>
</html>`;

const server = http.createServer((_request, response) => {
  response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  response.end(page);
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
const dataDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "kazisaba-smoke-"));

const env = {
  ...process.env,
  KAZISABA_SMOKE_TEST: "1",
  KAZISABA_WEBSITE_URL: `http://127.0.0.1:${port}`,
  KAZISABA_API_URL: `http://127.0.0.1:${port}`,
  KAZISABA_DATA_DIR: dataDirectory,
  KAZISABA_SYNC_ENABLED: "false",
  ELECTRON_ENABLE_LOGGING: "0",
};

// Headless/CI environments often lack the OS sandbox Chromium expects; the
// smoke run only verifies wiring, production keeps the sandbox enabled.
const child = spawn(electronPath, ["--no-sandbox", "--disable-gpu", projectRoot], {
  env,
  stdio: ["ignore", "pipe", "pipe"],
  windowsHide: true,
});

let output = "";
child.stdout.on("data", (chunk) => {
  output += String(chunk);
});
child.stderr.on("data", (chunk) => {
  output += String(chunk);
});

const outcome = await new Promise((resolve) => {
  const timer = setTimeout(() => {
    child.kill();
    resolve({ code: null, reason: "timeout" });
  }, 45_000);
  child.on("exit", (code) => {
    clearTimeout(timer);
    resolve({ code, reason: "exit" });
  });
});

server.close();
try {
  fs.rmSync(dataDirectory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
} catch {
  // The temporary directory is harmless if Windows still holds a handle.
}

const line = output
  .split(/\r?\n/)
  .reverse()
  .find((entry) => entry.includes("[KAZISABA smoke] "));
const report = line ? line.slice(line.indexOf("[KAZISABA smoke] ") + "[KAZISABA smoke] ".length) : null;

if (report) {
  console.log(report);

  try {
    const parsed = JSON.parse(report);
    if (!parsed.ok || outcome.reason === "timeout") process.exitCode = 1;
  } catch {
    process.exitCode = 1;
  }
}

if (process.exitCode === 1) {
  console.error("--- Electron output (last 30 lines) ---");
  console.error(output.split(/\r?\n/).slice(-30).join("\n"));
} else if (!report) {
  console.error("No smoke report was produced. Electron output:");
  console.error(output.split(/\r?\n/).slice(-25).join("\n"));
  process.exitCode = 1;
}
