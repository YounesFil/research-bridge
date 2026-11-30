import { useEffect, useMemo, useRef, useState } from "react";
import { useInkNavigate } from "../lib/transition";
import { FileText, Hash, Search as SearchIcon, Users } from "lucide-react";

import { useAuthors, useSearch, useTopics } from "../api/hooks";
import { formatNumber } from "../lib/fields";

const ICONS = { paper: FileText, author: Users, topic: Hash };

export default function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);
  const navigate = useInkNavigate();

  // Open on Cmd/Ctrl+K, or on the nav search button's custom event.
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("rb:open-search", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("rb:open-search", onOpen);
    };
  }, []);

  useEffect(() => {
    if (open) {
      setActive(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    } else {
      setQ("");
    }
  }, [open]);

  useEffect(() => {
    const t = setTimeout(() => setDq(q), 220);
    return () => clearTimeout(t);
  }, [q]);

  const enabled = open && dq.trim().length > 1;
  const papers = useSearch({ q: dq || undefined, limit: 5 }, enabled);
  const authors = useAuthors({ q: dq || undefined, limit: 4 }, enabled);
  const topics = useTopics({ q: dq || undefined, limit: 4 }, enabled);

  const results = useMemo(() => {
    const out = [];
    for (const p of papers.data?.items || [])
      out.push({ type: "paper", to: `/paper/${p.paper_id}`, label: p.title || "Untitled", sub: `${p.publication_year || "-"} · ${formatNumber(p.cited_by_count)} citations` });
    for (const a of authors.data?.items || [])
      out.push({ type: "author", to: `/author/${a.author_id}`, label: a.name, sub: `${a.paper_count} papers · ${formatNumber(a.citation_total)} citations` });
    for (const t of topics.data?.items || [])
      out.push({ type: "topic", to: `/topic/${t.topic_id}`, label: t.name, sub: t.field_name || "topic" });
    return out;
  }, [papers.data, authors.data, topics.data]);

  useEffect(() => {
    if (active >= results.length) setActive(0);
  }, [results, active]);

  const go = (item) => {
    if (!item) return;
    navigate(item.to);
    setOpen(false);
  };

  const onKeyDown = (e) => {
    if (e.key === "Escape") setOpen(false);
    else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(results[active]);
    }
  };

  if (!open) return null;

  const loading = enabled && (papers.isLoading || authors.isLoading || topics.isLoading);

  return (
    <div className="palette-overlay" onMouseDown={() => setOpen(false)}>
      <div className="palette card" onMouseDown={(e) => e.stopPropagation()}>
        <div className="palette-input-row">
          <SearchIcon size={18} className="faint" />
          <input
            ref={inputRef}
            className="palette-input"
            placeholder="Search papers, authors, topics..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKeyDown}
          />
          <span className="kbd">esc</span>
        </div>
        <div className="palette-results">
          {!enabled ? (
            <div className="faint center" style={{ padding: "26px 0", fontSize: "var(--t-note)" }}>
              Type at least two characters to search.
            </div>
          ) : loading ? (
            <div className="faint center" style={{ padding: "26px 0", fontSize: "var(--t-note)" }}>Searching...</div>
          ) : results.length === 0 ? (
            <div className="faint center" style={{ padding: "26px 0", fontSize: "var(--t-note)" }}>No matches.</div>
          ) : (
            results.map((item, i) => {
              const Icon = ICONS[item.type];
              return (
                <button
                  key={`${item.type}-${item.to}`}
                  className={`palette-item ${i === active ? "active" : ""}`}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => go(item)}
                >
                  <Icon size={15} className="faint" />
                  <span className="grow clamp-1" style={{ fontSize: "var(--t-note)" }}>{item.label}</span>
                  <span className="faint clamp-1" style={{ fontSize: "var(--t-note)", maxWidth: 190 }}>{item.sub}</span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
