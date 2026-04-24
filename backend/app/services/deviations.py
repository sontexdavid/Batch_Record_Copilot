from __future__ import annotations

from typing import Any

import pandas as pd

from app.config import DEVIATION_Z_THRESHOLD
from app.services.data_loader import SENSOR_COLS, get_batch_frame, golden_baseline


def compute_deviations(batch_id: str) -> list[dict[str, Any]]:
    frame = get_batch_frame(batch_id)
    if frame.empty:
        return []
    baseline = golden_baseline()
    deviations: list[dict[str, Any]] = []
    for phase, group in frame.groupby("phase"):
        phase_key = str(phase)
        phase_baseline = baseline.get(phase_key)
        if phase_baseline is None:
            continue
        for sensor in SENSOR_COLS:
            ref = phase_baseline.get(sensor)
            if ref is None:
                continue
            series = group[sensor].dropna()
            if len(series) == 0:
                continue
            batch_mean = float(series.mean())
            golden_mean = ref["mean"]
            golden_std = ref["std"]
            if golden_std <= 1e-9:
                continue
            z = (batch_mean - golden_mean) / golden_std
            if abs(z) < DEVIATION_Z_THRESHOLD:
                continue
            deviations.append(
                {
                    "phase": phase_key,
                    "sensor": sensor,
                    "batch_mean": round(batch_mean, 4),
                    "golden_mean": round(golden_mean, 4),
                    "golden_std": round(golden_std, 4),
                    "z_score": round(z, 2),
                    "direction": "high" if z > 0 else "low",
                }
            )
    deviations.sort(key=lambda d: abs(d["z_score"]), reverse=True)
    return deviations
