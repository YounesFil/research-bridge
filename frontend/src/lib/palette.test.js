import assert from "node:assert/strict";
import { test } from "node:test";

import { HUES, MARKS, classMark } from "./palette.js";

test("there are four hues and three mark shapes, giving twelve distinct classes", () => {
  assert.equal(HUES.length, 4);
  assert.equal(MARKS.length, 3);
  const seen = new Set(Array.from({ length: 12 }, (_, k) => JSON.stringify(classMark(k))));
  assert.equal(seen.size, 12);
});

test("hues are valid hex colours and all different", () => {
  for (const hue of HUES) assert.match(hue, /^#[0-9a-f]{6}$/i);
  assert.equal(new Set(HUES).size, HUES.length);
});

test("classes cycle hues first, then change shape", () => {
  assert.deepEqual(classMark(0), { fill: HUES[0], shape: "circle" });
  assert.deepEqual(classMark(3), { fill: HUES[3], shape: "circle" });
  assert.deepEqual(classMark(4), { fill: HUES[0], shape: "diamond" });
  assert.deepEqual(classMark(8), { fill: HUES[0], shape: "triangle" });
});

test("class numbers wrap around, negatives and missing values included", () => {
  assert.deepEqual(classMark(12), classMark(0));
  assert.deepEqual(classMark(25), classMark(1));
  assert.deepEqual(classMark(-1), classMark(11));
  assert.deepEqual(classMark(null), classMark(0));
  assert.deepEqual(classMark(undefined), classMark(0));
});
