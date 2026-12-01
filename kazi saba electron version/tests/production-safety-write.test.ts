import assert from "node:assert/strict";
import test from "node:test";
import { openInMemoryDatabase } from "../src/db/database.js";
import { LocalStore } from "../src/db/store.js";
import {
  parseProductionInput,
  parseSafetyCloseInput,
  parseSafetyInput,
  productionRowFromInput,
  ProductionSafetyWriteError,
  safetyRowFromInput,
} from "../src/desktop/production-safety-write.js";

const production = {
  reportDate: "2026-12-01",
  shift: "DAY",
  machineId: "machine-1234",
  tonsMilled: 850.5,
  goldProduced: 1240.25,
  notes: "",
};

const safety = {
  inspectionDate: "2026-12-01",
  area: "CIL tank walkway",
  machineId: "",
  inspectionType: "ROUTINE",
  riskLevel: "HIGH",
  findings: "Handrail bracket is loose on the second platform.",
  correctiveAction: "Welded a temporary brace.",
};

test("a production report keeps the website's ranges", () => {
  const parsed = parseProductionInput({ ...production, shift: "", notes: "  " });
  assert.equal(parsed.shift, "DAY", "the default shift is DAY");
  assert.equal(parsed.notes, null);
  assert.equal(parsed.headGrade, null);
  assert.equal(parsed.recoveryPct, null);

  try {
    parseProductionInput({
      ...production,
      reportDate: "01/12/2026",
      tonsMilled: 0,
      goldProduced: -5,
      recoveryPct: 120,
      headGrade: -1,
    });
    assert.fail("expected validation to fail");
  } catch (error) {
    assert.ok(error instanceof ProductionSafetyWriteError);
    assert.ok(error.fieldErrors.reportDate);
    assert.ok(error.fieldErrors.tonsMilled);
    assert.ok(error.fieldErrors.goldProduced);
    assert.ok(error.fieldErrors.recoveryPct);
    assert.ok(error.fieldErrors.headGrade);
  }
});

test("production decimals are stored as strings so the cloud sees no rounding", () => {
  const parsed = parseProductionInput(production);
  const row = productionRowFromInput(parsed, { createdById: "user-1" });
  assert.equal(row.tonsMilled, "850.5");
  assert.equal(row.goldProduced, "1240.25");
  assert.equal(row.headGrade, "0", "unset grades store as 0 like the website");
  assert.equal(row.recoveryPct, "0");
  assert.equal(row.tailingsGrade, null);
  assert.equal(row.createdById, "user-1");
});

test("an offline production report is queued for synchronization", () => {
  const db = openInMemoryDatabase();
  try {
    const store = new LocalStore(db);
    const parsed = parseProductionInput(production);
    const created = store.create(
      "ProductionReport",
      productionRowFromInput(parsed, { createdById: "user-1" }),
      { userId: "user-1" },
    );
    assert.equal(store.pendingCount(), 1);
    const queued = store.listOutbox({ limit: 10 });
    assert.equal(queued.length, 1);
    assert.equal(queued[0].resource, "ProductionReport");
    const stored = store.get("ProductionReport", String(created.id));
    assert.ok(stored);
    assert.equal(stored.tonsMilled, "850.5");
    assert.equal(stored.shift, "DAY");
  } finally {
    db.close();
  }
});

test("a safety inspection starts OPEN and keeps the website's validation", () => {
  const parsed = parseSafetyInput({ ...safety, machineId: "", correctiveAction: "   " });
  assert.equal(parsed.machineId, null);
  assert.equal(parsed.correctiveAction, null);

  const row = safetyRowFromInput(parsed, { createdById: "user-1" });
  assert.equal(row.status, "OPEN");
  assert.equal(row.riskLevel, "HIGH");
  assert.equal(row.area, "CIL tank walkway");

  try {
    parseSafetyInput({ ...safety, area: "ab", findings: "", riskLevel: "SEVERE", inspectionType: "AUDIT" });
    assert.fail("expected validation to fail");
  } catch (error) {
    assert.ok(error instanceof ProductionSafetyWriteError);
    assert.ok(error.fieldErrors.area);
    assert.ok(error.fieldErrors.findings);
    assert.ok(error.fieldErrors.riskLevel);
    assert.ok(error.fieldErrors.inspectionType);
  }
});

test("closing an inspection needs a valid id and keeps the note", () => {
  const parsed = parseSafetyCloseInput({ id: "inspection-1234", closeNote: "  Brace replaced  " });
  assert.equal(parsed.id, "inspection-1234");
  assert.equal(parsed.closeNote, "Brace replaced");
  assert.equal(parseSafetyCloseInput({ id: "inspection-1234" }).closeNote, null);
  assert.throws(() => parseSafetyCloseInput({ id: "x" }), ProductionSafetyWriteError);
  assert.throws(() => parseSafetyCloseInput(null), ProductionSafetyWriteError);
});
