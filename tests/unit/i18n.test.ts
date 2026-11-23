import assert from "node:assert/strict";
import { test } from "node:test";
import { en } from "@/i18n/en";
import { sw } from "@/i18n/sw";

type Shape = Map<string, string>;

function shapeOf(value: unknown, prefix = "", shape: Shape = new Map()): Shape {
  if (value !== null && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      shapeOf(child, prefix ? `${prefix}.${key}` : key, shape);
    }
    return shape;
  }
  shape.set(prefix, Array.isArray(value) ? "array" : typeof value);
  return shape;
}

test("Swahili dictionary mirrors the English key structure", () => {
  const english = shapeOf(en);
  const swahili = shapeOf(sw);

  const missingInSw = [...english.keys()].filter((key) => !swahili.has(key));
  const extraInSw = [...swahili.keys()].filter((key) => !english.has(key));
  assert.deepEqual(missingInSw, [], "keys missing from Swahili dictionary");
  assert.deepEqual(extraInSw, [], "keys only present in Swahili dictionary");

  const typeMismatch = [...english.entries()].filter(
    ([key, type]) => swahili.get(key) !== type,
  );
  assert.deepEqual(typeMismatch, [], "value types must match across locales");
});

test("no translation entries are empty", () => {
  for (const [locale, dictionary] of [
    ["en", en],
    ["sw", sw],
  ] as const) {
    for (const [key, type] of shapeOf(dictionary)) {
      if (type !== "string") continue;
      const value = key
        .split(".")
        .reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], dictionary);
      assert.equal(typeof value, "string", `${locale}:${key} should be a string`);
      assert.ok((value as string).trim().length > 0, `${locale}:${key} is empty`);
    }
  }
});
