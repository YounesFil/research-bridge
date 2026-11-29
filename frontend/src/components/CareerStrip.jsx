import { useId, useRef, useState } from "react";
import { useInkNavigate } from "../lib/transition";

import { formatNumber } from "../lib/fields";
import { curvePath } from "../lib/landscape";
import { tickStep } from "../lib/series";
import { useSize } from "../lib/useSize";

const round = (v) => Math.round(v * 10) / 10;

// An author's career painted as one mountain. Its height in each year is how
// much they published; each paper is a moss dot (苔点) on the mountain, larger
// and in denser ink the more it is cited, stacked where several came out in one
// year. It shows when the work happened and which of it drew the attention.
// The same papers are listed in full below, so nothing here depends on the pointer.
export default function CareerStrip({ papers }) {
  const id = useId().replace(/:/g, "");
  const ref = useRef(null);
  const { w: W } = useSize(ref);
  const navigate = useInkNavigate();
  const [hover, setHover] = useState(null);

  const dated = papers.filter((p) => p.publication_year);
  if (dated.length < 2) return null;

  const first = Math.min(...dated.map((p) => p.publication_year)) - 1;
  const last = Math.max(...dated.map((p) => p.publication_year)) + 1;
  const most = Math.max(1, ...dated.map((p) => p.cited_by_count || 0));
  // log scale, so a paper cited 300 times still reads apart from one cited 30 times
  const weight = (p) => Math.log10(1 + (p.cited_by_count || 0)) / Math.log10(1 + most);
  const radius = (p) => 3 + 8 * weight(p);

  // Stack each year's papers upward, most cited at the foot of the mountain.
  const byYear = new Map();
  for (const p of [...dated].sort((a, b) => (b.cited_by_count || 0) - (a.cited_by_count || 0))) {
    if (!byYear.has(p.publication_year)) byYear.set(p.publication_year, []);
    byYear.get(p.publication_year).push(p);
  }
  const stackOf = (list) => list.reduce((h, p) => h + radius(p) * 2 + 2, 0);
  const tallest = Math.max(...[...byYear.values()].map(stackOf));
  const squeeze = Math.min(1, 150 / tallest);
  const AXIS = 24;
  const TOP = 30;
  const H = Math.round(tallest * squeeze) + AXIS + TOP + 8;
  const base = H - AXIS;
  const x = (year) => 10 + ((year - first) / (last - first)) * (W - 20);

  const dots = [];
  const heightAt = new Map();
  for (const [year, list] of byYear) {
    let height = 0;
    for (const p of list) {
      const r = radius(p) * Math.max(0.6, squeeze);
      dots.push({ p, cx: x(year), cy: base - height - r - 2, r, ink: 0.24 + 0.72 * weight(p) ** 2 });   // squared, so the ink darkens sharply toward the most cited
      height += r * 2 + 2;
    }
    heightAt.set(year, height + 8);
  }

  // The mountain: one point a year, high enough to hold that year's dots.
  const ridge = [];
  for (let year = first; year <= last; year += 1) ridge.push([round(x(year)), round(base - (heightAt.get(year) || 0))]);
  const line = W ? curvePath(ridge) : "";
  const area = W ? `${line}L${ridge.at(-1)[0]},${base}L${ridge[0][0]},${base}Z` : "";
  const reach = Math.max(18, (tallest * squeeze) / 2);

  // dots land year by year, from the foot of each stack up
  [...dots].sort((a, b) => a.cx - b.cx || b.cy - a.cy).forEach((d, i) => { d.order = i; });
  const top = dots.reduce((best, d) => (!best || (d.p.cited_by_count || 0) > (best.p.cited_by_count || 0) ? d : best), null);
  const summit = base - (heightAt.get(top.p.publication_year) || 0);
  const step = tickStep(last - first);
  const ticks = [];
  for (let t = Math.ceil(first / step) * step; t <= last; t += step) ticks.push(t);
  const clip = (text, n) => (text.length > n ? `${text.slice(0, n - 1)}…` : text);
  const topAnchor = top.cx < W * 0.25 ? "start" : top.cx > W * 0.75 ? "end" : "middle";

  return (
    <figure className="ink career">
      <svg
        ref={ref}
        height={H}
        role="img"
        aria-label={`${dated.length} papers from ${first + 1} to ${last - 1}, painted as a mountain whose height is papers per year, one ink dot per paper, larger and darker when more cited. They are listed below.`}
        viewBox={W ? `0 0 ${W} ${H}` : undefined}
      >
        {W > 0 && (
          <>
            <defs>
              <clipPath id={`${id}c`}><path d={area} /></clipPath>
              <filter id={`${id}b`} filterUnits="userSpaceOnUse" x="-20" y="-60" width={W + 40} height={H + 120}>
                <feGaussianBlur stdDeviation={`0 ${round(reach / 2.6)}`} />
              </filter>
              {/* moss dots: a ragged edge, as if the brush tip touched wet paper */}
              <filter id={`${id}d`} x="-40%" y="-40%" width="180%" height="180%">
                <feTurbulence type="fractalNoise" baseFrequency=".35" numOctaves="2" seed="7" result="n" />
                <feDisplacementMap in="SourceGraphic" in2="n" scale="2.6" xChannelSelector="R" yChannelSelector="G" result="d" />
                <feGaussianBlur in="d" stdDeviation=".35" />
              </filter>
            </defs>

            {/* the mountain: pale wash bleeding down from the ridge, then the ridge itself */}
            <g className="wash" filter="url(#brush)">
              <path d={area} fill="var(--ink)" fillOpacity="0.05" />
              <g clipPath={`url(#${id}c)`}>
                <path d={line} fill="none" stroke="var(--ink)" strokeOpacity="0.3" strokeWidth={reach * 2} filter={`url(#${id}b)`} />
              </g>
            </g>
            <path className="ridge" d={line} pathLength="1" fill="none" stroke="var(--ink)" strokeOpacity="0.55" strokeWidth="1.2" strokeLinejoin="round" />

            {/* each paper, a moss dot on the mountain */}
            <g filter={`url(#${id}d)`}>
              {dots.map((d) => (
                <circle
                  key={d.p.paper_id}
                  className={hover?.paper_id === d.p.paper_id ? "paper on" : "paper"}
                  cx={d.cx}
                  cy={d.cy}
                  r={d.r}
                  style={{ fillOpacity: hover?.paper_id === d.p.paper_id ? 1 : d.ink, "--i": Math.min(d.order, 40) }}
                  onPointerEnter={() => setHover(d.p)}
                  onPointerLeave={() => setHover(null)}
                  onClick={() => navigate(`/paper/${d.p.paper_id}`)}
                />
              ))}
            </g>

            <text className="peak-label" x={top.cx} y={Math.max(14, summit - 9)} textAnchor={topAnchor}>
              most cited: {clip(top.p.title || "Untitled", 44)}
            </text>

            <g className="axis">
              <path d={`M0,${base + 0.5}L${W},${base + 0.5}`} stroke="var(--ink)" strokeOpacity="0.5" strokeWidth="1.6" filter="url(#brush)" />
              {ticks.map((t) => (
                <g key={t}>
                  <line x1={x(t)} x2={x(t)} y1={base} y2={base + 4.5} />
                  <text x={x(t)} y={H - 2} textAnchor="middle">{t}</text>
                </g>
              ))}
            </g>
          </>
        )}
      </svg>
      <figcaption role="status">
        <span>
          {hover
            ? `${hover.title || "Untitled"} · ${hover.publication_year} · cited by ${formatNumber(hover.cited_by_count)}`
            : "The mountain rises with the papers of each year; each ink dot is one paper, larger and darker the more it is cited. Point at one to read it, click to open it."}
        </span>
      </figcaption>
    </figure>
  );
}
