import assert from "node:assert/strict";
import test from "node:test";
import { HrWriteError } from "../src/desktop/casual-contract-write.js";
import {
  parseExternalContractArchiveInput,
  parseExternalContractInput,
  parseExternalContractStatusInput,
} from "../src/desktop/external-contract-write.js";

const base = {
  title: "Supply of cassava bags",
  reference: "KS-EXT-0001",
  externalParty: "Mwanza Suppliers Ltd",
  category: "SUPPLIER",
  startDate: "2026-02-01",
};

test("external contract input is trimmed and normalised", () => {
  const parsed = parseExternalContractInput({
    ...base,
    title: "  Supply of cassava bags ",
    contactName: " ",
    contactEmail: " sales@example.co.tz ",
    endDate: "2027-02-01",
    valueTzs: "1500000.456",
  });
  assert.equal(parsed.title, "Supply of cassava bags");
  assert.equal(parsed.contactName, null);
  assert.equal(parsed.contactEmail, "sales@example.co.tz");
  assert.equal(parsed.endDate, "2027-02-01");
  assert.equal(parsed.valueTzs, 1500000.46);
});

test("external contract input reports invalid fields", () => {
  try {
    parseExternalContractInput({
      title: "A",
      reference: "",
      externalParty: "",
      category: "UNKNOWN",
      contactEmail: "not-an-email",
      startDate: "2026-02-01",
      endDate: "2026-01-01",
      valueTzs: 0,
    });
    assert.fail("expected validation to fail");
  } catch (error) {
    assert.ok(error instanceof HrWriteError);
    for (const field of [
      "title",
      "reference",
      "externalParty",
      "category",
      "contactEmail",
      "endDate",
      "valueTzs",
    ]) {
      assert.ok(error.fieldErrors[field], `${field} must be reported`);
    }
  }

  try {
    parseExternalContractInput({ ...base, startDate: "01/02/2026" });
    assert.fail("expected validation to fail");
  } catch (error) {
    assert.ok(error instanceof HrWriteError);
    assert.ok(error.fieldErrors.startDate);
  }
});

test("external contract input accepts an edit id", () => {
  const parsed = parseExternalContractInput({ ...base, id: "contract-1234" });
  assert.equal(parsed.id, "contract-1234");
  assert.throws(
    () => parseExternalContractInput({ ...base, id: "bad id" }),
    /invalid id/i,
  );
});

test("external contract status accepts only operational statuses", () => {
  const parsed = parseExternalContractStatusInput({ id: "contract-1234", status: "COMPLETED" });
  assert.equal(parsed.status, "COMPLETED");
  assert.throws(
    () => parseExternalContractStatusInput({ id: "contract-1234", status: "ARCHIVED" }),
    /valid contract status/i,
  );
});

test("external contract archive requires a reason", () => {
  const parsed = parseExternalContractArchiveInput({ id: "contract-1234", reason: " Expired " });
  assert.equal(parsed.reason, "Expired");
  try {
    parseExternalContractArchiveInput({ id: "contract-1234", reason: "" });
    assert.fail("expected validation to fail");
  } catch (error) {
    assert.ok(error instanceof HrWriteError);
    assert.ok(error.fieldErrors.archiveReason);
  }
});
