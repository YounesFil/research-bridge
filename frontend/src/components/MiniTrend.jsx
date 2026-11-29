import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { formatNumber } from "../lib/fields";

function TrendTooltip({ active, payload, unit }) {
  if (!active || !payload?.length) return null;
  const row = payload[0];
  return (
    <div className="slip">
      <div>{row.payload.year}</div>
      <div className="muted">{formatNumber(row.value)} {unit}</div>
    </div>
  );
}

// A compact per-year area chart. Defaults to publications; pass dataKey/unit to
// chart another series (e.g. citations over time).
export default function MiniTrend({
  data,
  height = 190,
  since = 1980,
  dataKey = "paper_count",
  unit = "papers",
}) {
  const rows = (data || []).filter((d) => d.year >= since);
  if (rows.length < 2) {
    return (
      <div className="faint center" style={{ fontSize: "var(--t-note)", padding: "32px 0" }}>
        Not enough dated data to chart a trend.
      </div>
    );
  }
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={rows} margin={{ left: -14, right: 10, top: 6, bottom: 0 }}>
        <XAxis
          dataKey="year"
          tick={{ fill: "var(--ink-soft)", fontSize: 13.5 }}
          axisLine={false}
          tickLine={false}
          minTickGap={26}
        />
        <YAxis
          tick={{ fill: "var(--ink-soft)", fontSize: 13.5 }}
          axisLine={false}
          tickLine={false}
          width={44}
          allowDecimals={false}
        />
        <Tooltip content={<TrendTooltip unit={unit} />} cursor={{ stroke: "var(--rule-strong)" }} />
        <Area
          type="monotone"
          dataKey={dataKey}
          stroke="var(--ink)"
          strokeWidth={1.5}
          fill="var(--ink)"
          fillOpacity={0.09}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
