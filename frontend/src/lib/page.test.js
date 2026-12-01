import assert from "node:assert/strict";
import { test } from "node:test";

import { distinctPapers, plural, useUrlState } from "./page.js";

test("plural picks the form by count and groups large numbers", () => {
  assert.equal(plural(1, "paper"), "1 paper");
  assert.equal(plural(0, "paper"), "0 papers");
  assert.equal(plural(2, "paper"), "2 papers");
  assert.equal(plural(1500, "citation"), "1,500 citations");
  assert.equal(plural(2, "category", "categories"), "2 categories");
  assert.equal(plural(1, "category", "categories"), "1 category");
});

// --- distinctPapers --------------------------------------------------------

const paper = (paper_id, title) => ({ paper_id, title });

test("duplicate titles collapse to the first, ignoring case and punctuation", () => {
  const out = distinctPapers([paper("a", "Deep Learning"), paper("b", "deep  learning!"), paper("c", "Other")]);
  assert.deepEqual(out.map((p) => p.paper_id), ["a", "c"]);
});

test("the paper the list is about is never included, by id or by title", () => {
  const self = paper("self", "My Paper");
  const out = distinctPapers([paper("self", "My Paper"), paper("twin", "My Paper"), paper("x", "Else")], self);
  assert.deepEqual(out.map((p) => p.paper_id), ["x"]);
});

test("untitled papers are all kept", () => {
  const out = distinctPapers([paper("a", null), paper("b", ""), paper("c", "   ")]);
  assert.equal(out.length, 3);
});

test("a missing list gives an empty array and a missing self is fine", () => {
  assert.deepEqual(distinctPapers(undefined), []);
  assert.deepEqual(distinctPapers(null, paper("a", "t")), []);
  assert.equal(distinctPapers([paper("a", "t")], undefined).length, 1);
});

// --- useUrlState (pure: it takes the params and a setter) ------------------

function harness(initial = "") {
  const calls = [];
  const params = new URLSearchParams(initial);
  const [get, set] = useUrlState(params, (next, opts) => calls.push({ next: next.toString(), opts }));
  return { get, set, calls };
}

test("get trims values and gives an empty string when absent", () => {
  const { get } = harness("q=%20graphs%20&year=");
  assert.equal(get("q"), "graphs");
  assert.equal(get("year"), "");
  assert.equal(get("missing"), "");
});

test("set merges a patch, removing keys whose value is empty", () => {
  const { set, calls } = harness("q=a&year=2000");
  set({ q: "b", year: "" });
  assert.equal(calls[0].next, "q=b");
});

test("set pushes by default so Back undoes it, and replaces when typing", () => {
  const { set, calls } = harness();
  set({ q: "a" });
  set({ q: "ab" }, { push: false });
  assert.equal(calls[0].opts.replace, false);
  assert.equal(calls[1].opts.replace, true);
});

test("set does not mutate the original params", () => {
  const params = new URLSearchParams("q=a");
  const [, set] = useUrlState(params, () => {});
  set({ q: "b" });
  assert.equal(params.get("q"), "a");
});
