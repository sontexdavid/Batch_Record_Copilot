"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { useSettings } from "@/hooks/useSettings";

interface Props {
  open: boolean;
  onClose: () => void;
}

export default function SettingsModal({ open, onClose }: Props) {
  const { settings, loading, saving, error, save } = useSettings();
  const [provider, setProvider] = useState<"ollama" | "openrouter">("ollama");
  const [ollamaModel, setOllamaModel] = useState("");
  const [openrouterModel, setOpenrouterModel] = useState("");
  const [apiKey, setApiKey] = useState("");

  useEffect(() => {
    if (settings) {
      setProvider(settings.provider);
      setOllamaModel(settings.ollama_model);
      setOpenrouterModel(settings.openrouter_model);
      setApiKey("");
    }
  }, [settings, open]);

  if (!open) return null;

  const onSave = async () => {
    const patch: Parameters<typeof save>[0] = {
      provider,
      ollama_model: ollamaModel,
      openrouter_model: openrouterModel,
    };
    if (apiKey.trim()) patch.openrouter_api_key = apiKey.trim();
    try {
      await save(patch);
      onClose();
    } catch {
      /* error shown inline */
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "var(--overlay-bg)" }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-lg border shadow-lg"
        style={{
          background: "var(--modal-bg)",
          borderColor: "var(--border-color)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="flex items-center justify-between px-4 py-3 border-b"
          style={{ borderColor: "var(--border-color)" }}
        >
          <div className="text-sm font-semibold">KI-Einstellungen</div>
          <button
            onClick={onClose}
            className="p-1 rounded hover:opacity-80"
            style={{ color: "var(--muted-text)" }}
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-4 space-y-4 text-sm">
          {loading && (
            <div style={{ color: "var(--muted-text)" }}>Wird geladen…</div>
          )}

          {!loading && settings && (
            <>
              <div>
                <label
                  className="block text-xs mb-1"
                  style={{ color: "var(--muted-text)" }}
                >
                  Anbieter
                </label>
                <select
                  value={provider}
                  onChange={(e) =>
                    setProvider(e.target.value as "ollama" | "openrouter")
                  }
                  className="w-full rounded border px-2 py-1.5"
                  style={{
                    background: "var(--input-bg)",
                    color: "var(--foreground)",
                    borderColor: "var(--border-color)",
                  }}
                >
                  <option value="ollama">Ollama (lokal)</option>
                  <option value="openrouter">OpenRouter (Cloud)</option>
                </select>
              </div>

              <div>
                <label
                  className="block text-xs mb-1"
                  style={{ color: "var(--muted-text)" }}
                >
                  Ollama-Modell
                </label>
                <input
                  value={ollamaModel}
                  onChange={(e) => setOllamaModel(e.target.value)}
                  className="w-full rounded border px-2 py-1.5 font-mono text-xs"
                  style={{
                    background: "var(--input-bg)",
                    color: "var(--foreground)",
                    borderColor: "var(--border-color)",
                  }}
                />
              </div>

              <div>
                <label
                  className="block text-xs mb-1"
                  style={{ color: "var(--muted-text)" }}
                >
                  OpenRouter-Modell
                </label>
                <input
                  value={openrouterModel}
                  onChange={(e) => setOpenrouterModel(e.target.value)}
                  className="w-full rounded border px-2 py-1.5 font-mono text-xs"
                  style={{
                    background: "var(--input-bg)",
                    color: "var(--foreground)",
                    borderColor: "var(--border-color)",
                  }}
                />
              </div>

              <div>
                <label
                  className="block text-xs mb-1 flex items-center gap-1.5"
                  style={{ color: "var(--muted-text)" }}
                >
                  OpenRouter API-Schlüssel
                  {settings.has_openrouter_key && (
                    <span
                      className="inline-block w-1.5 h-1.5 rounded-full"
                      style={{ background: "var(--accent)" }}
                      title="Schlüssel ist gespeichert"
                    />
                  )}
                </label>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={
                    settings.has_openrouter_key
                      ? "(gespeichert — neuen Wert eingeben zum Ersetzen)"
                      : "sk-or-…"
                  }
                  className="w-full rounded border px-2 py-1.5 font-mono text-xs"
                  style={{
                    background: "var(--input-bg)",
                    color: "var(--foreground)",
                    borderColor: "var(--border-color)",
                  }}
                />
              </div>

              {error && (
                <div className="text-xs" style={{ color: "var(--danger)" }}>
                  {error}
                </div>
              )}
            </>
          )}
        </div>

        <div
          className="flex items-center justify-end gap-2 px-4 py-3 border-t"
          style={{ borderColor: "var(--border-color)" }}
        >
          <button
            onClick={onClose}
            className="text-sm px-3 py-1.5 rounded border"
            style={{ borderColor: "var(--border-color)" }}
          >
            Abbrechen
          </button>
          <button
            onClick={onSave}
            disabled={saving}
            className="text-sm px-3 py-1.5 rounded disabled:opacity-50"
            style={{ background: "var(--accent)", color: "#fff" }}
          >
            {saving ? "Wird gespeichert…" : "Speichern"}
          </button>
        </div>
      </div>
    </div>
  );
}
