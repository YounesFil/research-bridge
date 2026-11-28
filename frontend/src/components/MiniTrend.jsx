import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { formatNumber } from "../lib/fields";

function TrendTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="card" style={{ padding: "7px 10px", fontSize: 12.5 }}>
      <div style={{ color: "var(--text)" }}>{row.year}</div>
      <div className="muted">{formatNumber(row.paper_count)} papers</div>
    </div>
  );
}

// A compact publications-per-year area chart for topic and field pages.
export default function MiniTrend({ data, height = 190, since = 1980 }) {
  const rows = (data || []).filter((d) => d.year >= since);
  if (rows.length < 2) {
    return (
      <div className="faint center" style={{ fontSize: 13, padding: "32px 0" }}>
        Not enough dated papers to chart a trend.
      </div>
    );
  }
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={rows} margin={{ left: -20, right: 10, top: 6, bottom: 0 }}>
        <defs>
          <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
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
          width={34}
          allowDecimals={false}
        />
        <Tooltip content={<TrendTooltip />} cursor={{ stroke: "var(--border-strong)" }} />
        <Area
          type="monotone"
          dataKey="paper_count"
          stroke="var(--accent)"
          strokeWidth={2}
          fill="url(#trendFill)"
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
