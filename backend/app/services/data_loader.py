from __future__ import annotations

import logging
import math
from typing import Any

import pandas as pd

from app.config import (
    CSV_BATCHES,
    CSV_EVENTS,
    CSV_NOTES,
    CSV_TIMESERIES,
    TIMESERIES_DOWNSAMPLE,
)


log = logging.getLogger("batch-copilot.data")

_batches: pd.DataFrame | None = None
_notes: pd.DataFrame | None = None
_events: pd.DataFrame | None = None
_timeseries: pd.DataFrame | None = None
_golden: dict[str, dict[str, dict[str, float]]] | None = None

SENSOR_COLS = ["temp_C", "pressure_bar", "pH", "agitator_rpm", "feed_A_Lph", "feed_B_Lph"]


def _safe(value: Any) -> Any:
    # Unwrap pandas/numpy scalar types so FastAPI can JSON-encode them.
    if hasattr(value, "item"):
        try:
            value = value.item()
        except (ValueError, AttributeError):
            pass
    if isinstance(value, float) and math.isnan(value):
        return None
    return value


def load_all() -> None:
    global _batches, _notes, _events, _timeseries, _golden
    log.info("loading CSVs from workshop folder")
    _batches = pd.read_csv(CSV_BATCHES)
    _notes = pd.read_csv(CSV_NOTES)
    _events = pd.read_csv(CSV_EVENTS)
    _timeseries = pd.read_csv(CSV_TIMESERIES)
    _timeseries["timestamp"] = pd.to_datetime(_timeseries["timestamp"], format="ISO8601")
    _golden = _compute_golden_baseline(_timeseries, _batches)
    log.info(
        "loaded %d batches, %d notes, %d events, %d ts rows, golden baseline phases=%s",
        len(_batches),
        len(_notes),
        len(_events),
        len(_timeseries),
        list(_golden.keys()),
    )


def _compute_golden_baseline(ts: pd.DataFrame, batches: pd.DataFrame) -> dict[str, dict[str, dict[str, float]]]:
    normal_ids = set(batches.loc[batches["is_anomalous"] == 0, "batch_id"].tolist())
    normal_ts = ts[ts["batch_id"].isin(normal_ids)]
    out: dict[str, dict[str, dict[str, float]]] = {}
    for phase, group in normal_ts.groupby("phase"):
        out[str(phase)] = {}
        for sensor in SENSOR_COLS:
            series = group[sensor].dropna()
            if len(series) == 0:
                continue
            out[str(phase)][sensor] = {
                "mean": float(series.mean()),
                "std": float(series.std(ddof=0)) if len(series) > 1 else 0.0,
            }
    return out


def golden_baseline() -> dict[str, dict[str, dict[str, float]]]:
    assert _golden is not None, "data_loader.load_all() not called"
    return _golden


def list_batches() -> list[dict[str, Any]]:
    assert _batches is not None
    cols = [
        "batch_id",
        "product_id",
        "recipe_version",
        "operator_shift",
        "start_time",
        "duration_h",
        "is_anomalous",
        "anomaly_type",
        "quality_pass",
        "yield_kg",
    ]
    out = []
    for _, row in _batches[cols].iterrows():
        out.append({k: _safe(row[k]) for k in cols})
    return out


def get_batch_meta(batch_id: str) -> dict[str, Any] | None:
    assert _batches is not None
    matches = _batches[_batches["batch_id"] == batch_id]
    if matches.empty:
        return None
    row = matches.iloc[0]
    return {c: _safe(row[c]) for c in _batches.columns}


def get_batch_note(batch_id: str) -> str:
    assert _notes is not None
    matches = _notes[_notes["batch_id"] == batch_id]
    if matches.empty:
        return ""
    return str(matches.iloc[0]["shift_notes"])


def get_batch_events_raw(batch_id: str) -> list[dict[str, Any]]:
    assert _events is not None
    matches = _events[_events["batch_id"] == batch_id]
    out = []
    for _, row in matches.iterrows():
        out.append(
            {
                "event_time": str(row["event_time"]),
                "actor_role": str(row["actor_role"]),
                "event_category": str(row["event_category"]),
                "event_text": str(row["event_text"]),
            }
        )
    return out


def get_batch_timeseries(batch_id: str, downsample: int = TIMESERIES_DOWNSAMPLE) -> list[dict[str, Any]]:
    assert _timeseries is not None
    group = _timeseries[_timeseries["batch_id"] == batch_id]
    if group.empty:
        return []
    if downsample > 1:
        group = group.iloc[::downsample]
    out = []
    for _, row in group.iterrows():
        out.append(
            {
                "timestamp": row["timestamp"].isoformat(),
                "t_pct": float(row["t_pct"]),
                "phase": str(row["phase"]),
                "temp_C": float(row["temp_C"]),
                "pressure_bar": float(row["pressure_bar"]),
                "pH": float(row["pH"]),
                "agitator_rpm": float(row["agitator_rpm"]),
                "feed_A_Lph": float(row["feed_A_Lph"]),
                "feed_B_Lph": float(row["feed_B_Lph"]),
            }
        )
    return out


def get_phase_windows(batch_id: str) -> list[dict[str, Any]]:
    """Return [{phase, start, end, t_pct_start, t_pct_end}] in chronological order."""
    assert _timeseries is not None
    group = _timeseries[_timeseries["batch_id"] == batch_id].sort_values("timestamp")
    if group.empty:
        return []
    windows: list[dict[str, Any]] = []
    current_phase = None
    start_idx = 0
    rows = group.reset_index(drop=True)
    for i, row in rows.iterrows():
        phase = row["phase"]
        if current_phase is None:
            current_phase = phase
            start_idx = i
        elif phase != current_phase:
            seg = rows.iloc[start_idx:i]
            windows.append(
                {
                    "phase": str(current_phase),
                    "start": seg.iloc[0]["timestamp"].isoformat(),
                    "end": seg.iloc[-1]["timestamp"].isoformat(),
                    "t_pct_start": float(seg.iloc[0]["t_pct"]),
                    "t_pct_end": float(seg.iloc[-1]["t_pct"]),
                }
            )
            current_phase = phase
            start_idx = i
    seg = rows.iloc[start_idx:]
    windows.append(
        {
            "phase": str(current_phase),
            "start": seg.iloc[0]["timestamp"].isoformat(),
            "end": seg.iloc[-1]["timestamp"].isoformat(),
            "t_pct_start": float(seg.iloc[0]["t_pct"]),
            "t_pct_end": float(seg.iloc[-1]["t_pct"]),
        }
    )
    return windows


def list_batch_ids() -> list[str]:
    assert _batches is not None, "data_loader.load_all() not called"
    if _batches.empty:
        return []
    return _batches["batch_id"].tolist()


def reset_all() -> None:
    global _batches, _notes, _events, _timeseries, _golden
    _batches = pd.DataFrame(columns=[
        "batch_id", "product_id", "recipe_version", "operator_shift",
        "start_time", "duration_h", "is_anomalous", "anomaly_type", "quality_pass", "yield_kg",
    ])
    _notes = pd.DataFrame(columns=["batch_id", "shift_notes"])
    _events = pd.DataFrame(columns=["batch_id", "event_time", "actor_role", "event_category", "event_text"])
    _timeseries = pd.DataFrame(columns=[
        "batch_id", "timestamp", "t_pct", "phase", "temp_C", "pressure_bar",
        "pH", "agitator_rpm", "feed_A_Lph", "feed_B_Lph",
    ])
    _golden = {}
    for df, path in [
        (_batches, CSV_BATCHES),
        (_notes, CSV_NOTES),
        (_events, CSV_EVENTS),
        (_timeseries, CSV_TIMESERIES),
    ]:
        df.to_csv(path, index=False, encoding="utf-8")
    log.info("all data cleared")


def upsert_note(batch_id: str, text: str) -> None:
    global _notes
    assert _notes is not None, "data_loader.load_all() not called"
    mask = _notes["batch_id"] == batch_id
    if mask.any():
        _notes.loc[mask, "shift_notes"] = text
    else:
        _notes = pd.concat(
            [_notes, pd.DataFrame({"batch_id": [batch_id], "shift_notes": [text]})],
            ignore_index=True,
        )
    _notes.to_csv(CSV_NOTES, index=False, encoding="utf-8")
    log.info("upserted note for batch %s", batch_id)


def upsert_notes_bulk(notes: list[tuple[str, str]]) -> None:
    """Replace notes for all given batch_ids at once, then persist once."""
    global _notes
    assert _notes is not None, "data_loader.load_all() not called"
    for batch_id, text in notes:
        mask = _notes["batch_id"] == batch_id
        if mask.any():
            _notes.loc[mask, "shift_notes"] = text
        else:
            _notes = pd.concat(
                [_notes, pd.DataFrame({"batch_id": [batch_id], "shift_notes": [text]})],
                ignore_index=True,
            )
    _notes.to_csv(CSV_NOTES, index=False, encoding="utf-8")
    log.info("bulk-upserted %d notes", len(notes))


def get_batch_frame(batch_id: str) -> pd.DataFrame:
    """Raw pandas frame for deviation analysis (full resolution, no downsample)."""
    assert _timeseries is not None
    return _timeseries[_timeseries["batch_id"] == batch_id]
