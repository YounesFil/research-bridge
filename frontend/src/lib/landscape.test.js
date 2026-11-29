import assert from "node:assert/strict";
import { test } from "node:test";

import { Y0, Y1, buildSeries, curvePath, layoutLandscape } from "./landscape.js";

const YEARS = Y1 - Y0 + 1;
const field = (name, perYear) => ({
  name,
  trend: Array.from({ length: YEARS }, (_, i) => ({ year: Y0 + i, paper_count: perYear(Y0 + i) })),
});
const numbersIn = (path) => path.match(/-?\d+(\.\d+)?(e[-+]?\d+)?|NaN|Infinity/gi) || [];

test("the landscape covers 1965 to 2025", () => {
  assert.equal(Y0, 1965);
  assert.equal(Y1, 2025);
});

test("fields past the eighth share one foreground layer", () => {
  const fields = Array.from({ length: 10 }, (_, i) => field(`F${i}`, () => 10 - i));
  const { fields: all, layers } = buildSeries(fields, 8);
  assert.equal(all.length, 10);
  assert.equal(all[0].raw.length, YEARS);
  assert.equal(layers.length, 9);
  assert.deepEqual(layers[8].members, ["F8", "F9"]);
  assert.equal(layers[8].name, "");
  assert.equal(layers[8].label, "Smaller fields");
  assert.equal(layers[8].smooth[10], 3); // 2 + 1 papers a year, flat, so smoothing leaves it alone
  assert.deepEqual(layers[0].members, []);
});

test("years outside the window and missing years count as zero", () => {
  const { fields } = buildSeries([{ name: "A", trend: [{ year: 1700, paper_count: 9 }, { year: 2000, paper_count: 4 }] }]);
  assert.equal(fields[0].raw[2000 - Y0], 4);
  assert.equal(fields[0].raw.reduce((a, b) => a + b, 0), 4);
});

test("few fields make no shared layer; no fields make no layers", () => {
  assert.equal(buildSeries([field("A", () => 1), field("B", () => 2)]).layers.length, 2);
  assert.deepEqual(buildSeries([]).layers, []);
});

test("a curve is a move followed by one cubic per segment", () => {
  const d = curvePath([[0, 0], [10, 5], [20, 0]]);
  assert.ok(d.startsWith("M0,0C"));
  assert.equal(d.split("C").length - 1, 2);
});

test("an empty dataset still lays out with finite numbers", () => {
  const { layers } = buildSeries([field("A", () => 0), field("B", () => 0)]);
  const land = layoutLandscape(layers, 600, 200);
  assert.equal(land.ranges.length, 2);
  for (const r of land.ranges) {
    for (const n of [...numbersIn(r.line), ...numbersIn(r.area)]) assert.ok(Number.isFinite(Number(n)), `bad number ${n}`);
    assert.ok(Number.isFinite(r.reach) && Number.isFinite(r.blur) && Number.isFinite(r.base));
  }
});

test("pixels and years convert both ways and clamp at the edges", () => {
  const { layers } = buildSeries([field("A", (y) => y - Y0)]);
  const land = layoutLandscape(layers, 600, 200);
  assert.equal(land.yearAt(land.x(1990)), 1990);
  assert.equal(land.yearAt(land.x(Y0)), Y0);
  assert.equal(land.yearAt(-50), Y0);
  assert.equal(land.yearAt(5000), Y1);
});

test("the biggest field is farthest and palest; nearer ranges sit lower and darker", () => {
  const { layers } = buildSeries([field("Big", () => 100), field("Mid", () => 20), field("Small", () => 5)]);
  const { ranges, backLine } = layoutLandscape(layers, 600, 200);
  assert.equal(ranges[0].name, "Big");
  assert.equal(ranges[0].t, 0);
  assert.equal(ranges[2].t, 1);
  assert.ok(ranges[0].base < ranges[1].base && ranges[1].base < ranges[2].base);
  assert.ok(ranges[0].alpha < ranges[2].alpha);
  assert.ok(ranges[0].reach > ranges[2].reach);
  assert.equal(backLine.length, YEARS);
  // a taller field reaches higher on the page (a smaller y) than a smaller one, relative to its own base
  assert.ok(ranges[0].base - ranges[0].summit[1] > ranges[2].base - ranges[2].summit[1]);
});
