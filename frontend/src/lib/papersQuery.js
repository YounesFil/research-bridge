// The Papers page keeps its filters in the address bar. This module is the one
// place that knows how the URL, the filter object and the API's parameters map
// onto each other, and how the page describes what it is showing.
import { shortField } from "./fields.js";

export const FILTER_KEYS = ["q", "field", "from", "to", "min"];
export const PAGE_SIZE = 30;

const count = (n) => Number(n).toLocaleString("en-US");

// URLs get edited by hand, so anything that is not a plain whole number in range is dropped.
const wholeNumber = (text, low, high) =>
  /^\d+$/.test(text) && Number(text) >= low && Number(text) <= high ? String(Number(text)) : "";

export function parseFilters(searchParams) {
  const get = (key) => (searchParams.get(key) || "").trim();
  return {
    q: get("q"),
    field: get("field"),
    from: wholeNumber(get("from"), 1000, 2100),
    to: wholeNumber(get("to"), 1000, 2100),
    min: wholeNumber(get("min"), 1, Number.MAX_SAFE_INTEGER),
  };
}

export const yearsReversed = (f) => Boolean(f.from && f.to && Number(f.from) > Number(f.to));

export function toApiParams(f, offset) {
  const params = { limit: PAGE_SIZE, offset };
  if (f.q) params.q = f.q;
  if (f.field) params.field = f.field;
  if (f.from) params.year_from = f.from;
  if (f.to) params.year_to = f.to;
  if (f.min) params.min_citations = f.min;
  return params;
}

export function toSearchParams(f) {
  const out = new URLSearchParams();
  for (const key of FILTER_KEYS) if (f[key]) out.set(key, f[key]);
  return out;
}

// "34 papers, 1998–2016, cited 50,000+ times · most cited first"
export function statusSentence(total, f) {
  const what = f.q ? ` for “${f.q}”` : "";
  const where = f.field ? ` in ${shortField(f.field)}` : "";
  const when = f.from || f.to ? `, ${f.from || "earliest"}–${f.to || "latest"}` : "";
  const atLeast = f.min ? `, cited ${count(f.min)}+ times` : "";
  const order = total ? ` · ${f.q ? "best match first" : "most cited first"}` : "";
  return `${count(total)} ${total === 1 ? "paper" : "papers"}${what}${where}${when}${atLeast}${order}`;
}

// The second line of a paper in a list: who wrote it, and its field.
export function paperMeta(paper) {
  const authors = paper.authors || [];
  const who = authors.slice(0, 4).join(", ") + (authors.length > 4 ? `, and ${authors.length - 4} more` : "");
  const field = (paper.fields || [])[0];
  return [who, field && shortField(field)].filter(Boolean).join(" · ");
}
