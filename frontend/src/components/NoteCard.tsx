"use client";

import { FileText } from "lucide-react";

export default function NoteCard({ note }: { note: string }) {
  return (
    <div
      className="rounded border p-4 h-full flex flex-col"
      style={{
        background: "var(--input-bg)",
        borderColor: "var(--border-color)",
      }}
    >
      <div className="flex items-center gap-2 mb-2">
        <FileText size={14} style={{ color: "var(--muted-text)" }} />
        <div className="text-sm font-semibold">Schichtnotiz</div>
      </div>
      <div
        className="text-sm leading-relaxed whitespace-pre-wrap overflow-y-auto flex-1"
        style={{ color: "var(--foreground)" }}
      >
        {note || <span style={{ color: "var(--muted-text)" }}>Keine Notiz vorhanden.</span>}
      </div>
    </div>
  );
}
