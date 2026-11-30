import assert from "node:assert/strict";
import { test } from "node:test";

import { shortField } from "./fields.js";
import { distinctPapers, plural } from "./page.js";
import {
  FILTER_KEYS,
  paperMeta,
  parseFilters,
  statusSentence,
  toApiParams,
  toSearchParams,
  yearsReversed,
} from "./papersQuery.js";

const EMPTY = { q: "", field: "", from: "", to: "", min: "" };

test("a hand-edited URL: bad years and counts are dropped, text is trimmed", () => {
  const sp = new URLSearchParams("?q=%20attention%20&from=abc&to=99999&min=-5&field=Neuroscience");
  assert.deepEqual(parseFilters(sp), { q: "attention", field: "Neuroscience", from: "", to: "", min: "" });
});

test("an empty URL gives empty filters with every key present", () => {
  assert.deepEqual(parseFilters(new URLSearchParams("")), EMPTY);
  assert.deepEqual(Object.keys(parseFilters(new URLSearchParams(""))), FILTER_KEYS);
});

test("years and counts must be whole numbers in range", () => {
  const f = parseFilters(new URLSearchParams("from=1998&to=2016.5&min=1e3"));
  assert.equal(f.from, "1998");
  assert.equal(f.to, "");
  assert.equal(f.min, "");
  assert.equal(parseFilters(new URLSearchParams("min=0")).min, "");
  assert.equal(parseFilters(new URLSearchParams("min=50000")).min, "50000");
});

test("reversed years are caught; one missing year is not an error", () => {
  assert.equal(yearsReversed({ ...EMPTY, from: "2024", to: "2016" }), true);
  assert.equal(yearsReversed({ ...EMPTY, from: "2016", to: "2016" }), false);
  assert.equal(yearsReversed({ ...EMPTY, from: "2024" }), false);
  assert.equal(yearsReversed({ ...EMPTY, to: "2016" }), false);
});

test("API parameters use the server's names and omit what is empty", () => {
  assert.deepEqual(toApiParams({ ...EMPTY, field: "Medicine", from: "1998", min: "50000" }, 30), {
    field: "Medicine",
    year_from: "1998",
    min_citations: "50000",
    limit: 30,
    offset: 30,
  });
  assert.deepEqual(toApiParams(EMPTY, 0), { limit: 30, offset: 0 });
});

test("filters survive a round trip through the address bar", () => {
  const f = { q: "residual networks", field: "Computer Science", from: "2010", to: "2020", min: "100" };
  assert.deepEqual(parseFilters(toSearchParams(f)), f);
  assert.equal(toSearchParams(EMPTY).toString(), "");
  assert.equal(toSearchParams({ ...EMPTY, min: "5", q: "x" }).toString(), "q=x&min=5");
});

test("the status line says what is being shown", () => {
  assert.equal(
    statusSentence(34, { ...EMPTY, from: "1998", to: "2016", min: "50000" }),
    "34 papers, 1998–2016, cited 50,000+ times · most cited first",
  );
  assert.equal(statusSentence(7413, EMPTY), "7,413 papers · most cited first");
  assert.equal(statusSentence(1, { ...EMPTY, q: "x" }), "1 paper for “x” · best match first");
  assert.equal(statusSentence(0, { ...EMPTY, q: "x" }), "0 papers for “x”");
  assert.equal(
    statusSentence(3, { ...EMPTY, field: "Business, Management and Accounting", from: "2001" }),
    "3 papers in Business & Management, 2001–latest · most cited first",
  );
});

test("a paper's second line copes with long and missing data", () => {
  assert.equal(
    paperMeta({ authors: ["A", "B", "C", "D", "E", "F"], fields: ["Business, Management and Accounting"] }),
    "A, B, C, D, and 2 more · Business & Management",
  );
  assert.equal(paperMeta({ authors: ["A"], fields: [] }), "A");
  assert.equal(paperMeta({}), "");
});

test("long field names have a short form; others pass through", () => {
  assert.equal(shortField("Biochemistry, Genetics and Molecular Biology"), "Biochemistry & Genetics");
  assert.equal(shortField("Economics, Econometrics and Finance"), "Economics & Finance");
  assert.equal(shortField("Neuroscience"), "Neuroscience");
});

test("suggestions show each title once and never the paper itself", () => {
  const self = { paper_id: "W1", title: "Deep Residual Learning" };
  const list = [
    { paper_id: "W1", title: "Deep Residual Learning" },
    { paper_id: "W9", title: "Deep residual learning." },
    { paper_id: "W2", title: "Inception-v4" },
    { paper_id: "W3", title: "Inception-V4" },
    { paper_id: "W4", title: "" },
    { paper_id: "W5", title: null },
  ];
  assert.deepEqual(distinctPapers(list, self).map((p) => p.paper_id), ["W2", "W4", "W5"]);
  assert.deepEqual(distinctPapers(undefined, self), []);
});

test("counts read as words", () => {
  assert.equal(plural(1, "paper"), "1 paper");
  assert.equal(plural(1362, "topic"), "1,362 topics");
  assert.equal(plural(0, "reference"), "0 references");
});
