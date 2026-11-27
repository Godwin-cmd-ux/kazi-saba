import assert from "node:assert/strict";
import { test } from "node:test";
import {
  currentElutionMonth,
  elutionHours,
  elutionJobDate,
  elutionMonthRange,
  parseElutionDateTime,
} from "@/lib/engineering/format";

test("elution timestamps interpret Tanzania local time and support midnight jobs", () => {
  const start = parseElutionDateTime("2026-11-30T23:30");
  const end = parseElutionDateTime("2026-12-01T01:15");

  assert.ok(start);
  assert.ok(end);
  assert.equal(start.toISOString(), "2026-11-30T20:30:00.000Z");
  assert.equal(end.toISOString(), "2026-11-30T22:15:00.000Z");
  assert.equal(elutionHours(start, end), 1.75);
  assert.equal(elutionJobDate(start).toISOString(), "2026-11-30T00:00:00.000Z");

  const nextMonthStart = parseElutionDateTime("2026-12-01T00:15");
  assert.ok(nextMonthStart);
  assert.equal(elutionJobDate(nextMonthStart).toISOString(), "2026-12-01T00:00:00.000Z");
});

test("elution hours support multi-day jobs", () => {
  const start = parseElutionDateTime("2026-11-27T08:00");
  const end = parseElutionDateTime("2026-11-29T10:30");

  assert.ok(start);
  assert.ok(end);
  assert.equal(elutionHours(start, end), 50.5);
});

test("elution timestamp parsing rejects impossible local dates", () => {
  assert.equal(parseElutionDateTime("2026-02-30T08:00"), null);
  assert.equal(parseElutionDateTime("2026-11-27"), null);
  assert.equal(parseElutionDateTime(null), null);
});

test("monthly ranges use half-open UTC date boundaries", () => {
  const range = elutionMonthRange("2026-12");

  assert.ok(range);
  assert.equal(range.start.toISOString(), "2026-12-01T00:00:00.000Z");
  assert.equal(range.end.toISOString(), "2027-01-01T00:00:00.000Z");
});

test("monthly report validation rejects malformed or impossible months", () => {
  assert.equal(elutionMonthRange("2026-13"), null);
  assert.equal(elutionMonthRange("2026-00"), null);
  assert.equal(elutionMonthRange("2026-1"), null);
  assert.equal(elutionMonthRange("not-a-month"), null);
});

test("the current reporting month follows Tanzania local time", () => {
  assert.equal(currentElutionMonth(new Date("2026-11-30T20:59:59.000Z")), "2026-11");
  assert.equal(currentElutionMonth(new Date("2026-11-30T21:00:00.000Z")), "2026-12");
});
