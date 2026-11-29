// Per-year series for the small ink charts (a topic, a field, a paper's citations).

// rows: [{ year, [key]: count }] in any order, with gaps.
// Returns one entry per year from the first year with anything to the last
// year not in the future, gaps filled with 0.
export function fillYears(rows, key = "paper_count", maxYear = new Date().getFullYear()) {
  const byYear = new Map();
  for (const row of rows || []) {
    if (row.year && row.year <= maxYear) byYear.set(row.year, (byYear.get(row.year) || 0) + (row[key] || 0));
  }
  const years = [...byYear.keys()].filter((y) => byYear.get(y) > 0);
  if (!years.length) return [];
  const first = Math.min(...years);
  const last = Math.max(...byYear.keys());
  return Array.from({ length: last - first + 1 }, (_, i) => ({ year: first + i, value: byYear.get(first + i) || 0 }));
}

// The busiest year; the earliest one if several tie.
export function peakOf(series) {
  return series.reduce((best, s) => (!best || s.value > best.value ? s : best), null);
}

// Years between axis labels, so a span of any length gets four to eight of them.
export function tickStep(span) {
  if (span > 40) return 10;
  if (span > 16) return 5;
  if (span > 6) return 2;
  return 1;
}
