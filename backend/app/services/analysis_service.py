from __future__ import annotations

from typing import Any

from app.services import data_loader, database
from app.services.graph import run_analysis


async def run_or_load(batch_id: str, force: bool = False) -> dict[str, Any]:
    if not force:
        cached = await database.get_cached_analysis(batch_id)
        if cached is not None:
            payload = cached["payload"]
            payload["cached"] = True
            if "ground_truth_score" not in payload:
                payload["ground_truth_score"] = _build_gt_score(batch_id, payload)
            return payload

    await database.clear_analysis(batch_id)
    payload = await run_analysis(batch_id)
    payload["cached"] = False
    payload["_debug_analysis_service_v2"] = True
    payload["ground_truth_score"] = _build_gt_score(batch_id, payload)
    await database.save_analysis(
        batch_id, payload,
        provider=payload.get("provider", ""),
        model=payload.get("model", ""),
    )
    return payload


def _build_gt_score(batch_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    raw_events = data_loader.get_batch_events_raw(batch_id)
    meaningful = [
        r for r in raw_events
        if "ohne besondere vorkommnisse" not in r.get("event_text", "").lower()
    ]
    extracted = payload.get("extracted_events", []) or []
    n_ext = len(extracted)
    n_gt = len(meaningful)
    if n_gt == 0 and n_ext == 0:
        rate = 1.0
    elif max(n_ext, n_gt) == 0:
        rate = 0.0
    else:
        rate = round(min(n_ext, n_gt) / max(n_ext, n_gt), 2)
    return {
        "n_extracted": n_ext,
        "n_ground_truth": n_gt,
        "match_rate": rate,
        "ground_truth_events": [
            {"event_time": r["event_time"], "actor_role": r["actor_role"], "event_text": r["event_text"]}
            for r in meaningful
        ],
    }
