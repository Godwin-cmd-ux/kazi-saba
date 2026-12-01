import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  buildCachedSession,
  evaluateSessionState,
  isSessionUsable,
  parseCachedSession,
  profileDatabasePath,
  type CachedDesktopSession,
} from "../src/auth/policy.js";
import { SessionVault, type SessionVaultCodec } from "../src/auth/session-vault.js";
import type { SessionIdentity } from "../src/sync/client.js";

const NOW = new Date("2026-11-30T12:00:00.000Z");

function identity(overrides: Partial<SessionIdentity["user"]> = {}, expiresAt = "2026-11-30T20:00:00.000Z"): SessionIdentity {
  return {
    user: {
      id: "user_1",
      email: "amina@kazisaba.co.tz",
      fullName: "Amina Hassan",
      roles: ["HR_OFFICER"],
      permissions: ["leave.read", "leave.approve"],
      departmentCode: "HR",
      employeeId: "emp_1",
      ...overrides,
    },
    expiresAt,
  };
}

function cached(overrides: Partial<CachedDesktopSession> = {}): CachedDesktopSession {
  return { ...buildCachedSession(identity(), NOW), ...overrides };
}

// ---------------------------------------------------------------------------
// Offline session policy
// ---------------------------------------------------------------------------

test("a cached session inside its server expiry is usable offline", () => {
  const session = buildCachedSession(identity(), NOW);
  assert.equal(evaluateSessionState(session, { now: NOW, connectivity: "offline" }), "offline-authenticated");
  assert.equal(isSessionUsable(session, { now: NOW, connectivity: "offline" }), true);
});

test("an online validated session is authenticated", () => {
  assert.equal(
    evaluateSessionState(cached(), { now: NOW, connectivity: "online" }),
    "authenticated",
  );
});

test("expiry always wins, online or offline", () => {
  const expired = cached({ expiresAt: "2026-11-30T11:59:59.000Z" });
  assert.equal(evaluateSessionState(expired, { now: NOW, connectivity: "offline" }), "expired");
  assert.equal(evaluateSessionState(expired, { now: NOW, connectivity: "online" }), "expired");
  assert.equal(isSessionUsable(expired, { now: NOW, connectivity: "offline" }), false);
});

test("no cache means signed out; a server rejection means signed out", () => {
  assert.equal(evaluateSessionState(null, { now: NOW, connectivity: "offline" }), "signed-out");
  assert.equal(evaluateSessionState(cached(), { now: NOW, connectivity: "unauthenticated" }), "signed-out");
  assert.equal(
    evaluateSessionState(cached(), { now: NOW, connectivity: "unsupported" }),
    "offline-authenticated",
  );
});

test("cached identity preserves roles, permissions and department but no credentials", () => {
  const session = buildCachedSession(identity(), NOW);
  assert.deepEqual(session.roles, ["HR_OFFICER"]);
  assert.deepEqual(session.permissions, ["leave.read", "leave.approve"]);
  assert.equal(session.departmentCode, "HR");
  const serialized = JSON.stringify(session);
  assert.equal(/password|token|jwt|secret/i.test(serialized), false);
});

test("parsing rejects malformed or tampered cache entries", () => {
  assert.equal(parseCachedSession(null), null);
  assert.equal(parseCachedSession({ version: 1 }), null);
  assert.equal(parseCachedSession({ ...cached(), version: 99 }), null);
  assert.equal(parseCachedSession({ ...cached(), roles: ["HR", 3] }), null);
  assert.equal(parseCachedSession({ ...cached(), expiresAt: "tomorrow" }), null);
  assert.deepEqual(parseCachedSession(cached()), cached());
});

// ---------------------------------------------------------------------------
// Per-user data partition
// ---------------------------------------------------------------------------

test("every user gets an isolated profile database path", () => {
  const root = "C:\\data\\kazisaba";
  const first = profileDatabasePath(root, "user_1");
  const second = profileDatabasePath(root, "user_2");
  assert.notEqual(first, second);
  assert.equal(first, profileDatabasePath(root, "user_1"));
  assert.match(first.replace(/\\/g, "/"), /^C:\/data\/kazisaba\/profiles\/[a-f0-9]{32}\/kazisaba-desktop\.sqlite$/);
});

test("profile paths cannot traverse out of the data directory", () => {
  const target = profileDatabasePath("/data/kazisaba", "../../windows/system32");
  assert.equal(target.includes(".."), false);
  assert.match(target.replace(/\\/g, "/"), /\/profiles\/[a-f0-9]{32}\/kazisaba-desktop\.sqlite$/);
});

// ---------------------------------------------------------------------------
// Encrypted vault
// ---------------------------------------------------------------------------

function fakeCodec(available = true): SessionVaultCodec {
  return {
    available: () => available,
    encrypt: (plaintext) => Buffer.from(Buffer.from(plaintext, "utf8").toString("base64"), "utf8"),
    decrypt: (payload) => Buffer.from(payload.toString("utf8"), "base64").toString("utf8"),
  };
}

function withVault(run: (vault: SessionVault, file: string) => void, codec = fakeCodec()): void {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "kazisaba-vault-"));
  const file = path.join(directory, "auth", "session.bin");
  try {
    run(new SessionVault(file, codec), file);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

test("vault round-trips the cached session without writing plaintext", () => {
  withVault((vault, file) => {
    const session = buildCachedSession(identity(), NOW);
    assert.equal(vault.save(session), true);
    assert.deepEqual(vault.load(), session);
    const raw = fs.readFileSync(file, "utf8");
    assert.match(raw, /^[A-Za-z0-9+/=]+$/);
    assert.equal(raw.includes("amina@kazisaba.co.tz"), false);
  });
});

test("vault refuses to persist when OS encryption is unavailable", () => {
  withVault((vault, file) => {
    assert.equal(vault.save(buildCachedSession(identity(), NOW)), false);
    assert.equal(fs.existsSync(file), false);
    assert.equal(vault.load(), null);
  }, fakeCodec(false));
});

test("vault ignores corrupt files and clears cached identity", () => {
  withVault((vault, file) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, Buffer.from("corrupt"));
    assert.equal(vault.load(), null);

    assert.equal(vault.save(buildCachedSession(identity(), NOW)), true);
    vault.clear();
    assert.equal(fs.existsSync(file), false);
    assert.equal(vault.load(), null);
  });
});
