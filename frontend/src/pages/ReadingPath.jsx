import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { BookOpen, Flag } from "lucide-react";

import { useReadingPath } from "../api/hooks";
import PaperPicker from "../components/PaperPicker.jsx";
import { ErrorState, Loading } from "../components/ui.jsx";
import { formatNumber } from "../lib/fields";

const ROLE_STYLE = {
  foundational: { cls: "badge amber", label: "Foundational" },
  "builds-on": { cls: "badge", label: "Builds on" },
  target: { cls: "badge accent", label: "Target" },
};

function Step({ step, last }) {
  const role = ROLE_STYLE[step.role] || ROLE_STYLE["builds-on"];
  const isTarget = step.role === "target";
  return (
    <div className="row gap-4" style={{ alignItems: "stretch" }}>
      <div className="stack" style={{ alignItems: "center", width: 34 }}>
        <div className={`path-node ${isTarget ? "target" : ""}`}>
          {isTarget ? <Flag size={14} /> : step.step}
        </div>
        {!last && <div className="path-rail" />}
      </div>
      <div className="card stack gap-2 grow" style={{ marginBottom: 14 }}>
        <div className="row gap-3 wrap" style={{ justifyContent: "space-between" }}>
          <span className={role.cls}>{role.label}</span>
          <span className="faint" style={{ fontSize: "var(--t-note)" }}>
            {step.publication_year || "-"}
            {" · "}
            {formatNumber(step.cited_by_count)} citations
          </span>
        </div>
        <Link to={`/paper/${step.paper_id}`} className="serif clamp-2" style={{ fontSize: "var(--t-meta)" }}>
          {step.title || "Untitled"}
        </Link>
        <p className="faint" style={{ fontSize: "var(--t-note)" }}>{step.reason}</p>
      </div>
    </div>
  );
}

export default function ReadingPath() {
  const [searchParams] = useSearchParams();
  const [selected, setSelected] = useState(null);
  const [maxPapers, setMaxPapers] = useState(10);

  useEffect(() => {
    const pid = searchParams.get("paper");
    if (pid) setSelected({ paper_id: pid, title: null });
  }, [searchParams]);

  const paperId = selected?.paper_id;
  const path = useReadingPath(paperId, maxPapers, !!paperId);

  return (
    <div className="page">
      <div className="container stack gap-6">
        <div className="stack gap-2">
          <h1 className="row gap-3">
            <BookOpen size={22} className="faint" /> Reading path
          </h1>
          <p className="muted" style={{ maxWidth: 660 }}>
            Pick a paper you want to understand. ResearchBridge orders its key references into a reading
            sequence, from the foundational work up to the paper itself, using the citation graph.
          </p>
        </div>

        <div className="card stack gap-4">
          <div className="stack gap-2">
            <div className="field-label">Target paper</div>
            <PaperPicker selected={selected} onSelect={setSelected} placeholder="Search the paper you want to reach..." />
          </div>
          <div className="row gap-3 wrap">
            <div className="field-label" style={{ marginBottom: 0, alignSelf: "center" }}>Path length</div>
            {[6, 8, 10, 12, 15].map((n) => (
              <button
                key={n}
                className={`btn sm ${maxPapers === n ? "primary" : ""}`}
                onClick={() => setMaxPapers(n)}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        {paperId &&
          (path.isLoading ? (
            <Loading label="Building the reading path..." />
          ) : path.isError ? (
            <ErrorState error={path.error} />
          ) : path.data ? (
            <div className="stack gap-4">
              <div className="card muted" style={{ fontSize: "var(--t-meta)" }}>{path.data.note}</div>
              <div className="stack">
                {path.data.steps.map((s, i) => (
                  <Step key={s.paper_id} step={s} last={i === path.data.steps.length - 1} />
                ))}
              </div>
            </div>
          ) : null)}
      </div>
    </div>
  );
}
