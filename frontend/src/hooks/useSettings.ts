"use client";

import { useCallback, useEffect, useState } from "react";
import { Settings } from "@/lib/types";
import { fetchSettings, saveSettings } from "@/lib/api";

export function useSettings() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const s = await fetchSettings();
      setSettings(s);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const save = useCallback(
    async (patch: Parameters<typeof saveSettings>[0]) => {
      setSaving(true);
      try {
        const s = await saveSettings(patch);
        setSettings(s);
        setError(null);
        return s;
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        throw err;
      } finally {
        setSaving(false);
      }
    },
    []
  );

  return { settings, loading, saving, error, save, reload };
}
