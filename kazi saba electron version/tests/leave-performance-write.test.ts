import assert from "node:assert/strict";
import test from "node:test";
import { HrWriteError } from "../src/desktop/casual-contract-write.js";
import {
  inclusiveDays,
  parseLeaveDecisionInput,
  parseLeaveRequestInput,
  parsePerformanceReportInput,
  parsePerformanceReviewInput,
} from "../src/desktop/leave-performance-write.js";

const leave = {
  mode: "management",
  employeeId: "employee-1234",
  type: "ANNUAL",
  startDate: "2026-12-01",
  endDate: "2026-12-05",
};

test("leave request input is normalised and counts inclusive days", () => {
  const parsed = parseLeaveRequestInput({ ...leave, reason: "  Family visit  " });
  assert.equal(parsed.type, "ANNUAL");
  assert.equal(parsed.reason, "Family visit");
  assert.equal(inclusiveDays(parsed.startDate, parsed.endDate), 5);
  assert.equal(inclusiveDays("2026-12-01", "2026-12-01"), 1);
});

test("leave request input reports invalid fields and rejects department mode", () => {
  try {
    parseLeaveRequestInput({
      ...leave,
      employeeId: "",
      type: "HOLIDAY",
      startDate: "2026-12-05",
      endDate: "2026-12-01",
    });
    assert.fail("expected validation to fail");
  } catch (error) {
    assert.ok(error instanceof HrWriteError);
    for (const field of ["employeeId", "type", "endDate"]) {
      assert.ok(error.fieldErrors[field], `${field} must be reported`);
    }
  }

  assert.throws(
    () => parseLeaveRequestInput({ ...leave, mode: "department" }),
    /require a connection/i,
  );
});

test("leave decision requires a note when rejecting", () => {
  const parsed = parseLeaveDecisionInput({ id: "leave-request-1", decision: "approve", note: " " });
  assert.equal(parsed.note, null);
  try {
    parseLeaveDecisionInput({ id: "leave-request-1", decision: "reject", note: "" });
    assert.fail("expected validation to fail");
  } catch (error) {
    assert.ok(error instanceof HrWriteError);
    assert.ok(error.fieldErrors.decisionNote);
  }
  assert.throws(
    () => parseLeaveDecisionInput({ id: "leave-request-1", decision: "cancel" }),
    /valid decision/i,
  );
});

test("performance report input validates dates, work and intent", () => {
  const parsed = parsePerformanceReportInput({
    employeeId: "employee-1234",
    departmentId: "department-12",
    reportDate: "2026-11-30",
    workCompleted: "  Milled 40 tonnes of ore  ",
    activities: " ",
    intent: "submit",
  });
  assert.equal(parsed.workCompleted, "Milled 40 tonnes of ore");
  assert.equal(parsed.activities, null);
  assert.equal(parsed.intent, "submit");
  assert.equal(parsed.reportId, null);

  try {
    parsePerformanceReportInput({
      employeeId: "employee-1234",
      departmentId: "department-12",
      reportDate: "2999-01-01",
      workCompleted: "ok",
      intent: "save",
    });
    assert.fail("expected validation to fail");
  } catch (error) {
    assert.ok(error instanceof HrWriteError);
    assert.ok(error.fieldErrors.reportDate);
    assert.ok(error.fieldErrors.workCompleted);
    assert.ok(error.fieldErrors.intent);
  }
});

test("performance review requires a comment when returning", () => {
  const parsed = parsePerformanceReviewInput({ id: "report-1234", decision: "review", comment: "" });
  assert.equal(parsed.comment, null);
  try {
    parsePerformanceReviewInput({ id: "report-1234", decision: "return", comment: "no" });
    assert.fail("expected validation to fail");
  } catch (error) {
    assert.ok(error instanceof HrWriteError);
    assert.ok(error.fieldErrors.comment);
  }
  assert.throws(
    () => parsePerformanceReviewInput({ id: "report-1234", decision: "approve" }),
    /valid decision/i,
  );
});
