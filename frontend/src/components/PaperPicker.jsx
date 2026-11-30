import { useEffect, useId, useRef, useState } from "react";

import { useSearch } from "../api/hooks";
import { formatNumber } from "../lib/fields";

// Choose one paper by typing part of its title. Arrow keys move through the
// matches, Enter takes one, Escape closes the list. Once chosen, the paper is
// shown by name with a way to change it.
export default function PaperPicker({ selected, onSelect, placeholder = "Search by title", label = "Paper", inputId }) {
  const listId = useId();
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const boxRef = useRef(null);

  useEffect(() => {
    const t = setTimeout(() => setDq(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    const onDoc = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const results = useSearch({ q: dq || undefined, limit: 7 }, dq.length > 1);
  const items = results.data?.items || [];

  const choose = (p) => {
    onSelect(p);
    setQ("");
    setOpen(false);
  };

  if (selected) {
    return (
      <div className="picked">
        <b>{selected.title || "Loading the title…"}</b>
        <button className="linkish" type="button" onClick={() => onSelect(null)} aria-label={`Change ${label.toLowerCase()}`}>Change</button>
      </div>
    );
  }

  const onKeyDown = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((a) => Math.min(items.length - 1, a + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === "Enter" && open && items[active]) { e.preventDefault(); choose(items[active]); }
    else if (e.key === "Escape") setOpen(false);
  };

  const showList = open && dq.length > 1;
  return (
    <div ref={boxRef} className="picker">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
        <circle cx="11" cy="11" r="7" /><path d="m20 20-3.6-3.6" />
      </svg>
      <input
        id={inputId}
        role="combobox"
        aria-label={label}
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={showList && items[active] ? `${listId}-${active}` : undefined}
        autoComplete="off"
        placeholder={placeholder}
        value={q}
        onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(0); }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
      />
      {showList && (
        <div className="slip" role="listbox" id={listId}>
          {results.isLoading && <div className="picker-empty">Searching…</div>}
          {!results.isLoading && items.length === 0 && <div className="picker-empty">No paper has that in its title or abstract.</div>}
          {items.map((p, i) => (
            <button
              key={p.paper_id}
              id={`${listId}-${i}`}
              type="button"
              role="option"
              aria-selected={i === active}
              className="picker-item"
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => { e.preventDefault(); choose(p); }}
            >
              <b>{p.title || "Untitled paper"}</b>
              <small>{[(p.authors || [])[0], p.publication_year, `cited by ${formatNumber(p.cited_by_count)}`].filter(Boolean).join(" · ")}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
