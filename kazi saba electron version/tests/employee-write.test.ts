import assert from "node:assert/strict";
import test from "node:test";
import {
  assertNotDuplicate,
  EmployeeWriteError,
  employeeRowFromInput,
  parseArchiveInput,
  parseEmployeeInput,
  sensitiveFieldsPresent,
} from "../src/desktop/employee-write.js";

const base = {
  fullName: "Amina Hassan",
  phone: "+255 712 345 678",
  departmentId: "dept-hr",
  category: "PERMANENT",
  hiredAt: "2026-01-15",
};

test("employee input is trimmed and optional blanks become null", () => {
  const parsed = parseEmployeeInput({ ...base, email: "  amina@kazisaba.co.tz ", notes: " " });
  assert.equal(parsed.fullName, "Amina Hassan");
  assert.equal(parsed.email, "amina@kazisaba.co.tz");
  assert.equal(parsed.notes, null);
  assert.equal(parsed.category, "PERMANENT");
});

test("invalid employee input reports the fields the form highlights", () => {
  try {
    parseEmployeeInput({ ...base, fullName: "A", phone: "abc", hiredAt: "15/01/2026", departmentId: "" });
    assert.fail("expected validation to fail");
  } catch (error) {
    assert.ok(error instanceof EmployeeWriteError);
    assert.ok(error.fieldErrors.fullName);
    assert.ok(error.fieldErrors.phone);
    assert.ok(error.fieldErrors.hiredAt);
    assert.ok(error.fieldErrors.departmentId);
  }
});

test("sensitive fields are detected and stripped without permission", () => {
  const parsed = parseEmployeeInput({
    ...base,
    nidaNumber: "19900101-12345-01",
    salaryGrade: "G5",
    basicSalaryTzs: 900000,
    bankAccount: "0123456789",
  });
  assert.deepEqual(sensitiveFieldsPresent(parsed).sort(), [
    "bankAccount",
    "basicSalaryTzs",
    "nidaNumber",
    "salaryGrade",
  ]);
  const row = employeeRowFromInput(parsed, { createdById: "user-1", canSeeSensitive: false });
  assert.equal(row.basicSalaryTzs, null);
  assert.equal(row.nidaNumber, null);
  assert.equal(row.salaryGrade, null);
  assert.equal(row.bankAccount, null);
});

test("local duplicate prevention matches name+phone and email", () => {
  const parsed = parseEmployeeInput({ ...base, email: "amina@kazisaba.co.tz" });
  const rows = [
    {
      id: "emp-1",
      fullName: "amina   hassan",
      phone: "0712345678",
      email: "other@kazisaba.co.tz",
      nidaNumber: null,
      dateOfBirth: null,
    },
  ];
  assert.throws(() => assertNotDuplicate(rows, parsed), /already exists/i);
  assert.throws(
    () =>
      assertNotDuplicate(
        [{ ...rows[0], phone: "0700000000", email: "amina@kazisaba.co.tz" }],
        { ...parsed, email: "amina@kazisaba.co.tz" },
      ),
    /already exists/i,
  );
  assert.doesNotThrow(() => assertNotDuplicate(rows, parsed, "emp-1"));
});

test("archive input requires a reason", () => {
  assert.deepEqual(parseArchiveInput({ id: "emp-12345678", reason: "Resigned" }), {
    id: "emp-12345678",
    reason: "Resigned",
  });
  assert.throws(() => parseArchiveInput({ id: "emp-12345678", reason: "" }), /reason/i);
});
