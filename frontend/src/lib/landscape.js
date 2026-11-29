// Geometry of the ink landscape on the Papers page: papers per year in each
// field, one mountain range per field. Pure functions, no DOM.
//
// The biggest field stands farthest back in the palest ink; smaller fields come
// forward, lower on the page and darker. All ranges share one scale, so heights
// can be compared, but it is an impression: exact counts live on the Trends page.

export const Y0 = 1965;
export const Y1 = 2025;

const YEARS = Array.from({ length: Y1 - Y0 + 1 }, (_, i) => Y0 + i);
const FAR_INK = [104, 116, 132]; // ink thinned with indigo
const NEAR_INK = [34, 29, 25];
const AXIS = 26; // room under the ranges for the year labels
const SUN_ROOM = 34; // room above the tallest peak for the sun and its caption

const round = (v) => Math.round(v * 10) / 10;

// Takes the single-year jitter off a ridge without moving its peaks.
const smooth = (c) => c.map((v, i) => ((c[i - 1] ?? v) + 2 * v + (c[i + 1] ?? v)) / 4);

// fields: [{ name, trend: [{ year, paper_count }] }], largest first.
// The first `keep` get a range each; the rest are summed into shared foothills,
// so every field is drawn somewhere.
export function buildSeries(fields, keep = 8) {
  const all = fields.map((f) => {
    const byYear = new Map((f.trend || []).map((row) => [row.year, row.paper_count]));
    return { name: f.name, raw: YEARS.map((y) => byYear.get(y) || 0) };
  });
  const layers = all.slice(0, keep).map((f) => ({ name: f.name, members: [], smooth: smooth(f.raw) }));
  const small = all.slice(keep);
  if (small.length) {
    const summed = YEARS.map((_, i) => small.reduce((sum, f) => sum + f.raw[i], 0));
    layers.push({ name: "", label: "Smaller fields", members: small.map((f) => f.name), smooth: smooth(summed) });
  }
  return { fields: all, layers };
}

// A smooth line through the points (Catmull-Rom, written as cubic Béziers).
export function curvePath(points) {
  let d = `M${points[0][0]},${points[0][1]}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] || points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] || p2;
    d +=
      `C${round(p1[0] + (p2[0] - p0[0]) / 6)},${round(p1[1] + (p2[1] - p0[1]) / 6)} ` +
      `${round(p2[0] - (p3[0] - p1[0]) / 6)},${round(p2[1] - (p3[1] - p1[1]) / 6)} ${p2[0]},${p2[1]}`;
  }
  return d;
}

export function layoutLandscape(layers, width, height) {
  const n = layers.length;
  const step = n ? Math.min(12, (height * 0.34) / n) : 0; // how far each nearer range sits below the one behind
  const front = height - AXIS - 12;
  const back = front - Math.max(0, n - 1) * step;
  const amplitude = back - SUN_ROOM;
  const x = (year) => 6 + ((year - Y0) / (Y1 - Y0)) * (width - 12);
  const yearAt = (px) => Math.min(Y1, Math.max(Y0, Math.round(Y0 + ((px - 6) / (width - 12)) * (Y1 - Y0))));
  const peak = Math.max(1, ...layers.flatMap((l) => l.smooth));

  const ranges = layers.map((layer, k) => {
    const t = n > 1 ? k / (n - 1) : 1; // 0 = farthest, 1 = nearest
    const base = back + k * step;
    const points = layer.smooth.map((v, i) => [round(x(Y0 + i)), round(base - Math.pow(v / peak, 0.45) * amplitude)]);
    const line = curvePath(points);
    // Ink is laid along the ridge and bleeds downward: a long way on the far
    // mountain, a short way on the near hills, so paper shows between ranges.
    const reach = step * 1.05 + (1 - t) * (1 - t) * 64;
    return {
      name: layer.name,
      label: layer.label,
      members: layer.members,
      t,
      base,
      points,
      line,
      area: `${line}L${points.at(-1)[0]},${height}L${points[0][0]},${height}Z`,
      summit: points.reduce((best, p) => (p[1] < best[1] ? p : best)),
      reach,
      blur: round(reach / 3),
      alpha: 0.32 + 0.34 * t,
      rgb: FAR_INK.map((c, i) => Math.round(c + (NEAR_INK[i] - c) * t)).join(","),
    };
  });

  return { x, yearAt, ground: height - AXIS + 5.5, ranges, backLine: ranges[0]?.points || [] };
}
