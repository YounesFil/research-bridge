import assert from "node:assert/strict";
import { test } from "node:test";

import { fieldColor, formatNumber, shortField } from "./fields.js";

test("formatNumber groups thousands and shows a dash for missing values", () => {
  assert.equal(formatNumber(0), "0");
  assert.equal(formatNumber(1234567), "1,234,567");
  assert.equal(formatNumber(null), "-");
  assert.equal(formatNumber(undefined), "-");
});

test("shortField shortens the three long names and leaves the rest alone", () => {
  assert.equal(shortField("Biochemistry, Genetics and Molecular Biology"), "Biochemistry & Genetics");
  assert.equal(shortField("Economics, Econometrics and Finance"), "Economics & Finance");
  assert.equal(shortField("Business, Management and Accounting"), "Business & Management");
  assert.equal(shortField("Physics and Astronomy"), "Physics and Astronomy");
  assert.equal(shortField(undefined), undefined);
});

test("fields share one neutral colour token", () => {
  assert.equal(fieldColor("Physics"), fieldColor("Chemistry"));
  assert.match(fieldColor(), /^var\(--/);
});
