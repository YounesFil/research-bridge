// Small helpers the pages share.
import { formatNumber } from "./fields.js";

// Keeps a page's filters in the address bar: read with get(), change with set().
// A deliberate change is pushed so Back undoes it; typing replaces.
export function useUrlState(searchParams, setSearchParams) {
  const get = (key) => (searchParams.get(key) || "").trim();
  const set = (patch, { push = true } = {}) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, val] of Object.entries(patch)) {
      if (val) next.set(key, val);
      else next.delete(key);
    }
    setSearchParams(next, { replace: !push });
  };
  return [get, set];
}

export const plural = (n, one, many = `${one}s`) => `${formatNumber(n)} ${n === 1 ? one : many}`;

// OpenAlex sometimes holds the same paper twice under two ids. In a list of
// suggestions, show each title once, and never the paper the list is about.
const titleKey = (title) => (title || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export function distinctPapers(papers, self) {
  const seen = new Set(self?.title ? [titleKey(self.title)] : []);
  return (papers || []).filter((p) => {
    if (self && p.paper_id === self.paper_id) return false;
    const key = titleKey(p.title);
    if (!key) return true;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
