import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatGrams,
  formatPurity,
  gramsWithUnit,
  purityFraction,
  roundGrams,
} from "@/lib/gold/format";

test("formatGrams trims to four decimals with grouping", () => {
  assert.equal(formatGrams(1234.56789), "1,234.5679");
  assert.equal(formatGrams("2"), "2");
});

test("gramsWithUnit appends the gram unit", () => {
  assert.equal(gramsWithUnit(2.5), "2.5 g");
});

test("formatPurity renders stored fractions as percentages", () => {
  assert.equal(formatPurity(0.9167), "91.67%");
  assert.equal(formatPurity("0.9995"), "99.95%");
});

test("purityFraction normalises percentages", () => {
  assert.equal(purityFraction(91.67), 0.9167);
  assert.equal(purityFraction(99.995), 0.99995);
});

test("roundGrams keeps four decimals", () => {
  assert.equal(roundGrams(1.23456), 1.2346);
  assert.equal(roundGrams(0.00004), 0);
});
