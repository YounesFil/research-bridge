import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Hash, Search as SearchIcon } from "lucide-react";

import { useFields, useTopics } from "../api/hooks";
import { EmptyState, ErrorState, Loading } from "../components/ui.jsx";
import { fieldColor, formatNumber } from "../lib/fields";

const LIMIT = 30;

function Pager({ page, pages, onPage }) {
  return (
    <div className="row gap-3">
      <button className="btn sm" disabled={page === 0} onClick={() => onPage(page - 1)}>Prev</button>
      <span className="faint" style={{ fontSize: "var(--t-note)" }}>{page + 1} / {pages}</span>
      <button className="btn sm" disabled={page >= pages - 1} onClick={() => onPage(page + 1)}>Next</button>
    </div>
  );
}

function TopicCard({ topic }) {
  return (
    <Link to={`/topic/${topic.topic_id}`} className="card hover stack gap-3">
      <div className="row gap-3">
        <span className="dot" style={{ background: fieldColor(topic.field_name), width: 10, height: 10, marginTop: 6 }} />
        <h3 className="serif clamp-2 grow" style={{ fontSize: "var(--t-meta)" }}>{topic.name}</h3>
      </div>
      <div className="stack gap-2">
        {topic.field_name && (
          <span className="faint" style={{ fontSize: "var(--t-note)" }}>
            {topic.field_name}{topic.subfield_name ? ` · ${topic.subfield_name}` : ""}
          </span>
        )}
        <span className="badge" style={{ width: "fit-content" }}>
          {formatNumber(topic.paper_count)} paper{topic.paper_count === 1 ? "" : "s"}
        </span>
      </div>
    </Link>
  );
}

export default function Topics() {
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  const [field, setField] = useState("");
  const [page, setPage] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => {
      setDq(q);
      setPage(0);
    }, 350);
    return () => clearTimeout(t);
  }, [q]);

  const fields = useFields(20);
  const params = useMemo(
    () => ({ q: dq || undefined, field: field || undefined, limit: LIMIT, offset: page * LIMIT }),
    [dq, field, page],
  );
  const topics = useTopics(params);
  const total = topics.data?.total ?? 0;
  const pages = Math.ceil(total / LIMIT);

  return (
    <div className="page">
      <div className="container stack gap-6">
        <div className="stack gap-2">
          <h1>Topics</h1>
          <p className="muted">
            Research topics from the OpenAlex taxonomy. Each one gathers the papers that work on it, how
            it has grown, and the topics it overlaps with.
          </p>
        </div>

        <div className="card row gap-4 wrap">
          <div className="grow" style={{ position: "relative", minWidth: 240 }}>
            <SearchIcon size={18} className="faint" style={{ position: "absolute", left: 13, top: 12 }} />
            <input
              className="input"
              style={{ paddingLeft: 42 }}
              placeholder="Search topics, e.g. reinforcement learning, graph theory"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <select
            className="select"
            style={{ width: 220 }}
            value={field}
            onChange={(e) => {
              setField(e.target.value);
              setPage(0);
            }}
          >
            <option value="">All fields</option>
            {(fields.data || []).map((f) => (
              <option key={f.field_name} value={f.field_name}>{f.field_name}</option>
            ))}
          </select>
        </div>

        {topics.isError ? (
          <ErrorState error={topics.error} />
        ) : topics.isLoading ? (
          <Loading label="Loading topics..." />
        ) : total === 0 ? (
          <EmptyState icon={Hash} title="No topics found" hint="Try a different search or field." />
        ) : (
          <>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <span className="muted" style={{ fontSize: "var(--t-note)" }}>
                {formatNumber(total)} topic{total === 1 ? "" : "s"}
              </span>
              {pages > 1 && <Pager page={page} pages={pages} onPage={setPage} />}
            </div>
            <div className="grid grid-3">
              {topics.data.items.map((t) => (
                <TopicCard key={t.topic_id} topic={t} />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
