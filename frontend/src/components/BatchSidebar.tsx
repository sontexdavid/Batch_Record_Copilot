"use client";

import { AlertTriangle, Settings as SettingsIcon, Sun, Moon, UploadCloud } from "lucide-react";
import { BatchSummary } from "@/lib/types";
import { useTheme } from "@/hooks/useTheme";

interface Props {
  batches: BatchSummary[];
  loading: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onOpenSettings: () => void;
  onOpenUpload: () => void;
}

export default function BatchSidebar({
  batches,
  loading,
  selectedId,
  onSelect,
  onOpenSettings,
  onOpenUpload,
}: Props) {
  const { theme, toggleTheme } = useTheme();
  const anomalous = batches.filter((b) => b.is_anomalous === 1).length;

  return (
    <aside
      className="flex flex-col h-screen w-72 shrink-0 border-r"
      style={{
        background: "var(--sidebar-bg)",
        borderColor: "var(--border-color)",
      }}
    >
      <div
        className="px-4 py-3 border-b flex items-center justify-between"
        style={{ borderColor: "var(--border-color)" }}
      >
        <div>
          <div className="text-sm font-semibold">Batch Record Copilot</div>
          <div className="text-xs" style={{ color: "var(--muted-text)" }}>
            {batches.length} batches · {anomalous} anomalous
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={toggleTheme}
            className="p-1.5 rounded hover:opacity-80"
            style={{ color: "var(--muted-text)" }}
            title="Toggle theme"
          >
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <button
            onClick={onOpenUpload}
            className="p-1.5 rounded hover:opacity-80"
            style={{ color: "var(--muted-text)" }}
            title="Upload data"
          >
            <UploadCloud size={16} />
          </button>
          <button
            onClick={onOpenSettings}
            className="p-1.5 rounded hover:opacity-80"
            style={{ color: "var(--muted-text)" }}
            title="Settings"
          >
            <SettingsIcon size={16} />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {loading && (
          <div className="p-4 text-sm" style={{ color: "var(--muted-text)" }}>
            Loading batches…
          </div>
        )}
        {!loading &&
          batches.map((b) => {
            const isSelected = b.batch_id === selectedId;
            const isAnomaly = b.is_anomalous === 1;
            return (
              <button
                key={b.batch_id}
                onClick={() => onSelect(b.batch_id)}
                className="w-full text-left px-4 py-2 border-b flex items-center gap-2"
                style={{
                  background: isSelected ? "var(--hover-bg)" : "transparent",
                  borderColor: "var(--border-color)",
                }}
              >
                {isAnomaly ? (
                  <AlertTriangle size={14} style={{ color: "var(--warn)" }} />
                ) : (
                  <span className="w-[14px]" />
                )}
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-mono truncate">{b.batch_id}</div>
                  <div
                    className="text-xs truncate"
                    style={{ color: "var(--muted-text)" }}
                  >
                    {b.product_id} · {b.recipe_version} ·{" "}
                    {b.duration_h.toFixed(1)}h
                  </div>
                </div>
              </button>
            );
          })}
      </div>
    </aside>
  );
}
