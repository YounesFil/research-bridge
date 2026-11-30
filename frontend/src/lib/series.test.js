import assert from "node:assert/strict";
import { test } from "node:test";

import { fillYears, peakOf, tickStep } from "./series.js";

test("years are filled from the first non-empty year to the last, gaps as zero", () => {
  const rows = [{ year: 2003, paper_count: 2 }, { year: 2000, paper_count: 1 }, { year: 1999, paper_count: 0 }];
  assert.deepEqual(fillYears(rows, "paper_count", 2030), [
    { year: 2000, value: 1 },
    { year: 2001, value: 0 },
    { year: 2002, value: 0 },
    { year: 2003, value: 2 },
  ]);
});

test("another count key, future years dropped, nothing gives an empty series", () => {
  assert.deepEqual(fillYears([{ year: 2024, cited_by_count: 5 }, { year: 2099, cited_by_count: 9 }], "cited_by_count", 2026), [{ year: 2024, value: 5 }]);
  assert.deepEqual(fillYears([], "paper_count", 2026), []);
  assert.deepEqual(fillYears(undefined), []);
  assert.deepEqual(fillYears([{ year: 2001, paper_count: 0 }], "paper_count", 2026), []);
});

test("the peak is the busiest year, the earliest on a tie", () => {
  assert.deepEqual(peakOf([{ year: 1, value: 3 }, { year: 2, value: 7 }, { year: 3, value: 7 }]), { year: 2, value: 7 });
  assert.equal(peakOf([]), null);
});

test("axis labels thin out as the span grows", () => {
  assert.equal(tickStep(4), 1);
  assert.equal(tickStep(12), 2);
  assert.equal(tickStep(30), 5);
  assert.equal(tickStep(67), 10);
});
