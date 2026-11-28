import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Layers, TrendingUp } from "lucide-react";

import { useField } from "../api/hooks";
import MiniTrend from "../components/MiniTrend.jsx";
import { ErrorState, Loading } from "../components/ui.jsx";
import { fieldColor, formatNumber } from "../lib/fields";

function Stat({ value, label }) {
  return (
    <div className="stack">
      <div className="serif" style={{ fontSize: 26, fontWeight: 600, lineHeight: 1 }}>{value}</div>
      <div className="faint" style={{ fontSize: 11.5, textTransform: "uppercase", letterSpacing: ".08em", marginTop: 5 }}>
        {label}
      </div>
    </div>
  );
}

export default function Field() {
  const { name } = useParams();
  const field = useField(name);

  if (field.isLoading)
    return <div className="page"><div className="container"><Loading /></div></div>;
  if (field.isError)
    return <div className="page"><div className="container"><ErrorState error={field.error} /></div></div>;

  const f = field.data;
  const color = fieldColor(f.field_name);

  return (
    <div className="page">
      <div className="container stack gap-5">
        <Link to="/topics" className="row gap-2 faint" style={{ fontSize: 13.5, width: "fit-content" }}>
          <ArrowLeft size={15} /> Browse topics
        </Link>

        <div className="card stack gap-4 pad-lg">
          <div className="row gap-3">
            <span className="dot" style={{ background: color, width: 14, height: 14, marginTop: 7 }} />
            <h1 className="serif grow" style={{ fontSize: 28, lineHeight: 1.12 }}>{f.field_name}</h1>
          </div>
          <div className="row gap-6 wrap">
            <Stat value={formatNumber(f.paper_count)} label="Papers" />
            <Stat value={formatNumber(f.topic_count)} label="Topics" />
          </div>
        </div>

        <div className="grid grid-2">
          <div className="card stack gap-3">
            <div className="section-title row gap-2"><TrendingUp size={14} /> Publications by year</div>
            <MiniTrend data={f.trend} height={220} />
          </div>
          <div className="card stack gap-3">
            <div className="section-title row gap-2"><Layers size={14} /> Leading topics</div>
            <div className="stack gap-2" style={{ maxHeight: 260, overflowY: "auto" }}>
              {(f.top_topics || []).map((t) => (
                <Link
                  key={t.topic_id}
                  to={`/topic/${t.topic_id}`}
                  className="row gap-3 hover"
                  style={{ padding: "6px 4px", borderRadius: 8 }}
                >
                  <span className="grow clamp-1" style={{ fontSize: 13.5 }}>{t.name}</span>
                  <span className="badge">{formatNumber(t.paper_count)}</span>
                </Link>
              ))}
            </div>
          </div>
        </div>

        <div className="card stack gap-3">
          <div className="section-title">Most cited in this field</div>
          <div className="stack gap-2">
            {(f.top_papers || []).map((p) => (
              <Link
                key={p.paper_id}
                to={`/paper/${p.paper_id}`}
                className="row gap-3 hover"
                style={{ padding: "7px 4px", borderRadius: 8 }}
              >
                <span className="grow clamp-2 serif" style={{ fontSize: 14 }}>{p.title || "Untitled"}</span>
                <span className="badge accent" style={{ whiteSpace: "nowrap" }}>{formatNumber(p.cited_by_count)}</span>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
