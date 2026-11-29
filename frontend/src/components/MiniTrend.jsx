import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { formatNumber } from "../lib/fields";

function makeTooltip(unit) {
  return function TrendTooltip({ active, payload }) {
    if (!active || !payload?.length) return null;
    const row = payload[0];
    return (
      <div className="card" style={{ padding: "7px 10px", fontSize: 12.5 }}>
        <div style={{ color: "var(--text)" }}>{row.payload.year}</div>
        <div className="muted">{formatNumber(row.value)} {unit}</div>
      </div>
    );
  };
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
      <div className="faint center" style={{ fontSize: 13, padding: "32px 0" }}>
        Not enough dated data to chart a trend.
      </div>
    );
  }
  const Tip = makeTooltip(unit);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={rows} margin={{ left: -20, right: 10, top: 6, bottom: 0 }}>
        <defs>
          <linearGradient id={`fill-${dataKey}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.35} />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <XAxis
          dataKey="year"
          tick={{ fill: "var(--text-faint)", fontSize: 11 }}
          axisLine={false}
          tickLine={false}
          minTickGap={26}
        />
        <YAxis
          tick={{ fill: "var(--text-faint)", fontSize: 11 }}
          axisLine={false}
          tickLine={false}
          width={38}
          allowDecimals={false}
        />
        <Tooltip content={<Tip />} cursor={{ stroke: "var(--border-strong)" }} />
        <Area
          type="monotone"
          dataKey={dataKey}
          stroke="var(--accent)"
          strokeWidth={2}
          fill={`url(#fill-${dataKey})`}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
