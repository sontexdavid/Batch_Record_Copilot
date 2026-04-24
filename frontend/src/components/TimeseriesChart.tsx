"use client";

import { useMemo, useState } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { PhaseWindow, TimeseriesPoint } from "@/lib/types";

interface Props {
  timeseries: TimeseriesPoint[];
  phaseWindows: PhaseWindow[];
}

const SERIES = [
  { key: "temp_C", label: "Temp (°C)", color: "#ef4444", axis: "left" as const },
  { key: "pressure_bar", label: "Pressure (bar)", color: "#3b82f6", axis: "left" as const },
  { key: "pH", label: "pH", color: "#10b981", axis: "left" as const },
  { key: "agitator_rpm", label: "Agitator (rpm)", color: "#f59e0b", axis: "right" as const },
  { key: "feed_A_Lph", label: "Feed A (L/h)", color: "#a855f7", axis: "right" as const },
  { key: "feed_B_Lph", label: "Feed B (L/h)", color: "#ec4899", axis: "right" as const },
] as const;

const PHASE_COLORS: Record<string, string> = {
  Charge: "rgba(59,130,246,0.08)",
  HeatUp: "rgba(239,68,68,0.08)",
  React: "rgba(245,158,11,0.10)",
  Hold: "rgba(16,185,129,0.08)",
  CoolDown: "rgba(99,102,241,0.08)",
  Transfer: "rgba(168,85,247,0.08)",
  CIP: "rgba(156,163,175,0.08)",
};

export default function TimeseriesChart({ timeseries, phaseWindows }: Props) {
  const [hidden, setHidden] = useState<Record<string, boolean>>({
    feed_B_Lph: true,
  });

  const data = useMemo(
    () =>
      timeseries.map((p) => ({
        ...p,
        t_pct: Math.round(p.t_pct * 1000) / 10,
      })),
    [timeseries]
  );

  const toggleSeries = (key: string) => {
    setHidden((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div
      className="rounded border p-3 h-full flex flex-col"
      style={{
        background: "var(--input-bg)",
        borderColor: "var(--border-color)",
      }}
    >
      <div className="flex items-center justify-between mb-1">
        <div className="text-sm font-semibold">Sensor timeseries</div>
        <div className="flex flex-wrap gap-1">
          {SERIES.map((s) => (
            <button
              key={s.key}
              onClick={() => toggleSeries(s.key)}
              className="text-xs px-1.5 py-0.5 rounded border"
              style={{
                borderColor: s.color,
                color: hidden[s.key] ? "var(--muted-text)" : s.color,
                background: hidden[s.key] ? "transparent" : `${s.color}15`,
                opacity: hidden[s.key] ? 0.5 : 1,
              }}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 min-h-0">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, bottom: 8, left: 0 }}>
            <CartesianGrid stroke="var(--border-color)" strokeDasharray="3 3" />
            <XAxis
              dataKey="t_pct"
              type="number"
              domain={[0, 100]}
              tick={{ fontSize: 11, fill: "var(--muted-text)" }}
              label={{
                value: "Batch progress (%)",
                position: "insideBottom",
                offset: -2,
                fontSize: 11,
                fill: "var(--muted-text)",
              }}
            />
            <YAxis
              yAxisId="left"
              tick={{ fontSize: 11, fill: "var(--muted-text)" }}
            />
            <YAxis
              yAxisId="right"
              orientation="right"
              tick={{ fontSize: 11, fill: "var(--muted-text)" }}
            />
            <Tooltip
              contentStyle={{
                background: "var(--modal-bg)",
                border: "1px solid var(--border-color)",
                fontSize: 12,
              }}
              labelFormatter={(v) => `t = ${v}%`}
            />
            <Legend wrapperStyle={{ display: "none" }} />

            {phaseWindows.map((pw) => (
              <ReferenceArea
                key={`${pw.phase}-${pw.t_pct_start}`}
                yAxisId="left"
                x1={pw.t_pct_start * 100}
                x2={pw.t_pct_end * 100}
                fill={PHASE_COLORS[pw.phase] || "rgba(156,163,175,0.06)"}
                label={{
                  value: pw.phase,
                  position: "insideTop",
                  fontSize: 10,
                  fill: "var(--muted-text)",
                }}
              />
            ))}

            {SERIES.map((s) =>
              hidden[s.key] ? null : (
                <Line
                  key={s.key}
                  yAxisId={s.axis}
                  type="monotone"
                  dataKey={s.key}
                  stroke={s.color}
                  strokeWidth={1.5}
                  dot={false}
                  isAnimationActive={false}
                />
              )
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
