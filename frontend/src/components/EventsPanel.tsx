"use client";

import { ListChecks } from "lucide-react";
import { Deviation, ExtractedEvent } from "@/lib/types";

function severityColor(sev: ExtractedEvent["severity"]) {
  if (sev === "high") return "var(--danger)";
  if (sev === "medium") return "var(--warn)";
  return "var(--muted-text)";
}

export default function EventsPanel({
  events,
  deviations,
  loading,
}: {
  events: ExtractedEvent[];
  deviations: Deviation[];
  loading: boolean;
}) {
  return (
    <div
      className="rounded border p-4 h-full flex flex-col gap-3"
      style={{
        background: "var(--input-bg)",
        borderColor: "var(--border-color)",
      }}
    >
      <div className="flex items-center gap-2">
        <ListChecks size={14} style={{ color: "var(--muted-text)" }} />
        <div className="text-sm font-semibold">Extracted events & deviations</div>
      </div>

      <div className="flex-1 overflow-y-auto space-y-3">
        {loading && (
          <div className="text-sm" style={{ color: "var(--muted-text)" }}>
            Analyzing…
          </div>
        )}

        {!loading && events.length === 0 && deviations.length === 0 && (
          <div className="text-sm" style={{ color: "var(--muted-text)" }}>
            No events extracted and no significant deviations detected.
          </div>
        )}

        {events.length > 0 && (
          <div>
            <div
              className="text-xs uppercase tracking-wide mb-1"
              style={{ color: "var(--muted-text)" }}
            >
              Events from shift note
            </div>
            <ul className="space-y-2">
              {events.map((e, i) => (
                <li
                  key={i}
                  className="text-sm rounded p-2 border"
                  style={{ borderColor: "var(--border-color)" }}
                >
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <span
                      className="text-xs px-1.5 py-0.5 rounded"
                      style={{
                        background: "var(--hover-bg)",
                        color: "var(--foreground)",
                      }}
                    >
                      {e.category}
                    </span>
                    <span
                      className="text-xs font-medium"
                      style={{ color: severityColor(e.severity) }}
                    >
                      {e.severity}
                    </span>
                    {e.affected_unit && (
                      <span
                        className="text-xs"
                        style={{ color: "var(--muted-text)" }}
                      >
                        {e.affected_unit}
                      </span>
                    )}
                    {e.phase && (
                      <span
                        className="text-xs"
                        style={{ color: "var(--muted-text)" }}
                      >
                        · {e.phase}
                      </span>
                    )}
                  </div>
                  <div>{e.summary_en}</div>
                  {e.text_source && (
                    <div
                      className="text-xs mt-1 italic"
                      style={{ color: "var(--muted-text)" }}
                    >
                      “{e.text_source}”
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {deviations.length > 0 && (
          <div>
            <div
              className="text-xs uppercase tracking-wide mb-1"
              style={{ color: "var(--muted-text)" }}
            >
              Numeric deviations vs golden baseline
            </div>
            <ul className="space-y-1">
              {deviations.map((d, i) => (
                <li
                  key={i}
                  className="text-sm flex items-center justify-between gap-2"
                >
                  <span className="font-mono text-xs">
                    {d.phase} · {d.sensor}
                  </span>
                  <span
                    className="font-mono text-xs"
                    style={{
                      color:
                        Math.abs(d.z_score) >= 3
                          ? "var(--danger)"
                          : "var(--warn)",
                    }}
                  >
                    {d.direction === "high" ? "▲" : "▼"}{" "}
                    {d.batch_mean.toFixed(2)} vs {d.golden_mean.toFixed(2)} (z={" "}
                    {d.z_score.toFixed(2)})
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
