import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Hash, TrendingUp } from "lucide-react";

import { useTopic, useTopicPapers } from "../api/hooks";
import MiniTrend from "../components/MiniTrend.jsx";
import { ErrorState, Loading } from "../components/ui.jsx";
import { fieldColor, formatNumber } from "../lib/fields";

const LIMIT = 15;

function RelatedTopics({ related }) {
  return (
    <div className="card stack gap-3">
      <div className="section-title">Overlapping topics</div>
      {related.length === 0 ? (
        <p className="muted" style={{ fontSize: "var(--t-note)" }}>No strong overlaps found.</p>
      ) : (
        <div className="stack gap-2">
          {related.map((t) => (
            <Link
              key={t.topic_id}
              to={`/topic/${t.topic_id}`}
              className="row gap-3 hover"
              style={{ padding: "6px 4px", borderRadius: 8 }}
            >
              <span className="dot" style={{ background: fieldColor(t.field_name) }} />
              <span className="grow clamp-1" style={{ fontSize: "var(--t-note)" }}>{t.name}</span>
              <span className="badge" title="papers in common">{t.co_occurrence}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function TopicPapers({ id }) {
  const [page, setPage] = useState(0);
  const papers = useTopicPapers(id, { limit: LIMIT, offset: page * LIMIT });
  const total = papers.data?.total ?? 0;
  const pages = Math.ceil(total / LIMIT);

  return (
    <div className="card stack gap-3">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
        <div className="section-title">Papers in this topic</div>
        <span className="faint" style={{ fontSize: "var(--t-note)" }}>{formatNumber(total)} total, most cited first</span>
      </div>
      {papers.isLoading ? (
        <Loading />
      ) : (
        <>
          <div className="stack gap-2">
            {(papers.data?.items || []).map((p) => (
              <Link
                key={p.paper_id}
                to={`/paper/${p.paper_id}`}
                className="row gap-3 hover"
                style={{ padding: "7px 4px", borderRadius: 8 }}
              >
                <span className="grow clamp-2 serif" style={{ fontSize: "var(--t-meta)" }}>{p.title || "Untitled"}</span>
                <span className="faint" style={{ fontSize: "var(--t-note)", whiteSpace: "nowrap" }}>{p.publication_year || "-"}</span>
                <span className="badge accent" style={{ whiteSpace: "nowrap" }}>{formatNumber(p.cited_by_count)}</span>
              </Link>
            ))}
          </div>
          {pages > 1 && (
            <div className="row gap-3" style={{ justifyContent: "center" }}>
              <button className="btn sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Prev</button>
              <span className="faint" style={{ fontSize: "var(--t-note)" }}>{page + 1} / {pages}</span>
              <button className="btn sm" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Next</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function Topic() {
  const { id } = useParams();
  const topic = useTopic(id);

  if (topic.isLoading)
    return <div className="page"><div className="container"><Loading /></div></div>;
  if (topic.isError)
    return <div className="page"><div className="container"><ErrorState error={topic.error} /></div></div>;

  const t = topic.data;

  return (
    <div className="page">
      <div className="container stack gap-5">
        <Link to="/topics" className="row gap-2 faint" style={{ fontSize: "var(--t-note)", width: "fit-content" }}>
          <ArrowLeft size={15} /> All topics
        </Link>

        <div className="card stack gap-3 pad-lg">
          <div className="row gap-3">
            <Hash size={22} style={{ color: fieldColor(t.field_name), marginTop: 4 }} />
            <h1 className="serif grow" style={{ lineHeight: 1.18 }}>{t.name}</h1>
          </div>
          <div className="row gap-3 wrap" style={{ fontSize: "var(--t-note)" }}>
            {t.field_name && (
              <Link to={`/field/${encodeURIComponent(t.field_name)}`} className="badge">
                <span className="dot" style={{ background: fieldColor(t.field_name) }} /> {t.field_name}
              </Link>
            )}
            {t.subfield_name && <span className="tag">{t.subfield_name}</span>}
            {t.domain_name && <span className="faint">{t.domain_name}</span>}
            <span className="badge accent">{formatNumber(t.paper_count)} papers</span>
          </div>
        </div>

        <div className="grid grid-2">
          <div className="card stack gap-3">
            <div className="section-title row gap-2"><TrendingUp size={14} /> Publications by year</div>
            <MiniTrend data={t.trend} height={210} />
          </div>
          <RelatedTopics related={t.related_topics || []} />
        </div>

        <TopicPapers id={id} />
      </div>
    </div>
  );
}
