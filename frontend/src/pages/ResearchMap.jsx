import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Cell,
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

const CLUSTER_COLORS = [
  "#2dd4bf", "#38bdf8", "#f5a524", "#a3e635", "#fb7185", "#60a5fa",
  "#34d399", "#fb923c", "#f472b6", "#22d3ee", "#facc15", "#4ade80",
];
const clusterColor = (c) => CLUSTER_COLORS[(((c ?? 0) % 12) + 12) % 12];

function MapTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const n = payload[0].payload;
  return (
    <div className="card" style={{ padding: "9px 12px", maxWidth: 280 }}>
      <div className="serif clamp-2" style={{ fontSize: 13.5 }}>{n.title || "Untitled"}</div>
      <div className="faint" style={{ fontSize: 12, marginTop: 4 }}>
        {n.field || "Unclassified"} &middot; {formatNumber(n.cited_by_count)} citations
      </div>
    </div>
  );
}

export default function ResearchMap() {
  const navigate = useNavigate();
  const [field, setField] = useState("");
  const fields = useFields(20);
  const map = useResearchMap({ limit: 1500, field: field || undefined });
  const nodes = map.data?.nodes || [];

  return (
    <div className="page">
      <div className="container stack gap-5">
        <div className="stack gap-2">
          <h1 style={{ fontSize: 24 }}>Research map</h1>
          <p className="muted" style={{ maxWidth: 680 }}>
            Every paper placed by the content of its abstract. Papers that read alike sit close together;
            colors are clusters the model found on its own. Hover to preview, click to open.
          </p>
        </div>

        <div className="card row gap-4 wrap" style={{ justifyContent: "space-between" }}>
          <div className="row gap-3">
            <span className="field-label" style={{ marginBottom: 0, alignSelf: "center" }}>Highlight field</span>
            <select className="select" style={{ width: 220 }} value={field} onChange={(e) => setField(e.target.value)}>
              <option value="">All papers</option>
              {(fields.data || []).map((f) => (
                <option key={f.field_name} value={f.field_name}>{f.field_name}</option>
              ))}
            </select>
          </div>
          <span className="faint" style={{ fontSize: 13, alignSelf: "center" }}>
            {formatNumber(nodes.length)} papers shown
          </span>
        </div>

        {map.isError ? (
          <ErrorState error={map.error} />
        ) : map.isLoading ? (
          <Loading label="Laying out the map..." />
        ) : (
          <div
            className="card"
            style={{
              padding: 10,
              background:
                "radial-gradient(circle at 50% 45%, rgba(45,212,191,0.05), transparent 70%), var(--bg-grid)",
            }}
          >
            <ResponsiveContainer width="100%" height={600}>
              <ScatterChart margin={{ top: 10, right: 10, bottom: 10, left: 10 }}>
                <XAxis type="number" dataKey="x" hide domain={["dataMin", "dataMax"]} />
                <YAxis type="number" dataKey="y" hide domain={["dataMin", "dataMax"]} />
                <ZAxis type="number" dataKey="cited_by_count" range={[16, 360]} />
                <Tooltip content={<MapTooltip />} cursor={{ strokeDasharray: "3 3", stroke: "var(--border-strong)" }} />
                <Scatter
                  data={nodes}
                  onClick={(n) => n?.paper_id && navigate(`/paper/${n.paper_id}`)}
                  style={{ cursor: "pointer" }}
                >
                  {nodes.map((n) => (
                    <Cell key={n.paper_id} fill={clusterColor(n.cluster)} fillOpacity={0.78} />
                  ))}
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}
