import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { useFields, useLandscapeData, usePaperPages, useSearch, useStats, useTrends } from "../api/hooks";
import Landscape from "../components/Landscape.jsx";
import { formatNumber, shortField } from "../lib/fields";
import { Y0, Y1 } from "../lib/landscape";
import {
  FILTER_KEYS,
  PAGE_SIZE,
  paperMeta,
  parseFilters,
  statusSentence,
  toSearchParams,
  yearsReversed,
} from "../lib/papersQuery";

const EXAMPLES = ["attention", "residual networks", "hippocampus"];

function greeting() {
  const hour = new Date().getHours();
  if (hour < 5 || hour >= 18) return "tonight?";
  return hour < 12 ? "this morning?" : "this afternoon?";
}

// A highlighter over the words that were searched for.
function Marked({ text, query }) {
  const words = query.trim().split(/\s+/).filter((w) => w.length > 2).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!words.length) return text;
  return text.split(new RegExp(`(${words.join("|")})`, "gi")).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part));
}

// A number field that commits when you leave it or press Enter, so half-typed
// values never reach the address bar.
function NumberField({ value, onCommit, ...rest }) {
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  if (seen !== value) { // the filter changed elsewhere (Back, Clear filters, a drag on the landscape)
    setSeen(value);
    setText(value);
  }
  const commit = (e) => {
    if (text !== value && e.target.checkValidity()) onCommit(text);
  };
  return (
    <input
      type="number"
      inputMode="numeric"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && commit(e)}
      {...rest}
    />
  );
}

export default function Papers() {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => parseFilters(searchParams), [searchParams]);
  // A deliberate step (a filter chosen, an example taken) is pushed, so Back undoes it.
  // Typing replaces the current entry instead of filling the history with keystrokes.
  const change = (patch, { push = true } = {}) =>
    setSearchParams(toSearchParams({ ...filters, ...patch }), { replace: !push });
  const filtered = FILTER_KEYS.some((key) => filters[key]);
  const reversed = yearsReversed(filters);

  // --- search text: live, 250 ms after typing stops
  const searchRef = useRef(null);
  const [text, setText] = useState(filters.q);
  const [seenQ, setSeenQ] = useState(filters.q);
  if (seenQ !== filters.q) { // the search changed elsewhere; keep what is being typed if it already matches
    setSeenQ(filters.q);
    if (text.trim() !== filters.q) setText(filters.q);
  }
  useEffect(() => {
    if (text.trim() === filters.q) return undefined;
    const timer = setTimeout(() => change({ q: text.trim() }, { push: false }), 250);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  // "/" jumps to the search box, the convention on search-first sites
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // --- data
  const stats = useStats();
  const fields = useFields(12);
  const yearly = useTrends();
  const landscape = useLandscapeData(fields.data);
  const mostCited = useSearch({ limit: 1 });
  const pages = usePaperPages(filters);

  const totals = useMemo(() => {
    const byYear = new Map((yearly.data || []).map((row) => [row.year, row.paper_count]));
    return Array.from({ length: Y1 - Y0 + 1 }, (_, i) => byYear.get(Y0 + i) || 0);
  }, [yearly.data]);

  const papers = useMemo(() => (pages.data?.pages || []).flatMap((page) => page.items), [pages.data]);
  const total = pages.data?.pages[0]?.total ?? 0;
  const mostCitedHere = Math.max(1, ...papers.map((p) => p.cited_by_count || 0));
  const remaining = total - papers.length;
  const busy = pages.isPending || (pages.isFetching && !pages.isFetchingNextPage);

  // --- small pieces of view state
  const [hoverField, setHoverField] = useState("");
  const [read, setRead] = useState(null);
  const [compact, setCompact] = useState(() => localStorage.getItem("rb-density") === "compact");
  const setDensity = (value) => {
    setCompact(value === "compact");
    localStorage.setItem("rb-density", value);
  };

  let caption = "Papers per year, one range per field. Drag to choose years.";
  if (reversed) caption = `${filters.from} is after ${filters.to}. Swap the two years.`;
  else if (read) caption = read;
  else if (filters.from || filters.to) caption = `Showing ${filters.from || "earliest"}–${filters.to || "latest"}. Click the painting to clear.`;

  return (
    <div className="container">
      <section className="hero">
        {!landscape.isError && !fields.isError && (
          <figure className="scroll">
            <Landscape
              data={landscape.data}
              totals={totals}
              topPaper={mostCited.data?.items[0]}
              from={reversed ? "" : filters.from}
              to={reversed ? "" : filters.to}
              litField={hoverField || filters.field}
              onYears={(from, to) => change({ from, to })}
              onRead={setRead}
            />
          </figure>
        )}
        <div className="opening">
          <h1>What are you reading <em>{greeting()}</em></h1>
          <form className="search" role="search" onSubmit={(e) => { e.preventDefault(); change({ q: text.trim() }, { push: false }); }}>
            <label className="sr-only" htmlFor="q">Search papers by title or abstract</label>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" /><path d="m20 20-3.6-3.6" />
            </svg>
            <input id="q" ref={searchRef} type="search" autoComplete="off" placeholder="Search titles and abstracts" value={text} onChange={(e) => setText(e.target.value)} />
            <kbd title="Press / to search">/</kbd>
          </form>
          <p className="try">
            <span className="hand">Try</span>
            {EXAMPLES.map((q) => (
              <button key={q} className="linkish" type="button" onClick={() => change({ q })}>{q}</button>
            ))}
          </p>
        </div>
        <div className="cap">
          <span className={reversed ? "read bad" : "read"} role="status">{caption}</span>
          <span className={reversed ? "years bad" : "years"}>
            <label htmlFor="from">Years</label>
            <NumberField id="from" min="1000" max="2100" placeholder="from" aria-label="From year" value={filters.from} onCommit={(from) => change({ from })} />
            <span aria-hidden="true">–</span>
            <NumberField id="to" min="1000" max="2100" placeholder="to" aria-label="To year" value={filters.to} onCommit={(to) => change({ to })} />
          </span>
        </div>
      </section>

      <div className="body">
        <div className="list">
          <div className="tally">
            <span id="tally" role="status">
              {pages.isPending && !reversed ? "Loading papers…" : pages.isError && !papers.length ? "Not loaded" : statusSentence(total, filters)}
            </span>
            {filtered && <button className="linkish" type="button" onClick={() => setSearchParams(new URLSearchParams())}>Clear filters</button>}
            <span className="spacer" />
            <label className="atleast">
              Cited at least
              <NumberField min="1" placeholder="any" aria-label="Cited at least" value={filters.min} onCommit={(min) => change({ min })} />
            </label>
            <span className="seg" role="group" aria-label="List density">
              <button type="button" aria-pressed={!compact} onClick={() => setDensity("full")}>Detailed</button>
              <button type="button" aria-pressed={compact} onClick={() => setDensity("compact")}>Titles only</button>
            </span>
          </div>

          <div className="cols" aria-hidden="true"><span>No.</span><span>Paper</span><span>Year</span><span>Cited by</span></div>
          <ol id="ledger" className={compact ? "ledger compact" : "ledger"} aria-busy={busy}>
            {pages.isError && !papers.length ? (
              <li className="message error">
                <b>Couldn&apos;t load papers.</b>The server did not answer. Your search is kept.<br />
                <button className="btn" type="button" onClick={() => pages.refetch()}>Try again</button>
              </li>
            ) : !pages.isPending && !papers.length ? (
              <li className="message">
                <b>No papers match.</b>Try fewer words, another field, or a wider range of years.<br />
                <button className="btn" type="button" onClick={() => setSearchParams(new URLSearchParams())}>Clear filters</button>
              </li>
            ) : (
              papers.map((p, i) => (
                <li key={p.paper_id}>
                  <Link className="entry" to={`/paper/${p.paper_id}`}>
                    <span className="no">{i + 1}</span>
                    <span>
                      <span className="title"><Marked text={p.title || "Untitled paper"} query={filters.q} /></span>
                      <span className="meta">
                        {paperMeta(p)}
                        {p.publication_year && <span className="y"> · {p.publication_year}</span>}
                      </span>
                    </span>
                    <span className="year">{p.publication_year}</span>
                    <span className="cited" title={`Cited by ${formatNumber(p.cited_by_count)} papers`}>
                      {formatNumber(p.cited_by_count)}
                      <i style={{ "--w": Math.sqrt((p.cited_by_count || 0) / mostCitedHere).toFixed(3) }} />
                    </span>
                  </Link>
                </li>
              ))
            )}
          </ol>

          {remaining > 0 && papers.length > 0 && (
            <div className="more">
              <button className="btn" type="button" disabled={pages.isFetchingNextPage} onClick={() => pages.fetchNextPage()}>
                {pages.isFetchingNextPage ? "Loading…" : `Show ${Math.min(PAGE_SIZE, remaining)} more`}
              </button>
              <span>{formatNumber(papers.length)} of {formatNumber(total)} shown</span>
            </div>
          )}
        </div>

        <aside className="margin" aria-label="Browse">
          <section className="by-field">
            <h2>Fields</h2>
            <div
              className="fields"
              role="group"
              aria-label="Filter by field"
              onPointerOver={(e) => setHoverField(e.target.closest("button")?.dataset.field || "")}
              onPointerLeave={() => setHoverField("")}
              onFocus={(e) => setHoverField(e.target.dataset.field || "")}
              onBlur={() => setHoverField("")}
            >
              <button type="button" data-field="" aria-pressed={!filters.field} onClick={() => change({ field: "" })}>
                <span>All fields</span><small>{stats.data ? formatNumber(stats.data.papers_full) : ""}</small>
              </button>
              {(fields.data || []).map((f) => (
                <button key={f.field_name} type="button" data-field={f.field_name} title={f.field_name} aria-pressed={filters.field === f.field_name} onClick={() => change({ field: f.field_name })}>
                  <span>{shortField(f.field_name)}</span><small>{formatNumber(f.paper_count)}</small>
                </button>
              ))}
            </div>
          </section>
        </aside>
      </div>

      <footer className="colophon">
        <span>
          {stats.data && (<><b>{formatNumber(stats.data.papers_full)}</b> papers and <b>{formatNumber(stats.data.citations)}</b> citations, from OpenAlex.</>)}
        </span>
        <span><Link className="link" to="/trends">Trends: the exact numbers behind the landscape</Link></span>
      </footer>
    </div>
  );
}
