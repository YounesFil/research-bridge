import { useId, useRef, useState } from "react";

import { formatNumber } from "../lib/fields";
import { curvePath } from "../lib/landscape";
import { peakOf, tickStep } from "../lib/series";
import { useSize } from "../lib/useSize";

const round = (v) => Math.round(v * 10) / 10;

// One count per year, drawn as a single range of ink: an honest linear scale,
// the busiest year marked, a readout for the year under the pointer, and the
// exact numbers one click away for anyone who would rather read than hover.
// series: [{ year, value }] from fillYears.
export default function InkRange({ series, unit = "papers", height = 150, caption }) {
  const id = useId().replace(/:/g, "");
  const ref = useRef(null);
  const { w: W } = useSize(ref);
  const [hover, setHover] = useState(null);

  if (series.length < 2) {
    return <p className="muted ink" style={{ paddingTop: 12 }}>Not enough dated {unit} to draw a trend.</p>;
  }

  const H = height;
  const first = series[0].year;
  const last = series.at(-1).year;
  const AXIS = 24;
  const TOP = 28;
  const base = H - AXIS;
  const max = Math.max(1, ...series.map((s) => s.value));
  const x = (year) => 8 + ((year - first) / Math.max(1, last - first)) * (W - 16);
  const y = (v) => base - (v / max) * (base - TOP);
  const peak = peakOf(series);
  const step = tickStep(last - first);
  const ticks = [];
  for (let t = Math.ceil(first / step) * step; t <= last; t += step) ticks.push(t);

  const points = series.map((s) => [round(x(s.year)), round(y(s.value))]);
  const line = W ? curvePath(points) : "";
  const area = W ? `${line}L${points.at(-1)[0]},${base}L${points[0][0]},${base}Z` : "";
  const reach = (base - TOP) * 0.55;
  const at = hover !== null ? series[hover - first] : null;

  const onMove = (e) => {
    const px = e.clientX - ref.current.getBoundingClientRect().left;
    setHover(Math.min(last, Math.max(first, Math.round(first + ((px - 8) / Math.max(1, W - 16)) * (last - first)))));
  };
  const peakAnchor = x(peak.year) < W * 0.2 ? "start" : x(peak.year) > W * 0.8 ? "end" : "middle";

  return (
    <figure className="ink" style={{ "--h": `${H}px` }}>
      <svg
        ref={ref}
        role="img"
        aria-label={`${unit} per year from ${first} to ${last}; the busiest year was ${peak.year}, with ${formatNumber(peak.value)}.`}
        viewBox={W ? `0 0 ${W} ${H}` : undefined}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
      >
        {W > 0 && (
          <>
            <defs>
              <clipPath id={`${id}c`}><path d={area} /></clipPath>
              <filter id={`${id}b`} filterUnits="userSpaceOnUse" x="-20" y="-60" width={W + 40} height={H + 120}>
                <feGaussianBlur stdDeviation={`0 ${round(reach / 3)}`} />
              </filter>
            </defs>
            <g className="wash" filter="url(#brush)">
              <path d={area} fill="var(--ink)" fillOpacity="0.06" />
              <g clipPath={`url(#${id}c)`}>
                <path d={line} fill="none" stroke="var(--ink)" strokeOpacity="0.34" strokeWidth={reach * 2} filter={`url(#${id}b)`} />
              </g>
            </g>
            <path className="ridge" d={line} pathLength="1" />
            <circle className="peak" cx={x(peak.year)} cy={y(peak.value)} r="3.2" />
            <text className="peak-label" x={x(peak.year)} y={Math.max(14, y(peak.value) - 10)} textAnchor={peakAnchor}>
              busiest, {peak.year}: {formatNumber(peak.value)}
            </text>
            <g className="axis">
              <line x1="0" x2={W} y1={base + 0.5} y2={base + 0.5} />
              {ticks.map((t) => (
                <g key={t}>
                  <line x1={x(t)} x2={x(t)} y1={base} y2={base + 4.5} />
                  <text x={x(t)} y={H - 2} textAnchor="middle">{t}</text>
                </g>
              ))}
            </g>
            {at && (
              <>
                <line className="hair" x1={x(at.year)} x2={x(at.year)} y1={TOP - 8} y2={base} />
                <circle className="peak" cx={x(at.year)} cy={y(at.value)} r="3" />
              </>
            )}
          </>
        )}
      </svg>
      <figcaption role="status">
        <span>
          {at
            ? `${at.year} · ${formatNumber(at.value)} ${unit}`
            : caption || `${unit[0].toUpperCase()}${unit.slice(1)} per year, ${first}–${last}. Point at a year to read it.`}
        </span>
      </figcaption>
      <details className="numbers">
        <summary>Show the numbers</summary>
        <dl>
          {series.filter((s) => s.value > 0).map((s) => (
            <div key={s.year}><dt>{s.year}</dt><dd>{formatNumber(s.value)}</dd></div>
          ))}
        </dl>
      </details>
    </figure>
  );
}
