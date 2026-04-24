import { AnalysisPayload, BatchDetail, BatchSummary, Settings } from "./types";

export type CsvType = "batches" | "events" | "timeseries" | "notes";

const API_BASE = "http://localhost:8000/api";

async function handle<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`${res.status} ${res.statusText}: ${text.slice(0, 200)}`);
  }
  return res.json();
}

export async function fetchBatches(): Promise<{ batches: BatchSummary[] }> {
  return handle(await fetch(`${API_BASE}/batches`));
}

export async function fetchBatchDetail(id: string): Promise<BatchDetail> {
  return handle(await fetch(`${API_BASE}/batches/${encodeURIComponent(id)}`));
}

export async function fetchBatchAnalysis(
  id: string,
  force = false
): Promise<AnalysisPayload> {
  const qs = force ? "?force=true" : "";
  return handle(await fetch(`${API_BASE}/batches/${encodeURIComponent(id)}/analysis${qs}`));
}

export async function fetchSettings(): Promise<Settings> {
  return handle(await fetch(`${API_BASE}/settings`));
}

export async function saveSettings(patch: Partial<{
  provider: "ollama" | "openrouter";
  ollama_model: string;
  openrouter_model: string;
  openrouter_api_key: string;
}>): Promise<Settings> {
  return handle(
    await fetch(`${API_BASE}/settings`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    })
  );
}

export async function uploadCsv(
  csvType: CsvType,
  file: File
): Promise<{ ok: boolean; rows: number; csv_type: string }> {
  const form = new FormData();
  form.append("file", file);
  return handle(
    await fetch(`${API_BASE}/upload/csv/${csvType}`, { method: "POST", body: form })
  );
}

export async function clearAllData(): Promise<{ ok: boolean }> {
  return handle(
    await fetch(`${API_BASE}/upload/clear`, { method: "POST" })
  );
}

export interface BatchNote {
  batch_id: string;
  note: string;
  from_ocr: boolean;
}

export async function ocrNoteImage(
  file: File
): Promise<{ ok: boolean; raw_text: string; batch_notes: BatchNote[] }> {
  const form = new FormData();
  form.append("file", file);
  return handle(
    await fetch(`${API_BASE}/upload/note-image`, { method: "POST", body: form })
  );
}

export async function saveNotesBulk(
  notes: { batch_id: string; note: string }[]
): Promise<{ ok: boolean; saved: number }> {
  return handle(
    await fetch(`${API_BASE}/upload/notes-bulk`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notes }),
    })
  );
}

export async function sendBatchChat(
  batchId: string,
  messages: { role: string; content: string }[],
  onToken: (token: string) => void,
  onDone: () => void,
  onError: (error: string) => void
): Promise<void> {
  const res = await fetch(`${API_BASE}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ batch_id: batchId, messages }),
  });
  if (!res.ok) {
    onError(`Chat request failed: ${res.status}`);
    return;
  }
  const reader = res.body?.getReader();
  if (!reader) {
    onError("No response body");
    return;
  }
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";
    for (const line of lines) {
      if (!line.startsWith("data: ")) continue;
      const data = line.slice(6).trim();
      if (data === "[DONE]") {
        onDone();
        return;
      }
      try {
        const parsed = JSON.parse(data);
        if (parsed.error) {
          onError(parsed.error);
          return;
        }
        if (parsed.content) {
          onToken(parsed.content);
        }
      } catch {
        // ignore malformed frames
      }
    }
  }
  onDone();
}
