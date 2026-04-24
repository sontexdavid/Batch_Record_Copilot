"use client";

import { useCallback, useEffect, useState } from "react";
import { AnalysisPayload, BatchDetail } from "@/lib/types";
import { fetchBatchAnalysis, fetchBatchDetail } from "@/lib/api";

export function useBatchAnalysis(batchId: string | null) {
  const [detail, setDetail] = useState<BatchDetail | null>(null);
  const [analysis, setAnalysis] = useState<AnalysisPayload | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [loadingAnalysis, setLoadingAnalysis] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (id: string, force = false) => {
      setError(null);
      setLoadingDetail(true);
      setLoadingAnalysis(true);
      try {
        const detailPromise = fetchBatchDetail(id).then((d) => {
          setDetail(d);
          setLoadingDetail(false);
          return d;
        });
        const analysisPromise = fetchBatchAnalysis(id, force)
          .then((a) => {
            setAnalysis(a);
            return a;
          })
          .finally(() => setLoadingAnalysis(false));
        await Promise.all([detailPromise, analysisPromise]);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        setLoadingDetail(false);
        setLoadingAnalysis(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!batchId) {
      setDetail(null);
      setAnalysis(null);
      return;
    }
    setDetail(null);
    setAnalysis(null);
    load(batchId, false);
  }, [batchId, load]);

  const rerun = useCallback(() => {
    if (batchId) load(batchId, true);
  }, [batchId, load]);

  return { detail, analysis, loadingDetail, loadingAnalysis, error, rerun };
}
