import assert from "node:assert/strict";
import { test } from "node:test";
import { EAT_OFFSET_MS, nextMidnightEat, startOfCurrentEatDay } from "@/lib/system/backup-clock";

test("EAT offset is three hours", () => {
  assert.equal(EAT_OFFSET_MS, 3 * 60 * 60 * 1000);
});

test("nextMidnightEat returns the upcoming EAT midnight", () => {
  assert.equal(nextMidnightEat(new Date("2026-11-23T10:00:00Z")).toISOString(), "2026-11-23T21:00:00.000Z");
  assert.equal(nextMidnightEat(new Date("2026-11-23T20:59:59Z")).toISOString(), "2026-11-23T21:00:00.000Z");
});

test("nextMidnightEat rolls to the following day at exactly midnight EAT", () => {
  assert.equal(nextMidnightEat(new Date("2026-11-23T21:00:00Z")).toISOString(), "2026-11-24T21:00:00.000Z");
});

test("startOfCurrentEatDay aligns with the EAT calendar day", () => {
  assert.equal(
    startOfCurrentEatDay(new Date("2026-11-23T10:00:00Z")).toISOString(),
    "2026-11-22T21:00:00.000Z",
  );
  assert.equal(
    startOfCurrentEatDay(new Date("2026-11-23T20:59:59Z")).toISOString(),
    "2026-11-22T21:00:00.000Z",
  );
  assert.equal(
    startOfCurrentEatDay(new Date("2026-11-23T21:00:00Z")).toISOString(),
    "2026-11-23T21:00:00.000Z",
  );
});
