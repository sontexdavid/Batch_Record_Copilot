"use client";

import { AlertTriangle, CheckCircle2, RotateCw } from "lucide-react";
import { useBatchAnalysis } from "@/hooks/useBatchAnalysis";
import { useBatchChat } from "@/hooks/useBatchChat";
import TimeseriesChart from "./TimeseriesChart";
import NoteCard from "./NoteCard";
import EventsPanel from "./EventsPanel";
import RCAPanel from "./RCAPanel";
import ChatBox from "./ChatBox";

export default function DashboardPane({
  batchId,
}: {
  batchId: string | null;
}) {
  const { detail, analysis, loadingDetail, loadingAnalysis, error, rerun } =
    useBatchAnalysis(batchId);
  const chat = useBatchChat(batchId);

  if (!batchId) {
    return (
      <main
        className="flex-1 flex items-center justify-center"
        style={{ background: "var(--background)" }}
      >
        <div className="text-center max-w-md px-6">
          <div className="text-lg font-semibold mb-2">
            Charge auswählen
          </div>
          <div className="text-sm" style={{ color: "var(--muted-text)" }}>
            Wählen Sie eine Charge aus der Seitenleiste. Anomale Chargen sind
            mit einem Warnsymbol markiert. Der Copilot extrahiert Events aus der
            Schichtnotiz, erkennt Sensor-Abweichungen und erstellt eine RCA-Hypothese.
          </div>
        </div>
      </main>
    );
  }

  const meta = detail?.meta;
  const isAnomaly = meta?.is_anomalous === 1;

  return (
    <main
      className="flex-1 flex flex-col h-screen overflow-hidden"
      style={{ background: "var(--background)" }}
    >
      <header
        className="px-6 py-3 border-b flex items-center justify-between shrink-0"
        style={{ borderColor: "var(--border-color)" }}
      >
        <div>
          <div className="flex items-center gap-2">
            {isAnomaly ? (
              <AlertTriangle size={16} style={{ color: "var(--warn)" }} />
            ) : (
              <CheckCircle2 size={16} style={{ color: "var(--accent)" }} />
            )}
            <h1 className="text-base font-semibold font-mono">{batchId}</h1>
            {meta?.anomaly_type && (
              <span
                className="text-xs px-1.5 py-0.5 rounded"
                style={{
                  background: "var(--hover-bg)",
                  color: "var(--warn)",
                }}
              >
                {meta.anomaly_type}
              </span>
            )}
          </div>
          {meta && (
            <div
              className="text-xs mt-0.5"
              style={{ color: "var(--muted-text)" }}
            >
              {meta.product_id} · {meta.recipe_version} · Schicht{" "}
              {meta.operator_shift} · {meta.duration_h.toFixed(1)}h · Ausbeute{" "}
              {meta.yield_kg.toFixed(0)} kg · QS{" "}
              {meta.quality_pass ? "bestanden" : "nicht bestanden"}
            </div>
          )}
        </div>
        <button
          onClick={rerun}
          disabled={loadingAnalysis}
          className="flex items-center gap-1.5 text-xs px-2 py-1 rounded border disabled:opacity-50"
          style={{ borderColor: "var(--border-color)" }}
          title="Analyse mit aktuellem Modell neu starten"
        >
          <RotateCw
            size={12}
            className={loadingAnalysis ? "animate-spin" : ""}
          />
          Analyse neu starten
        </button>
      </header>

      {error && (
        <div
          className="px-6 py-2 text-xs border-b"
          style={{
            color: "var(--danger)",
            borderColor: "var(--border-color)",
          }}
        >
          {error}
        </div>
      )}

      <div className="flex-1 min-h-0 grid grid-cols-12 grid-rows-12 gap-3 p-3">
        <div className="col-span-8 row-span-4">
          {loadingDetail || !detail ? (
            <div
              className="h-full rounded border flex items-center justify-center text-sm"
              style={{
                background: "var(--input-bg)",
                borderColor: "var(--border-color)",
                color: "var(--muted-text)",
              }}
            >
              Diagramm wird geladen…
            </div>
          ) : (
            <TimeseriesChart
              timeseries={detail.timeseries}
              phaseWindows={detail.phase_windows}
            />
          )}
        </div>

        <div className="col-span-4 row-span-4">
          <NoteCard note={detail?.note || ""} />
        </div>

        <div className="col-span-6 row-span-4">
          <EventsPanel
            events={analysis?.extracted_events || []}
            deviations={analysis?.deviations || []}
            groundTruthScore={analysis?.ground_truth_score}
            loading={loadingAnalysis}
          />
        </div>

        <div className="col-span-6 row-span-4">
          <RCAPanel
            rca={analysis?.rca || null}
            loading={loadingAnalysis}
            provider={analysis?.provider}
            model={analysis?.model}
            cached={analysis?.cached}
          />
        </div>

        <div className="col-span-12 row-span-4">
          <ChatBox
            messages={chat.messages}
            streaming={chat.streaming}
            error={chat.error}
            onSend={chat.send}
            disabled={!batchId}
          />
        </div>
      </div>
    </main>
  );
}
