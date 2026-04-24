"use client";

import { useEffect, useState } from "react";
import { BatchSummary } from "@/lib/types";
import { fetchBatches } from "@/lib/api";

export function useBatches() {
  const [batches, setBatches] = useState<BatchSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchBatches()
      .then((data) => {
        if (cancelled) return;
        setBatches(data.batches);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return { batches, loading, error };
}
