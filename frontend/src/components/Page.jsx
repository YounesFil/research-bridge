// The pieces every page is built from, so every page reads the same way:
// a head (where you are, what this is, the page in one sentence), sections,
// ledgers of rows, and margin indexes. Rules: frontend/design/DESIGN_CONTRACT.md.
import { useEffect, useState } from "react";
import { useIntent } from "../lib/transition";
import Link from "./Link.jsx";

import { formatNumber, shortField } from "../lib/fields";
import { paperMeta } from "../lib/papersQuery";

export function PageHead({ trail = [], title, summary, children }) {
  return (
    <header className="head">
      {trail.length > 0 && (
        <nav className="kicker" aria-label="Breadcrumb">
          {trail.map((step, i) => (
            <span key={i} style={{ display: "inline-flex", gap: 8 }}>
              {i > 0 && <span className="gt" aria-hidden="true">›</span>}
              {step.to ? <Link to={step.to}>{step.label}</Link> : <span title={step.title}>{step.label}</span>}
            </span>
          ))}
        </nav>
      )}
      <h1>{title}</h1>
      {summary && <p className="summary">{summary}</p>}
      {children}
    </header>
  );
}

export function Section({ title, aside, children, className, id }) {
  return (
    <section className={className} id={id} aria-labelledby={id ? `${id}-h` : undefined}>
      <div className="sect-head">
        <h2 id={id ? `${id}-h` : undefined}>{title}</h2>
        {aside && <span className="aside">{aside}</span>}
      </div>
      {children}
    </section>
  );
}

// A highlighter over the words that were searched for.
export function Marked({ text, query }) {
  const words = (query || "").trim().split(/\s+/).filter((w) => w.length > 2).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!words.length) return text;
  return text.split(new RegExp(`(${words.join("|")})`, "gi")).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part));
}

// labels: { title, year, value, action }. A missing label drops its column.
export function Ledger({ labels, variant = "", busy = false, compact = false, id, children }) {
  return (
    <div className={`lg ${variant}`}>
      <div className="cols" aria-hidden="true">
        <span className="c-no">No.</span>
        <span className="c-title">{labels.title}</span>
        {labels.year && <span className="c-year">{labels.year}</span>}
        {labels.value && <span className="c-val">{labels.value}</span>}
        {labels.action && <span className="c-val">{labels.action}</span>}
      </div>
      <ol id={id} className={compact ? "ledger compact" : "ledger"} aria-busy={busy}>
        {children}
      </ol>
    </div>
  );
}

// One row. `year` fills the year column (and, on a phone, the end of the meta
// line, as `yearNote`); `value` and `w` fill the measure column with a stroke.
export function Row({ to, no, title, meta, year, yearNote, value, w, hint, action }) {
  const note = yearNote ?? year;
  const intent = useIntent(to);
  const inner = (
    <>
      <span className="no">{no}</span>
      <span>
        <span className="title">{to && action ? <Link to={to}>{title}</Link> : title}</span>
        {(meta || note) && (
          <span className="meta">
            {meta}
            {note ? <span className="y">{meta ? " · " : ""}{note}</span> : null}
          </span>
        )}
      </span>
      {year !== undefined && <span className="year">{year || ""}</span>}
      {value !== undefined && (
        <span className="cited" title={hint}>
          {value}
          {w !== undefined && <i style={{ "--w": w }} />}
        </span>
      )}
      {action && <span className="act">{action}</span>}
    </>
  );
  // --i staggers the rows as they ink in; a page of thirty restarts the count
  return (
    <li style={{ "--i": ((Number(no) || 1) - 1) % 30 }}>
      {to && !action ? <Link className="entry" to={to} {...intent}>{inner}</Link> : <div className="entry">{inner}</div>}
    </li>
  );
}

// Papers as rows, each with a stroke for how cited it is against the most cited shown.
export function PaperRows({ papers, start = 1, query = "", year = true }) {
  const max = Math.max(1, ...papers.map((p) => p.cited_by_count || 0));
  return papers.map((p, i) => (
    <Row
      key={p.paper_id}
      to={`/paper/${p.paper_id}`}
      no={start + i}
      title={<Marked text={p.title || "Untitled paper"} query={query} />}
      meta={paperMeta(p)}
      year={year ? p.publication_year : undefined}
      value={formatNumber(p.cited_by_count)}
      w={Math.sqrt((p.cited_by_count || 0) / max).toFixed(3)}
      hint={`Cited by ${formatNumber(p.cited_by_count)} papers`}
    />
  ));
}

// Papers in a narrow column: number, title, year.
export function SlimPapers({ papers, meta = (p) => (p.authors || []).slice(0, 3).join(", ") }) {
  return papers.map((p, i) => (
    <Row key={p.paper_id} to={`/paper/${p.paper_id}`} no={i + 1} title={p.title || "Untitled paper"} meta={meta(p)} value={p.publication_year || "–"} />
  ));
}

export function More({ query, shown, total, pageSize = 30 }) {
  const left = total - shown;
  if (!shown || left <= 0) return null;
  return (
    <div className="more">
      <button className="btn" type="button" disabled={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>
        {query.isFetchingNextPage ? "Loading…" : `Show ${Math.min(pageSize, left)} more`}
      </button>
      <span>{formatNumber(shown)} of {formatNumber(total)} shown</span>
    </div>
  );
}

function IndexItem({ item }) {
  const intent = useIntent(item.to, "span");
  return (
    <li>
      <Link to={item.to} title={item.title} {...intent}>
        <span>{item.label}</span>
        <small>{item.count}</small>
      </Link>
    </li>
  );
}

// items: [{ key, to, label, count, title }]
export function IndexList({ items, label }) {
  return (
    <ul className="index" aria-label={label}>
      {items.map((item) => (
        <IndexItem key={item.key} item={item} />
      ))}
    </ul>
  );
}

// The field list from the Papers page: every field with its count; the chosen one is ringed.
export function FieldIndex({ fields, total, value, onChange, onHover, counts = true }) {
  return (
    <div
      className="fields"
      role="group"
      aria-label="Filter by field"
      onPointerOver={onHover && ((e) => onHover(e.target.closest("button")?.dataset.field || ""))}
      onPointerLeave={onHover && (() => onHover(""))}
      onFocus={onHover && ((e) => onHover(e.target.dataset.field || ""))}
      onBlur={onHover && (() => onHover(""))}
    >
      <button type="button" data-field="" aria-pressed={!value} onClick={() => onChange("")}>
        <span>All fields</span><small>{counts && total !== undefined ? formatNumber(total) : ""}</small>
      </button>
      {(fields || []).map((f) => (
        <button key={f.field_name} type="button" data-field={f.field_name} title={f.field_name} aria-pressed={value === f.field_name} onClick={() => onChange(f.field_name)}>
          <span>{shortField(f.field_name)}</span><small>{counts ? formatNumber(f.paper_count) : ""}</small>
        </button>
      ))}
    </div>
  );
}

// A search box for an index page. Updates 250 ms after typing stops; Enter at once.
export function Find({ value, onChange, placeholder, label }) {
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  if (seen !== value) { // changed elsewhere (Back, Clear): keep what is being typed if it already matches
    setSeen(value);
    if (text.trim() !== value) setText(value);
  }
  useEffect(() => {
    if (text.trim() === value) return undefined;
    const timer = setTimeout(() => onChange(text.trim()), 250);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  return (
    <form className="find" role="search" onSubmit={(e) => { e.preventDefault(); onChange(text.trim()); }}>
      <label className="sr-only" htmlFor="find">{label}</label>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
        <circle cx="11" cy="11" r="7" /><path d="m20 20-3.6-3.6" />
      </svg>
      <input id="find" type="search" autoComplete="off" placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} />
    </form>
  );
}
