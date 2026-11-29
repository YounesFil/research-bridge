import { Link } from "react-router-dom";
import { GitBranch } from "lucide-react";

import { useSuggestedCitations } from "../api/hooks";
import { formatNumber } from "../lib/fields";
import { Loading } from "./ui.jsx";

// Link prediction: papers this one does not yet cite but plausibly should,
// scored by the Adamic-Adar index over shared citation neighbours.
export default function SuggestedCitations({ paperId, limit = 8 }) {
  const suggested = useSuggestedCitations(paperId, limit);
  const items = suggested.data?.items || [];

  return (
    <div className="card stack gap-3">
      <div className="row gap-2" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
        <div className="section-title row gap-2"><GitBranch size={14} /> Suggested citations</div>
        <span className="faint" style={{ fontSize: "var(--t-note)" }}>papers this one might cite</span>
      </div>
      {suggested.isLoading ? (
        <Loading />
      ) : items.length === 0 ? (
        <p className="muted" style={{ fontSize: "var(--t-note)" }}>No strong suggestions for this paper.</p>
      ) : (
        <div className="stack gap-2">
          {items.map((item) => (
            <Link
              key={item.paper_id}
              to={`/paper/${item.paper_id}`}
              className="row gap-3 hover"
              style={{ padding: "8px 6px", borderRadius: 8, alignItems: "flex-start" }}
            >
              <span className="grow clamp-2 serif" style={{ fontSize: "var(--t-meta)" }}>{item.title || "Untitled"}</span>
              <div className="stack gap-1" style={{ alignItems: "flex-end", whiteSpace: "nowrap" }}>
                <span className="badge accent">{item.common_neighbors} shared</span>
                <span className="faint" style={{ fontSize: "var(--t-note)" }}>{formatNumber(item.cited_by_count)} citations</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
