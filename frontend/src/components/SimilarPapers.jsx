import { Link } from "react-router-dom";
import { Layers } from "lucide-react";

import { useSimilar } from "../api/hooks";
import { formatNumber } from "../lib/fields";
import { Loading } from "./ui.jsx";

// Content-based neighbours: papers whose abstracts are closest in the semantic
// (LSA) embedding space. Complements the citation-based recommendations.
export default function SimilarPapers({ paperId, limit = 8 }) {
  const similar = useSimilar(paperId, limit);
  const items = similar.data?.items || [];

  return (
    <div className="card stack gap-3">
      <div className="row gap-2" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
        <div className="section-title row gap-2"><Layers size={14} /> Similar by content</div>
        <span className="faint" style={{ fontSize: "var(--t-note)" }}>closest abstracts</span>
      </div>
      {similar.isLoading ? (
        <Loading />
      ) : items.length === 0 ? (
        <p className="muted" style={{ fontSize: "var(--t-note)" }}>No content match available for this paper.</p>
      ) : (
        <div className="stack">
          {items.map((item) => (
            <Link
              key={item.paper_id}
              to={`/paper/${item.paper_id}`}
              className="stack gap-2 hover"
              style={{ padding: "10px 10px", borderRadius: 10 }}
            >
              <div className="row gap-3" style={{ alignItems: "flex-start" }}>
                <span className="grow clamp-2 serif" style={{ fontSize: "var(--t-meta)" }}>{item.title || "Untitled"}</span>
                <span className="faint" style={{ fontSize: "var(--t-note)", whiteSpace: "nowrap" }}>{item.publication_year || "-"}</span>
              </div>
              <div className="score-track" title={`${Math.round(item.similarity * 100)}% similar`}>
                <div className="score-fill" style={{ width: `${Math.max(item.similarity * 100, 4)}%` }} />
              </div>
              <div className="row gap-2" style={{ fontSize: "var(--t-note)" }}>
                <span className="tag">{Math.round(item.similarity * 100)}% similar</span>
                <span className="faint" style={{ marginLeft: "auto" }}>{formatNumber(item.cited_by_count)} citations</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
