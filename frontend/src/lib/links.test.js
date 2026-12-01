import assert from "node:assert/strict";
import { test } from "node:test";

import { openAlexUrl, scholarAuthorUrl, scholarPaperUrl, semanticScholarUrl } from "./links.js";

test("titles are URL-encoded into the search queries", () => {
  const title = "Attention & Memory: a 50% review?";
  const q = encodeURIComponent(title);
  assert.equal(scholarPaperUrl(title), `https://scholar.google.com/scholar?q=${q}`);
  assert.equal(semanticScholarUrl(title), `https://www.semanticscholar.org/search?q=${q}&sort=relevance`);
});

test("the query round-trips through URL parsing", () => {
  const title = "Café #1 & more";
  assert.equal(new URL(scholarPaperUrl(title)).searchParams.get("q"), title);
  assert.equal(new URL(scholarAuthorUrl("Ada O'Neil")).searchParams.get("mauthors"), "Ada O'Neil");
});

test("a missing title or name gives an empty query rather than 'undefined'", () => {
  assert.equal(scholarPaperUrl(undefined), "https://scholar.google.com/scholar?q=");
  assert.equal(scholarAuthorUrl(null), "https://scholar.google.com/citations?view_op=search_authors&mauthors=");
  assert.ok(!semanticScholarUrl("").includes("undefined"));
});

test("openAlexUrl appends the id", () => {
  assert.equal(openAlexUrl("W123"), "https://openalex.org/W123");
});
