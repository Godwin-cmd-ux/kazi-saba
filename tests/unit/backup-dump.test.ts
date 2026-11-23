import assert from "node:assert/strict";
import { test } from "node:test";
import { sqlLiteral, topologicalOrder } from "@/lib/system/backup-dump";

test("sqlLiteral renders null and undefined as NULL", () => {
  assert.equal(sqlLiteral(null), "NULL");
  assert.equal(sqlLiteral(undefined), "NULL");
});

test("sqlLiteral renders primitives", () => {
  assert.equal(sqlLiteral(true), "TRUE");
  assert.equal(sqlLiteral(false), "FALSE");
  assert.equal(sqlLiteral(42), "42");
  assert.equal(sqlLiteral(Number.NaN), "NULL");
  assert.equal(sqlLiteral(Number.POSITIVE_INFINITY), "NULL");
  assert.equal(sqlLiteral("Kazi Saba"), "'Kazi Saba'");
});

test("sqlLiteral escapes single quotes", () => {
  assert.equal(sqlLiteral("O'Brien"), "'O''Brien'");
});

test("sqlLiteral renders dates as UTC ISO strings", () => {
  assert.equal(sqlLiteral(new Date("2026-11-23T10:15:30.000Z")), "'2026-11-23T10:15:30.000Z'");
});

test("sqlLiteral renders buffers as bytea hex", () => {
  assert.equal(sqlLiteral(Buffer.from([0xde, 0xad])), "'\\xdead'");
});

test("sqlLiteral renders decimal-like values and JSON objects", () => {
  const decimal = { toFixed: () => "123.45", toString: () => "123.45" };
  assert.equal(sqlLiteral(decimal), "123.45");
  assert.equal(sqlLiteral({ gold: "fine" }), `'{"gold":"fine"}'`);
  assert.equal(sqlLiteral({ note: "d'or" }), `'{"note":"d''or"}'`);
});

test("topologicalOrder places parents before children", () => {
  const order = topologicalOrder(
    ["order_items", "orders", "users", "audit_logs"],
    [
      { table_name: "orders", ref_table: "users" },
      { table_name: "order_items", ref_table: "orders" },
    ],
  );
  assert.deepEqual(order, ["audit_logs", "users", "orders", "order_items"]);
});

test("topologicalOrder ignores self references and unknown tables", () => {
  const order = topologicalOrder(
    ["locations", "users"],
    [
      { table_name: "locations", ref_table: "locations" },
      { table_name: "users", ref_table: "outside_table" },
    ],
  );
  assert.deepEqual(order, ["locations", "users"]);
});

test("topologicalOrder still returns every table when a cycle exists", () => {
  const order = topologicalOrder(
    ["a_table", "b_table"],
    [
      { table_name: "a_table", ref_table: "b_table" },
      { table_name: "b_table", ref_table: "a_table" },
    ],
  );
  assert.equal(order.length, 2);
  assert.deepEqual([...order].sort(), ["a_table", "b_table"]);
});
