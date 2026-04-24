"use client";

import { useRef, useState } from "react";
import { AlertTriangle, CheckCircle, ChevronDown, ChevronRight, Loader2, Trash2, Upload, X } from "lucide-react";
import { BatchSummary } from "@/lib/types";
import { BatchNote, CsvType, clearAllData, ocrNoteImage, saveNotesBulk, uploadCsv } from "@/lib/api";

interface Props {
  open: boolean;
  onClose: () => void;
  batches: BatchSummary[];
  onDataRefresh: () => void;
}

type Tab = "csv" | "note";

interface CsvEntry {
  key: CsvType;
  label: string;
  hint: string;
}

const CSV_ENTRIES: CsvEntry[] = [
  {
    key: "batches",
    label: "Batches",
    hint: "batch_id, product_id, recipe_version, operator_shift, start_time, duration_h, is_anomalous, anomaly_type, quality_pass, yield_kg",
  },
  {
    key: "events",
    label: "Events",
    hint: "batch_id, event_time, actor_role, event_category, event_text",
  },
  {
    key: "timeseries",
    label: "Timeseries",
    hint: "batch_id, timestamp, t_pct, phase, temp_C, pressure_bar, pH, agitator_rpm, feed_A_Lph, feed_B_Lph",
  },
  {
    key: "notes",
    label: "Shift Notes",
    hint: "batch_id, shift_notes",
  },
];

type CsvState = { file: File | null; loading: boolean; result?: string; error?: string };
type AllCsvState = Record<CsvType, CsvState>;

const initialCsvState = (): AllCsvState =>
  Object.fromEntries(
    CSV_ENTRIES.map((e) => [e.key, { file: null, loading: false }])
  ) as AllCsvState;

export default function UploadModal({
  open,
  onClose,
  batches,
  onDataRefresh,
}: Props) {
  const [tab, setTab] = useState<Tab>("csv");

  // CSV tab
  const [csvState, setCsvState] = useState<AllCsvState>(initialCsvState);
  const fileInputRefs = useRef<Partial<Record<CsvType, HTMLInputElement | null>>>({});
  const [clearConfirm, setClearConfirm] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [clearDone, setClearDone] = useState(false);

  // Note tab
  const [noteFile, setNoteFile] = useState<File | null>(null);
  const [notePreview, setNotePreview] = useState<string | null>(null);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [rawText, setRawText] = useState("");
  const [rawTextOpen, setRawTextOpen] = useState(false);
  const [editedRows, setEditedRows] = useState<BatchNote[]>([]);
  const [ocrError, setOcrError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const noteFileRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const setCsv = (key: CsvType, patch: Partial<CsvState>) =>
    setCsvState((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));

  const handleCsvUpload = async (key: CsvType) => {
    const { file } = csvState[key];
    if (!file) return;
    setCsv(key, { loading: true, result: undefined, error: undefined });
    try {
      const res = await uploadCsv(key, file);
      setCsv(key, { loading: false, result: `${res.rows} rows loaded` });
      onDataRefresh();
    } catch (err) {
      setCsv(key, { loading: false, error: String(err) });
    }
  };

  const handleClear = async () => {
    if (!clearConfirm) { setClearConfirm(true); return; }
    setClearing(true);
    try {
      await clearAllData();
      setClearDone(true);
      setClearConfirm(false);
      setCsvState(initialCsvState());
      onDataRefresh();
    } finally {
      setClearing(false);
    }
  };

  const handleNoteImageSelect = (file: File) => {
    setNoteFile(file);
    setEditedRows([]);
    setRawText("");
    setOcrError("");
    setSaved(false);
    const reader = new FileReader();
    reader.onload = (e) => setNotePreview(e.target?.result as string);
    reader.readAsDataURL(file);
  };

  const handleOcr = async () => {
    if (!noteFile) return;
    setOcrLoading(true);
    setOcrError("");
    setEditedRows([]);
    setRawText("");
    setSaved(false);
    try {
      const res = await ocrNoteImage(noteFile);
      setRawText(res.raw_text);
      setEditedRows(res.batch_notes.map((n) => ({ ...n })));
    } catch (err) {
      setOcrError(String(err));
    } finally {
      setOcrLoading(false);
    }
  };

  const updateRow = (index: number, field: "batch_id" | "note", value: string) => {
    setSaved(false);
    setEditedRows((prev) =>
      prev.map((row, i) => (i === index ? { ...row, [field]: value } : row))
    );
  };

  const handleSaveNotes = async () => {
    if (!editedRows.length) return;
    setSaving(true);
    setOcrError("");
    try {
      await saveNotesBulk(editedRows.map(({ batch_id, note }) => ({ batch_id, note })));
      setSaved(true);
    } catch (err) {
      setOcrError(String(err));
    } finally {
      setSaving(false);
    }
  };

  const inputStyle = {
    background: "var(--input-bg)",
    color: "var(--foreground)",
    borderColor: "var(--border-color)",
  };

  const ocrCount = editedRows.filter((n) => n.from_ocr).length;
  const defaultCount = editedRows.filter((n) => !n.from_ocr).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "var(--overlay-bg)" }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-lg border shadow-lg flex flex-col"
        style={{
          background: "var(--modal-bg)",
          borderColor: "var(--border-color)",
          maxHeight: "90vh",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-4 py-3 border-b shrink-0"
          style={{ borderColor: "var(--border-color)" }}
        >
          <div className="text-sm font-semibold">Upload Data</div>
          <button
            onClick={onClose}
            className="p-1 rounded hover:opacity-80"
            style={{ color: "var(--muted-text)" }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b shrink-0" style={{ borderColor: "var(--border-color)" }}>
          {(["csv", "note"] as Tab[]).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className="px-4 py-2 text-xs font-medium"
              style={{
                borderBottom: tab === t ? "2px solid var(--accent)" : "2px solid transparent",
                color: tab === t ? "var(--accent)" : "var(--muted-text)",
              }}
            >
              {t === "csv" ? "CSV Files" : "Handwritten Note"}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">

          {/* ── CSV Tab ── */}
          {tab === "csv" && (
            <>
              {CSV_ENTRIES.map((entry) => {
                const state = csvState[entry.key];
                return (
                  <div
                    key={entry.key}
                    className="rounded border p-3 space-y-2"
                    style={{ borderColor: "var(--border-color)" }}
                  >
                    <div className="text-xs font-semibold">{entry.label}</div>
                    <div className="text-xs leading-relaxed" style={{ color: "var(--muted-text)" }}>
                      Required columns: <span className="font-mono">{entry.hint}</span>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <input
                        ref={(el) => { fileInputRefs.current[entry.key] = el; }}
                        type="file"
                        accept=".csv"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0] ?? null;
                          setCsv(entry.key, { file: f, result: undefined, error: undefined });
                        }}
                      />
                      <button
                        onClick={() => fileInputRefs.current[entry.key]?.click()}
                        className="text-xs px-2.5 py-1.5 rounded border truncate max-w-[160px]"
                        style={{ borderColor: "var(--border-color)" }}
                        title={state.file?.name}
                      >
                        {state.file ? state.file.name : "Choose file"}
                      </button>
                      <button
                        onClick={() => handleCsvUpload(entry.key)}
                        disabled={!state.file || state.loading}
                        className="text-xs px-2.5 py-1.5 rounded flex items-center gap-1 disabled:opacity-40 shrink-0"
                        style={{ background: "var(--accent)", color: "#fff" }}
                      >
                        {state.loading ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />}
                        Upload
                      </button>
                      {state.result && (
                        <span className="text-xs flex items-center gap-1" style={{ color: "var(--accent)" }}>
                          <CheckCircle size={12} /> {state.result}
                        </span>
                      )}
                      {state.error && (
                        <span className="text-xs" style={{ color: "var(--danger)" }}>{state.error}</span>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Clear all data */}
              <div
                className="rounded border p-3 space-y-2 mt-2"
                style={{ borderColor: "var(--warn)", opacity: 0.85 }}
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: "var(--warn)" }}>
                  <AlertTriangle size={13} /> Danger Zone
                </div>
                <div className="text-xs" style={{ color: "var(--muted-text)" }}>
                  Removes all batches, events, timeseries, and notes from memory and disk.
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleClear}
                    disabled={clearing || clearDone}
                    className="text-xs px-2.5 py-1.5 rounded flex items-center gap-1 disabled:opacity-40"
                    style={{
                      background: clearConfirm ? "var(--danger)" : "transparent",
                      color: clearConfirm ? "#fff" : "var(--danger)",
                      border: `1px solid var(--danger)`,
                    }}
                  >
                    {clearing ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />}
                    {clearDone ? "Cleared" : clearConfirm ? "Confirm — delete everything" : "Clear All Data"}
                  </button>
                  {clearConfirm && !clearing && (
                    <button
                      onClick={() => setClearConfirm(false)}
                      className="text-xs px-2 py-1.5"
                      style={{ color: "var(--muted-text)" }}
                    >
                      Cancel
                    </button>
                  )}
                  {clearDone && (
                    <span className="text-xs flex items-center gap-1" style={{ color: "var(--accent)" }}>
                      <CheckCircle size={12} /> All data cleared
                    </span>
                  )}
                </div>
              </div>
            </>
          )}

          {/* ── Note Tab ── */}
          {tab === "note" && (
            <div className="space-y-3">
              <div className="text-xs" style={{ color: "var(--muted-text)" }}>
                Upload one handwritten note image that covers multiple batches. The AI will extract
                per-batch observations; batches not mentioned receive a default
                {" "}<span className="font-mono">"Batch verlief ohne besondere Vorkommnisse"</span>.
              </div>

              {/* Image drop zone */}
              <div>
                <input
                  ref={noteFileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleNoteImageSelect(f);
                  }}
                />
                <div
                  className="rounded border-2 border-dashed flex flex-col items-center justify-center p-4 cursor-pointer hover:opacity-80 transition-opacity"
                  style={{ borderColor: "var(--border-color)", minHeight: 80 }}
                  onClick={() => noteFileRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const f = e.dataTransfer.files?.[0];
                    if (f) handleNoteImageSelect(f);
                  }}
                >
                  {notePreview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={notePreview} alt="Note preview" className="max-h-48 rounded object-contain" />
                  ) : (
                    <span className="text-xs" style={{ color: "var(--muted-text)" }}>
                      Click or drag an image here (PNG, JPG, HEIC…)
                    </span>
                  )}
                </div>
              </div>

              <button
                onClick={handleOcr}
                disabled={!noteFile || ocrLoading}
                className="text-sm px-3 py-1.5 rounded flex items-center gap-1.5 disabled:opacity-40"
                style={{ background: "var(--accent)", color: "#fff" }}
              >
                {ocrLoading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                {ocrLoading ? "Running OCR & Extracting…" : "Run OCR & Extract"}
              </button>

              {batches.length === 0 && (
                <div className="text-xs" style={{ color: "var(--warn)" }}>
                  No batches loaded yet — upload a Batches CSV first so batch extraction works.
                </div>
              )}

              {ocrError && (
                <div className="text-xs" style={{ color: "var(--danger)" }}>{ocrError}</div>
              )}

              {/* Raw text collapsible */}
              {rawText && (
                <div className="rounded border" style={{ borderColor: "var(--border-color)" }}>
                  <button
                    onClick={() => setRawTextOpen((v) => !v)}
                    className="w-full flex items-center gap-1.5 px-3 py-2 text-xs"
                    style={{ color: "var(--muted-text)" }}
                  >
                    {rawTextOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                    Raw OCR text
                  </button>
                  {rawTextOpen && (
                    <pre
                      className="px-3 pb-3 text-xs whitespace-pre-wrap"
                      style={{ color: "var(--foreground)" }}
                    >
                      {rawText}
                    </pre>
                  )}
                </div>
              )}

              {/* Batch notes table */}
              {editedRows.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-semibold">Extracted notes</div>
                    <div className="text-xs" style={{ color: "var(--muted-text)" }}>
                      {ocrCount} from note · {defaultCount} default
                    </div>
                  </div>

                  {/* Column headers */}
                  <div
                    className="grid gap-2 px-3 py-1 text-xs"
                    style={{ color: "var(--muted-text)", gridTemplateColumns: "6rem 1fr 2.5rem" }}
                  >
                    <span>Batch ID</span>
                    <span>Note</span>
                    <span />
                  </div>

                  <div className="rounded border overflow-hidden" style={{ borderColor: "var(--border-color)" }}>
                    {editedRows.map((row, i) => (
                      <div
                        key={i}
                        className="grid gap-2 px-3 py-2 border-b last:border-b-0 items-start"
                        style={{
                          borderColor: "var(--border-color)",
                          background: row.from_ocr ? "var(--hover-bg)" : "transparent",
                          gridTemplateColumns: "6rem 1fr 2.5rem",
                        }}
                      >
                        <input
                          value={row.batch_id}
                          onChange={(e) => updateRow(i, "batch_id", e.target.value)}
                          className="rounded border px-2 py-1 text-xs font-mono w-full"
                          style={inputStyle}
                          placeholder="batch id"
                        />
                        <textarea
                          value={row.note}
                          onChange={(e) => updateRow(i, "note", e.target.value)}
                          rows={2}
                          className="rounded border px-2 py-1 text-xs resize-y w-full"
                          style={inputStyle}
                        />
                        <div
                          className="text-xs font-medium pt-1 text-center"
                          style={{ color: row.from_ocr ? "var(--accent)" : "var(--muted-text)" }}
                        >
                          {row.from_ocr ? "OCR" : "—"}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      onClick={handleSaveNotes}
                      disabled={saving || saved}
                      className="text-sm px-3 py-1.5 rounded flex items-center gap-1.5 disabled:opacity-40"
                      style={{ background: "var(--accent)", color: "#fff" }}
                    >
                      {saving ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : saved ? (
                        <CheckCircle size={14} />
                      ) : null}
                      {saved ? "Saved" : saving ? "Saving…" : `Save ${editedRows.length} Notes`}
                    </button>
                    {saved && (
                      <span className="text-xs" style={{ color: "var(--accent)" }}>
                        All notes saved
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
