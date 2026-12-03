import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_PAGE_SIZE, listAllPages } from "../src/desktop/list-paging.js";

function table(size: number) {
  const rows = Array.from({ length: size }, (_, index) => ({ id: `row-${index}` }));
  const calls: Array<{ limit: number; offset: number }> = [];
  const fetchPage = async (page: { limit: number; offset: number }) => {
    calls.push(page);
    return rows.slice(page.offset, page.offset + page.limit);
  };
  return { rows, calls, fetchPage };
}

test("a small request is read in one page, never above the bridge cap", async () => {
  const { fetchPage, calls } = table(30);
  const rows = await listAllPages(fetchPage, 500);
  assert.equal(rows.length, 30);
  assert.deepEqual(calls, [{ limit: 500, offset: 0 }]);
  assert.ok(calls.every((call) => call.limit <= MAX_PAGE_SIZE));
});

test("a register larger than the cap is paged until the requested limit", async () => {
  const { fetchPage, calls, rows } = table(23_000);
  const read = await listAllPages(fetchPage, 20_000);
  assert.equal(read.length, 20_000);
  assert.equal(read[0].id, "row-0");
  assert.equal(read.at(-1)?.id, "row-19999");
  assert.deepEqual(calls, [
    { limit: MAX_PAGE_SIZE, offset: 0 },
    { limit: MAX_PAGE_SIZE, offset: 5_000 },
    { limit: MAX_PAGE_SIZE, offset: 10_000 },
    { limit: MAX_PAGE_SIZE, offset: 15_000 },
  ]);
  assert.equal(rows.length, 23_000);
});

test("paging stops at the end of the table and keeps the caller's offset", async () => {
  const { fetchPage, calls } = table(7_200);
  const read = await listAllPages(fetchPage, 50_000, 1_000);
  assert.equal(read.length, 6_200);
  assert.equal(read[0].id, "row-1000");
  assert.equal(read.at(-1)?.id, "row-7199");
  assert.deepEqual(calls, [
    { limit: MAX_PAGE_SIZE, offset: 1_000 },
    { limit: MAX_PAGE_SIZE, offset: 6_000 },
  ]);
});

test("an empty table returns nothing without a second read", async () => {
  const { fetchPage, calls } = table(0);
  assert.deepEqual(await listAllPages(fetchPage, 5_000), []);
  assert.deepEqual(calls, [{ limit: MAX_PAGE_SIZE, offset: 0 }]);
});
