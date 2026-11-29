import { Link } from "react-router-dom";
import { Sparkles } from "lucide-react";

import { useRelatedPapers } from "../api/hooks";
import { formatNumber } from "../lib/fields";
import { Loading } from "./ui.jsx";

function reasonChips(reasons) {
  const chips = [];
  if (reasons.co_citation) chips.push(`co-cited ×${reasons.co_citation}`);
  if (reasons.shared_references) chips.push(`${reasons.shared_references} shared refs`);
  if (reasons.topic_overlap) chips.push(`${reasons.topic_overlap} shared topics`);
  if (reasons.direct) chips.push("direct citation");
  return chips;
}

function RelatedRow({ item }) {
  const chips = reasonChips(item.reasons);
  return (
    <Link
      to={`/paper/${item.paper_id}`}
      className="stack gap-2 hover"
      style={{ padding: "10px 10px", borderRadius: 10 }}
    >
      <div className="row gap-3" style={{ alignItems: "flex-start" }}>
        <span className="grow clamp-2 serif" style={{ fontSize: "var(--t-meta)" }}>
          {item.title || "Untitled"}
        </span>
        <span className="faint" style={{ fontSize: "var(--t-note)", whiteSpace: "nowrap" }}>
          {item.publication_year || "-"}
        </span>
      </div>
      <div className="score-track" title={`relatedness ${Math.round(item.score * 100)}%`}>
        <div className="score-fill" style={{ width: `${Math.max(item.score * 100, 4)}%` }} />
      </div>
      <div className="row gap-2 wrap" style={{ fontSize: "var(--t-note)" }}>
        {chips.map((c) => (
          <span key={c} className="tag">{c}</span>
        ))}
        <span className="faint" style={{ marginLeft: "auto" }}>
          {formatNumber(item.cited_by_count)} citations
        </span>
      </div>
    </Link>
  );
}

// Related-paper recommendations for a single paper, ranked by the blended score.
export default function RelatedPapers({ paperId, limit = 8 }) {
  const related = useRelatedPapers(paperId, limit);
  const items = related.data?.items || [];

  return (
    <div className="card stack gap-3">
      <div className="row gap-2" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
        <div className="section-title row gap-2">
          <Sparkles size={14} /> Related papers
        </div>
        <span className="faint" style={{ fontSize: "var(--t-note)" }}>co-citation, shared refs, topics</span>
      </div>
      {related.isLoading ? (
        <Loading />
      ) : items.length === 0 ? (
        <p className="muted" style={{ fontSize: "var(--t-note)" }}>
          No strongly related papers in the dataset yet.
        </p>
      ) : (
        <div className="stack">
          {items.map((item) => (
            <RelatedRow key={item.paper_id} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}
