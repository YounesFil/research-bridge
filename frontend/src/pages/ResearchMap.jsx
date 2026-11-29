import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";

import { useFields, useResearchMap } from "../api/hooks";
import { ErrorState, Loading } from "../components/ui.jsx";
import { formatNumber } from "../lib/fields";
import { classMark } from "../lib/palette";

const CLUSTERS = Array.from({ length: 12 }, (_, k) => k);

// The legend's copy of a cluster's mark: the same hue and shape as on the map.
function Mark({ k }) {
  const { fill, shape } = classMark(k);
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
      {shape === "circle" && <circle cx="6" cy="6" r="4.6" fill={fill} />}
      {shape === "diamond" && <path d="M6 0.6 11.4 6 6 11.4 0.6 6Z" fill={fill} />}
      {shape === "triangle" && <path d="M6 1 11.4 10.6H0.6Z" fill={fill} />}
    </svg>
  );
}

function MapTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const n = payload[0].payload;
  return (
    <div className="slip" style={{ maxWidth: 300 }}>
      <div className="clamp-2" style={{ fontWeight: 550 }}>{n.title || "Untitled"}</div>
      <div className="muted" style={{ marginTop: 3 }}>
        {n.field || "Unclassified"} &middot; cited by {formatNumber(n.cited_by_count)} &middot; cluster {(n.cluster ?? 0) + 1}
      </div>
    </div>
  );
}

export default function ResearchMap() {
  const navigate = useNavigate();
  const [field, setField] = useState("");
  const fields = useFields(20);
  const map = useResearchMap({ limit: 1500, field: field || undefined });
  const nodes = useMemo(() => map.data?.nodes || [], [map.data]);

  // One series per cluster, so each can carry its own hue and mark shape.
  const groups = useMemo(() => CLUSTERS.map((k) => nodes.filter((n) => ((((n.cluster ?? 0) % 12) + 12) % 12) === k)), [nodes]);

  return (
    <div className="page">
      <div className="container stack gap-4">
        <div className="stack gap-2">
          <h1>Research map</h1>
          <p className="muted" style={{ maxWidth: "68ch" }}>
            Every paper placed by the content of its abstract. Papers that read alike sit close together.
            Colour and shape together mark the twelve clusters the model found on its own; a larger mark is
            a more cited paper. Point at one to preview it, click to open it.
          </p>
        </div>

        <div className="row gap-4 wrap" style={{ justifyContent: "space-between" }}>
          <label className="row gap-3" style={{ fontSize: "var(--t-meta)" }}>
            Show only
            <select className="select" style={{ width: 260 }} value={field} onChange={(e) => setField(e.target.value)}>
              <option value="">All papers</option>
              {(fields.data || []).map((f) => (
                <option key={f.field_name} value={f.field_name}>{f.field_name}</option>
              ))}
            </select>
          </label>
          <span className="muted" style={{ fontSize: "var(--t-note)" }} role="status">
            {map.isLoading ? "" : `${formatNumber(nodes.length)} papers shown`}
          </span>
        </div>

        <div className="row gap-3 wrap muted" style={{ fontSize: "var(--t-note)" }} aria-label="Clusters">
          <span>Clusters</span>
          {CLUSTERS.map((k) => (
            <span key={k} className="row" style={{ gap: 5 }}><Mark k={k} />{k + 1}</span>
          ))}
        </div>

        {map.isError ? (
          <ErrorState error={map.error} label="Couldn't load the map" />
        ) : map.isLoading ? (
          <Loading label="Laying out the map…" />
        ) : (
          <div style={{ borderTop: "1px solid var(--rule-strong)", borderBottom: "1px solid var(--rule-strong)" }}>
            <ResponsiveContainer width="100%" height={620}>
              <ScatterChart margin={{ top: 14, right: 14, bottom: 14, left: 14 }}>
                <XAxis type="number" dataKey="x" hide domain={["dataMin", "dataMax"]} />
                <YAxis type="number" dataKey="y" hide domain={["dataMin", "dataMax"]} />
                <ZAxis type="number" dataKey="cited_by_count" range={[18, 380]} />
                <Tooltip content={<MapTooltip />} cursor={{ strokeDasharray: "2 3", stroke: "var(--ink-faint)" }} />
                {CLUSTERS.map((k) => (
                  <Scatter
                    key={k}
                    name={`Cluster ${k + 1}`}
                    data={groups[k]}
                    fill={classMark(k).fill}
                    fillOpacity={0.72}
                    shape={classMark(k).shape}
                    isAnimationActive={false}
                    onClick={(n) => n?.paper_id && navigate(`/paper/${n.paper_id}`)}
                    style={{ cursor: "pointer" }}
                  />
                ))}
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}
