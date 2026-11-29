import { useRef, useState } from "react";
import Link from "../components/Link.jsx";

import { useCrossField, useFields, useInfluential, useStats, useTrends } from "../api/hooks";
import { PageHead } from "../components/Page.jsx";
import { useIntent } from "../lib/transition";
import { ErrorState, Loading } from "../components/ui.jsx";
import { formatNumber, shortField } from "../lib/fields";
import { Y0, Y1 } from "../lib/landscape";
import { useSize } from "../lib/useSize";

// Papers per year as plain bars: a labelled axis, hairline grid, and the value
// of whichever year is pointed at. Every bar also carries its value as a title.
function YearBars({ rows }) {
  const ref = useRef(null);
  const { w: W, h: H } = useSize(ref);
  const [year, setYear] = useState(null);

  const shown = rows.filter((r) => r.year >= Y0 && r.year <= Y1);
  const byYear = new Map(shown.map((r) => [r.year, r.paper_count]));
  const max = Math.max(1, ...shown.map((r) => r.paper_count));
  const tick = max > 400 ? 200 : max > 200 ? 100 : max > 40 ? 50 : 10;
  const LEFT = 34, BOTTOM = 22, TOP = 8;
  const step = (W - LEFT) / (Y1 - Y0 + 1);
  const y = (v) => TOP + (H - BOTTOM - TOP) * (1 - v / max);
  const ticks = [];
  for (let v = 0; v <= max; v += tick) ticks.push(v);
  const decades = [];
  for (let d = Math.ceil(Y0 / 10) * 10; d <= Y1; d += 10) decades.push(d);

  const onMove = (e) => {
    const px = e.clientX - ref.current.getBoundingClientRect().left - LEFT;
    setYear(Math.min(Y1, Math.max(Y0, Y0 + Math.floor(px / step))));
  };

  return (
    <>
      <svg ref={ref} role="img" aria-label="Papers published per year" viewBox={W ? `0 0 ${W} ${H}` : undefined} onPointerMove={onMove} onPointerLeave={() => setYear(null)}>
        {W > 0 && (
          <>
            {ticks.map((v) => (
              <g key={v}>
                <line className="grid" x1={LEFT} x2={W} y1={y(v)} y2={y(v)} />
                <text x={LEFT - 8} y={y(v) + 4} textAnchor="end">{v}</text>
              </g>
            ))}
            {shown.map((r) => (
              <rect key={r.year} className={r.year === year ? "bar on" : "bar"} x={LEFT + (r.year - Y0) * step + 1} width={Math.max(1, step - 2)} y={y(r.paper_count)} height={H - BOTTOM - y(r.paper_count)}>
                <title>{r.year}: {formatNumber(r.paper_count)} papers</title>
              </rect>
            ))}
            {decades.map((d) => (
              <text key={d} x={LEFT + (d - Y0 + 0.5) * step} y={H - 4} textAnchor="middle">{d}</text>
            ))}
          </>
        )}
      </svg>
      <p role="status">{year ? `${year} · ${formatNumber(byYear.get(year) || 0)} papers` : "Point at a year to read its count."}</p>
    </>
  );
}

function Ranked({ papers, meta, value }) {
  return (
    <ol className="rank">
      {papers.map((p, i) => (
        <RankedRow key={p.paper_id} p={p} i={i} meta={meta} value={value} />
      ))}
    </ol>
  );
}

function RankedRow({ p, i, meta, value }) {
  const intent = useIntent(`/paper/${p.paper_id}`, ".t");
  return (
        <li style={{ "--i": i }}>
          <Link to={`/paper/${p.paper_id}`} {...intent}>
            <span className="n">{i + 1}</span>
            <span className="t">{p.title || "Untitled paper"}<span className="m">{meta(p)}</span></span>
            <span className="v">{value(p)}</span>
          </Link>
        </li>
  );
}

// The exact numbers: everything the landscape on the Papers page only suggests.
export default function Trends() {
  const stats = useStats();
  const fields = useFields(12);
  const years = useTrends();
  const influential = useInfluential(15);
  const cross = useCrossField(15);

  const failed = [stats, fields, years, influential, cross].find((q) => q.isError);
  if (failed) return <div className="container trends"><ErrorState error={failed.error} label="Couldn't load the numbers" /></div>;

  const largest = Math.max(1, ...(fields.data || []).map((f) => f.paper_count));

  return (
    <div className="container trends">
      <PageHead
        title="Trends"
        summary={
          stats.data ? (
            <>
              <b>{formatNumber(stats.data.papers_full)}</b> papers, <b>{formatNumber(stats.data.citations)}</b> citations between them,{" "}
              <b>{formatNumber(stats.data.authors)}</b> authors and <b>{formatNumber(stats.data.topics)}</b> topics. These are the exact numbers behind the landscape on the Papers page.
            </>
          ) : "The exact numbers behind the landscape on the Papers page."
        }
      />

      <div className="two">
        <section>
          <h2>Papers by field</h2>
          {fields.data ? (
            <ol className="bars">
              {fields.data.map((f, i) => (
                <li key={f.field_name} title={f.field_name} style={{ "--n": i }}>
                  <Link className="link" to={`/field/${encodeURIComponent(f.field_name)}`}>{shortField(f.field_name)}</Link>
                  <i style={{ "--w": (f.paper_count / largest).toFixed(3) }} />
                  <b>{formatNumber(f.paper_count)}</b>
                </li>
              ))}
            </ol>
          ) : <Loading />}
        </section>
        <section className="yearly">
          <h2>Papers by year</h2>
          {years.data ? <YearBars rows={years.data} /> : <Loading />}
        </section>
      </div>

      <div className="two">
        <section>
          <h2>Most cited within this library <small>citations from other papers held here</small></h2>
          {influential.data ? (
            <Ranked
              papers={influential.data}
              meta={(p) => `${p.publication_year || "Undated"} · cited by ${formatNumber(p.cited_by_count)} worldwide`}
              value={(p) => formatNumber(p.local_citation_count)}
            />
          ) : <Loading />}
        </section>
        <section>
          <h2>Papers that span the most fields</h2>
          {cross.data ? (
            <Ranked papers={cross.data} meta={(p) => (p.fields || []).map(shortField).join(" · ")} value={(p) => `${p.field_count} fields`} />
          ) : <Loading />}
        </section>
      </div>
    </div>
  );
}
