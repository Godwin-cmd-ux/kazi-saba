import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ChemicalWriteError,
  assertNotDuplicateChemical,
  chemicalRowFromInput,
  parseChemicalInput,
} from "../src/desktop/chemical-write.js";

test("a chemical needs a code, a name, a unit and a sane reorder level", () => {
  const parsed = parseChemicalInput({
    code: " cyn-01 ",
    name: "Sodium cyanide",
    casNumber: "143-33-9",
    hazardClass: "T+",
    baseUnit: "KG",
    reorderLevel: "25",
    gclaRegistration: "GCLA-77",
    gclaPermitExpiry: "2027-01-31",
    sdsVersion: "1.2",
    notes: "Store locked.",
  });
  assert.equal(parsed.code, "CYN-01");
  assert.equal(parsed.reorderLevel, 25);
  assert.equal(parsed.gclaPermitExpiry, "2027-01-31");

  assert.throws(() => parseChemicalInput({ code: "c", name: "Sodium cyanide" }), ChemicalWriteError);
  assert.throws(() => parseChemicalInput({ code: "CYN-01", name: "AB" }), ChemicalWriteError);
  assert.throws(
    () => parseChemicalInput({ code: "CYN-01", name: "Sodium cyanide", baseUnit: "TONNE" }),
    ChemicalWriteError,
  );
  assert.throws(
    () => parseChemicalInput({ code: "CYN-01", name: "Sodium cyanide", reorderLevel: -1 }),
    ChemicalWriteError,
  );
  assert.throws(
    () =>
      parseChemicalInput({
        code: "CYN-01",
        name: "Sodium cyanide",
        gclaPermitExpiry: "31/01/2027",
      }),
    ChemicalWriteError,
  );
});

test("a duplicate code or name is refused before it reaches the outbox", () => {
  const rows = [
    { id: "a", code: "CYN-01", name: "Sodium Cyanide" },
    { id: "b", code: "HCL-02", name: "Hydrochloric acid" },
  ];
  const duplicateCode = parseChemicalInput({ code: "cyn-01", name: "Something else" });
  assert.throws(() => assertNotDuplicateChemical(rows, duplicateCode), ChemicalWriteError);
  const duplicateName = parseChemicalInput({ code: "NEW-03", name: "  sodium   cyanide " });
  assert.throws(() => assertNotDuplicateChemical(rows, duplicateName), ChemicalWriteError);
  const unique = parseChemicalInput({ code: "NEW-03", name: "Caustic soda" });
  assert.doesNotThrow(() => assertNotDuplicateChemical(rows, unique));
});

test("the queued row carries the columns the register reads", () => {
  const parsed = parseChemicalInput({
    code: "CYN-01",
    name: "Sodium cyanide",
    baseUnit: "KG",
    reorderLevel: 25.5,
    gclaPermitExpiry: "2027-01-31",
  });
  const row = chemicalRowFromInput(parsed, { createdById: "user-1" });
  assert.equal(row.code, "CYN-01");
  assert.equal(row.reorderLevel, "25.5");
  assert.equal(row.gclaPermitExpiry, "2027-01-31T00:00:00.000Z");
  assert.equal(row.isActive, true);
  assert.equal(row.createdById, "user-1");
  assert.equal(row.casNumber, null);
});
