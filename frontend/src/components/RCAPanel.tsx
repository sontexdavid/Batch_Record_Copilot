"use client";

import { Sparkles } from "lucide-react";
import { RCA } from "@/lib/types";

function confidenceColor(c: RCA["confidence"]) {
  if (c === "high") return "var(--accent)";
  if (c === "medium") return "var(--warn)";
  return "var(--muted-text)";
}

export default function RCAPanel({
  rca,
  loading,
  provider,
  model,
  cached,
}: {
  rca: RCA | null;
  loading: boolean;
  provider?: string;
  model?: string;
  cached?: boolean;
}) {
  return (
    <div
      className="rounded border p-4 h-full flex flex-col"
      style={{
        background: "var(--input-bg)",
        borderColor: "var(--border-color)",
      }}
    >
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <Sparkles size={14} style={{ color: "var(--accent)" }} />
          <div className="text-sm font-semibold">RCA-Hypothese</div>
        </div>
        {(provider || model) && (
          <div
            className="text-xs font-mono"
            style={{ color: "var(--muted-text)" }}
          >
            {provider}/{model}
            {cached ? " · gespeichert" : ""}
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto text-sm space-y-3">
        {loading && (
          <div style={{ color: "var(--muted-text)" }}>Wird generiert…</div>
        )}
        {!loading && !rca && (
          <div style={{ color: "var(--muted-text)" }}>Keine RCA verfügbar.</div>
        )}
        {!loading && rca && (
          <>
            <div className="flex items-start gap-2">
              <span
                className="text-xs font-medium shrink-0 mt-0.5"
                style={{ color: confidenceColor(rca.confidence) }}
              >
                {rca.confidence === "high" ? "HOCH" : rca.confidence === "medium" ? "MITTEL" : "NIEDRIG"}
              </span>
              <div>{rca.hypothesis}</div>
            </div>

            {rca.supporting_evidence?.length > 0 && (
              <div>
                <div
                  className="text-xs uppercase tracking-wide mb-1"
                  style={{ color: "var(--muted-text)" }}
                >
                  Belege
                </div>
                <ul className="list-disc pl-5 space-y-1">
                  {rca.supporting_evidence.map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                </ul>
              </div>
            )}

            {rca.open_questions?.length > 0 && (
              <div>
                <div
                  className="text-xs uppercase tracking-wide mb-1"
                  style={{ color: "var(--muted-text)" }}
                >
                  Offene Fragen
                </div>
                <ul className="list-disc pl-5 space-y-1">
                  {rca.open_questions.map((q, i) => (
                    <li key={i}>{q}</li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
