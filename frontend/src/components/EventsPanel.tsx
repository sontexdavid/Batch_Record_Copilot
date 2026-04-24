"use client";

import { ListChecks, ShieldCheck, ShieldAlert } from "lucide-react";
import { Deviation, ExtractedEvent, GroundTruthScore } from "@/lib/types";

function severityColor(sev: ExtractedEvent["severity"]) {
  if (sev === "high") return "var(--danger)";
  if (sev === "medium") return "var(--warn)";
  return "var(--muted-text)";
}

function GroundTruthBadge({ score }: { score: GroundTruthScore }) {
  const pct = Math.round(score.match_rate * 100);
  const good = score.match_rate >= 0.8;
  return (
    <div
      className="rounded border p-2 text-xs space-y-1"
      style={{ borderColor: "var(--border-color)", background: "var(--hover-bg)" }}
    >
      <div className="flex items-center gap-1.5 font-medium">
        {good ? (
          <ShieldCheck size={12} style={{ color: "var(--accent)" }} />
        ) : (
          <ShieldAlert size={12} style={{ color: "var(--warn)" }} />
        )}
        <span>Referenzvergleich</span>
        <span
          className="ml-auto font-mono"
          style={{ color: good ? "var(--accent)" : "var(--warn)" }}
        >
          {pct}{"% match"}
        </span>
      </div>
      <div style={{ color: "var(--muted-text)" }}>
        {"Agent: "}
        {score.n_extracted}
        {score.n_extracted !== 1 ? " events" : " event"}
        {" / Reference: "}
        {score.n_ground_truth}
        {score.n_ground_truth !== 1 ? " events" : " event"}
      </div>
      {score.ground_truth_events.length > 0 && (
        <ul
          className="space-y-0.5 pt-1 border-t"
          style={{ borderColor: "var(--border-color)" }}
        >
          {score.ground_truth_events.map((e, i) => (
            <li key={i} style={{ color: "var(--muted-text)" }}>
              <span className="font-mono">
                {e.event_time.slice(0, 16).replace("T", " ")}
              </span>
              {" / "}
              <span>{e.actor_role}</span>
              {" / "}
              <span className="italic">{e.event_text}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function EventsPanel({
  events,
  deviations,
  groundTruthScore,
  loading,
}: {
  events: ExtractedEvent[];
  deviations: Deviation[];
  groundTruthScore?: GroundTruthScore;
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
        <div className="text-sm font-semibold">Extrahierte Events &amp; Abweichungen</div>
      </div>

      <div className="flex-1 overflow-y-auto space-y-3">
        {loading && (
          <div className="text-sm" style={{ color: "var(--muted-text)" }}>
            {"Wird analysiert..."}
          </div>
        )}

        {!loading && events.length === 0 && deviations.length === 0 && (
          <div className="text-sm" style={{ color: "var(--muted-text)" }}>
            Keine Events extrahiert und keine signifikanten Abweichungen erkannt.
          </div>
        )}

        {groundTruthScore && <GroundTruthBadge score={groundTruthScore} />}

        {events.length > 0 && (
          <div>
            <div
              className="text-xs uppercase tracking-wide mb-1"
              style={{ color: "var(--muted-text)" }}
            >
              Events aus der Schichtnotiz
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
                      <span className="text-xs" style={{ color: "var(--muted-text)" }}>
                        {e.affected_unit}
                      </span>
                    )}
                    {e.phase && (
                      <span className="text-xs" style={{ color: "var(--muted-text)" }}>
                        {" / "}
                        {e.phase}
                        {e.phase_source === "heuristic" && (
                          <span title="Phase estimated by heuristic">{" ~"}</span>
                        )}
                      </span>
                    )}
                    {e.event_time && (
                      <span
                        className="text-xs font-mono ml-auto"
                        style={{ color: "var(--muted-text)" }}
                      >
                        {e.event_time.slice(0, 16).replace("T", " ")}
                      </span>
                    )}
                  </div>
                  <div>{e.summary_de}</div>
                  {e.text_source && (
                    <div
                      className="text-xs mt-1 italic"
                      style={{ color: "var(--muted-text)" }}
                    >
                      {e.text_source}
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
              Numerische Abweichungen vs. Golden Batch
            </div>
            <ul className="space-y-1">
              {deviations.map((d, i) => (
                <li
                  key={i}
                  className="text-sm flex items-center justify-between gap-2"
                >
                  <span className="font-mono text-xs">
                    {d.phase}
                    {" / "}
                    {d.sensor}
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
                    {d.direction === "high" ? "+" : "-"}
                    {" "}
                    {d.batch_mean.toFixed(2)}
                    {" vs "}
                    {d.golden_mean.toFixed(2)}
                    {" (z="}
                    {d.z_score.toFixed(2)}
                    {")"}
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
