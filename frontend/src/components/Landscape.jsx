import { useId, useMemo, useRef, useState } from "react";
import Link from "./Link.jsx";

import { shortField } from "../lib/fields";
import { Y0, Y1, layoutLandscape } from "../lib/landscape";
import { useSize } from "../lib/useSize";

const NEAR_INK = "rgb(34,29,25)";
const count = (n) => Number(n).toLocaleString("en-US");

// Papers per year in each field, painted as ranges of ink. It is also the year
// filter (drag across it; a click clears) and the legend of the field index
// (the range of `litField` is inked in and named).
//
// data:     { fields: [{ name, raw }], layers } from buildSeries
// totals:   papers per year for the whole library, aligned to Y0..Y1
// topPaper: the most-cited paper; the sun rises over its year
// onYears(from, to): strings, "" for none
// onRead(text | null): what the pointer is over, for the caption
export default function Landscape({ data, totals, topPaper, from, to, litField, onYears, onRead }) {
  const id = useId().replace(/:/g, "");
  const svgRef = useRef(null);
  const { w: W, h: H } = useSize(svgRef);
  const [hoverYear, setHoverYear] = useState(null);
  const [drag, setDrag] = useState(null); // { start, x0, year, moved }
  const land = useMemo(
    () => (W > 0 && H > 0 && data?.layers.length ? layoutLandscape(data.layers, W, H) : null),
    [data, W, H],
  );

  const describe = (year) => {
    const total = totals?.[year - Y0] ?? 0;
    const field = data?.fields.find((f) => f.name === litField);
    const inField = field ? ` · ${count(field.raw[year - Y0])} in ${shortField(field.name)}` : "";
    return `${year} · ${count(total)} ${total === 1 ? "paper" : "papers"}${inField}`;
  };

  const yearAt = (e) => land.yearAt(e.clientX - svgRef.current.getBoundingClientRect().left);

  const onPointerDown = (e) => {
    if (!land || e.target.closest("a")) return;
    svgRef.current.setPointerCapture?.(e.pointerId);
    setDrag({ start: yearAt(e), x0: e.clientX, year: yearAt(e), moved: false });
  };
  const onPointerMove = (e) => {
    if (!land) return;
    const year = yearAt(e);
    if (drag) {
      const moved = drag.moved || Math.abs(e.clientX - drag.x0) > 4;
      setDrag({ ...drag, year, moved });
      if (moved) onRead?.(`${Math.min(drag.start, year)}–${Math.max(drag.start, year)}`);
    } else {
      setHoverYear(year);
      onRead?.(describe(year));
    }
  };
  const onPointerUp = () => {
    if (!drag) return;
    if (drag.moved) onYears(String(Math.min(drag.start, drag.year)), String(Math.max(drag.start, drag.year)));
    else if (from || to) onYears("", "");
    setDrag(null);
    onRead?.(null);
  };
  const onPointerLeave = () => {
    if (drag) return;
    setHoverYear(null);
    onRead?.(null);
  };

  // What is selected right now: the span being dragged, else the filter.
  const lo = drag?.moved ? Math.min(drag.start, drag.year) : from ? Math.max(Y0, Number(from)) : to ? Y0 : null;
  const hi = drag?.moved ? Math.max(drag.start, drag.year) : to ? Math.min(Y1, Number(to)) : from ? Y1 : null;

  const isLit = (range) => Boolean(litField) && (range.name === litField || range.members.includes(litField));
  const anyLit = Boolean(land?.ranges.some(isLit));

  const topYear = topPaper?.publication_year;
  const sun = land && topYear >= Y0 && topYear <= Y1 ? land.backLine[topYear - Y0] : null;
  const sunR = Math.max(9, Math.round(H * 0.058));
  const sunY = sun ? Math.max(sunR + 16, sun[1] - 3) : 0;

  const decades = [];
  for (let y = Math.ceil(Y0 / 10) * 10; y <= Y1; y += 10) decades.push(y);

  return (
    <svg
      ref={svgRef}
      className={anyLit ? "has-lit" : undefined}
      role="img"
      aria-label="Papers published per year in each field, drawn as layered mountain ranges. Drag across it to filter the list by year; the year fields below it do the same."
      viewBox={W && H ? `0 0 ${W} ${H}` : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => setDrag(null)}
      onPointerLeave={onPointerLeave}
    >
      {land && (
        <>
          <defs>
            {/* mist: the ranges come out of bare paper on the left, where the early years are nearly empty */}
            <linearGradient id={`${id}fade`}>
              <stop offset="0" stopColor="#000" />
              <stop offset=".2" stopColor="#fff" />
              <stop offset=".99" stopColor="#fff" />
              <stop offset="1" stopColor="#777" />
            </linearGradient>
            <mask id={`${id}mist`} maskUnits="userSpaceOnUse" x="0" y="-30" width={W} height={H + 30}>
              <rect x="0" y="-30" width={W} height={H + 30} fill={`url(#${id}fade)`} />
            </mask>
            {land.ranges.map((r, k) => (
              <clipPath key={`c${k}`} id={`${id}c${k}`}><path d={r.area} /></clipPath>
            ))}
            {land.ranges.map((r, k) => (
              <filter key={`b${k}`} id={`${id}b${k}`} filterUnits="userSpaceOnUse" x="-20" y="-80" width={W + 40} height={H + 160}>
                <feGaussianBlur stdDeviation={`0 ${r.blur}`} />
              </filter>
            ))}
          </defs>

          {sun && (
            <>
              <circle className="sun" cx={sun[0]} cy={sunY} r={sunR} filter="url(#rough)" />
              <Link to={`/paper/${topPaper.paper_id}`}>
                <title>{topPaper.title}</title>
                <text className="sun-label" x={Math.min(W - 96, Math.max(96, sun[0]))} y={sunY - sunR - 8} textAnchor="middle">
                  {topYear}, the most cited paper
                </text>
              </Link>
            </>
          )}

          <g mask={`url(#${id}mist)`}>
            <g filter="url(#brush)">
              {land.ranges.map((r, k) => (
                <g key={k} className={isLit(r) ? "range lit" : "range"} style={{ "--k": k }}>
                  <g clipPath={`url(#${id}c${k})`}>
                    <path className="band" d={r.line} stroke={`rgb(${r.rgb})`} strokeOpacity={r.alpha} strokeWidth={r.reach * 2} filter={`url(#${id}b${k})`} />
                    <path className="band deep" d={r.line} stroke={NEAR_INK} strokeOpacity=".8" strokeWidth={Math.max(r.reach * 2, 40)} filter={`url(#${id}b${k})`} />
                  </g>
                  <path className="edge" d={r.line} stroke={`rgb(${r.rgb})`} strokeOpacity={Math.min(1, r.alpha + 0.3)} />
                </g>
              ))}
            </g>
          </g>

          {land.ranges.map((r, k) => (
            <text
              key={k}
              className={isLit(r) ? "range-label lit" : "range-label"}
              x={Math.min(W - 80, Math.max(80, r.summit[0]))}
              y={Math.max(14, r.summit[1] - 10)}
              textAnchor="middle"
            >
              {r.name ? shortField(r.name) : shortField(litField || r.label)}
            </text>
          ))}

          <g className="axis">
            <line x1="0" x2={W} y1={land.ground} y2={land.ground} />
            {decades.map((y) => (
              <g key={y}>
                <line x1={land.x(y)} x2={land.x(y)} y1={land.ground} y2={land.ground + 4.5} />
                <text x={land.x(y)} y={H - 1} textAnchor="middle">{y}</text>
              </g>
            ))}
          </g>

          {lo !== null && (
            <g className="sel">
              <rect x="0" y="0" width={Math.max(0, land.x(lo))} height={land.ground} />
              <rect x={land.x(hi)} y="0" width={Math.max(0, W - land.x(hi))} height={land.ground} />
              <line x1={land.x(lo)} x2={land.x(lo)} y1="14" y2={land.ground} />
              <line x1={land.x(hi)} x2={land.x(hi)} y1="14" y2={land.ground} />
              <text x={land.x(lo)} y="11" textAnchor={land.x(hi) - land.x(lo) < 70 ? "end" : "middle"}>{lo}</text>
              <text x={land.x(hi)} y="11" textAnchor={land.x(hi) - land.x(lo) < 70 ? "start" : "middle"}>{hi}</text>
            </g>
          )}

          {hoverYear !== null && !drag?.moved && (
            <line className="hair" x1={land.x(hoverYear)} x2={land.x(hoverYear)} y1="8" y2={land.ground} />
          )}
        </>
      )}
    </svg>
  );
}
