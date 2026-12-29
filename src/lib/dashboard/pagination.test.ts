import assert from "node:assert/strict";
import { test } from "node:test";

import { pageHref, pageInfo } from "./pagination.ts";

test("36 rows are two pages, and the second starts at row 26", () => {
  assert.deepEqual(pageInfo("2", 36), { page: 2, totalPages: 2, total: 36, skip: 25 });
});

test("an exact multiple has no empty last page", () => {
  assert.equal(pageInfo("1", 50).totalPages, 2);
});

test("no rows is one page", () => {
  assert.deepEqual(pageInfo(undefined, 0), { page: 1, totalPages: 1, total: 0, skip: 0 });
});

test("a page past the end shows the last one", () => {
  assert.equal(pageInfo("99", 36).page, 2);
});

test("anything that isn't a page shows the first", () => {
  for (const bad of ["0", "-1", "1.5", "abc", "", undefined, ["2", "3"]]) {
    assert.equal(pageInfo(bad, 36).page, 1);
  }
});

test("addresses keep the other parameters, and page 1 has no page", () => {
  assert.equal(pageHref("/orders", 1), "/orders");
  assert.equal(pageHref("/orders", 2, { view: "unpaid" }), "/orders?view=unpaid&page=2");
});
