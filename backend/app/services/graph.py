from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any, TypedDict

from langgraph.graph import END, StateGraph

from app.services import data_loader, database
from app.services.deviations import compute_deviations
from app.services.llm_provider import ainvoke_json, build_chat_model, model_label
from app.utils.prompts import (
    CATEGORY_TO_PHASE_HINT,
    EXTRACT_EVENTS_SYSTEM,
    RCA_SYSTEM,
    extract_events_user_prompt,
    rca_user_prompt,
)

log = logging.getLogger("batch-copilot.graph")


class GraphState(TypedDict, total=False):
    batch_id: str
    settings: dict[str, Any]
    batch_meta: dict[str, Any]
    note: str
    raw_events: list[dict[str, Any]]
    phase_windows: list[dict[str, Any]]
    extracted_events: list[dict[str, Any]]
    aligned_events: list[dict[str, Any]]
    deviations: list[dict[str, Any]]
    rca: dict[str, Any]
    final: dict[str, Any]


async def node_extract_events(state: GraphState) -> GraphState:
    note = state.get("note", "") or ""
    batch_meta = state.get("batch_meta", {})
    if not note.strip() or "ohne besondere Vorkommnisse" in note.lower():
        return {"extracted_events": []}
    model = build_chat_model(state["settings"], json_mode=True)
    try:
        payload = await ainvoke_json(
            model,
            EXTRACT_EVENTS_SYSTEM,
            extract_events_user_prompt(note, batch_meta),
        )
    except Exception as exc:
        log.warning("extract_events failed for %s: %s", state["batch_id"], exc)
        return {"extracted_events": []}
    events = payload.get("events") if isinstance(payload, dict) else None
    if not isinstance(events, list):
        return {"extracted_events": []}
    cleaned: list[dict[str, Any]] = []
    for ev in events:
        if not isinstance(ev, dict):
            continue
        cleaned.append(
            {
                "text_source": str(ev.get("text_source", "")),
                "category": str(ev.get("category", "Other")),
                "severity": str(ev.get("severity", "medium")),
                "affected_unit": str(ev.get("affected_unit", "")),
                "summary_en": str(ev.get("summary_en", "")),
            }
        )
    return {"extracted_events": cleaned}


def _phase_for_timestamp(ts: str, windows: list[dict[str, Any]]) -> str | None:
    if not ts or not windows:
        return None
    try:
        ts_clean = ts.split(".")[0]
        t = datetime.fromisoformat(ts_clean)
    except ValueError:
        return None
    for w in windows:
        try:
            start = datetime.fromisoformat(w["start"].split(".")[0])
            end = datetime.fromisoformat(w["end"].split(".")[0])
        except (KeyError, ValueError):
            continue
        if start <= t <= end:
            return w["phase"]
    return None


async def node_align_with_timeseries(state: GraphState) -> GraphState:
    events = state.get("extracted_events", []) or []
    windows = state.get("phase_windows", []) or []
    raw_events = state.get("raw_events", []) or []
    raw_ts = raw_events[0]["event_time"] if raw_events else None

    aligned: list[dict[str, Any]] = []
    for ev in events:
        phase = None
        if raw_ts:
            phase = _phase_for_timestamp(raw_ts, windows)
        if phase is None:
            phase = CATEGORY_TO_PHASE_HINT.get(ev.get("category", ""), "Reaction")
        match = next((w for w in windows if w["phase"] == phase), None)
        t_pct_estimate = None
        if match is not None:
            t_pct_estimate = round((match["t_pct_start"] + match["t_pct_end"]) / 2, 2)
        aligned.append({**ev, "phase": phase, "t_pct_estimate": t_pct_estimate})
    return {"aligned_events": aligned}


async def node_compute_deviations(state: GraphState) -> GraphState:
    deviations = compute_deviations(state["batch_id"])
    return {"deviations": deviations}


async def node_generate_rca(state: GraphState) -> GraphState:
    batch_meta = state.get("batch_meta", {})
    aligned = state.get("aligned_events", []) or []
    deviations = state.get("deviations", []) or []

    if not aligned and not deviations and not int(batch_meta.get("is_anomalous", 0)):
        return {
            "rca": {
                "hypothesis": "Batch appears to run nominally. No significant sensor deviations and no flagged events in the shift note.",
                "confidence": "low",
                "supporting_evidence": [],
                "open_questions": [],
            }
        }

    model = build_chat_model(state["settings"], json_mode=True)
    try:
        payload = await ainvoke_json(
            model,
            RCA_SYSTEM,
            rca_user_prompt(batch_meta, aligned, deviations),
        )
    except Exception as exc:
        log.warning("generate_rca failed for %s: %s", state["batch_id"], exc)
        return {
            "rca": {
                "hypothesis": f"RCA generation failed: {exc}",
                "confidence": "low",
                "supporting_evidence": [],
                "open_questions": [],
            }
        }

    rca = {
        "hypothesis": str(payload.get("hypothesis", "")),
        "confidence": str(payload.get("confidence", "low")),
        "supporting_evidence": [str(x) for x in (payload.get("supporting_evidence") or []) if x],
        "open_questions": [str(x) for x in (payload.get("open_questions") or []) if x],
    }
    return {"rca": rca}


async def node_format_output(state: GraphState) -> GraphState:
    settings = state["settings"]
    provider = settings.get("provider", "ollama")
    model = model_label(settings)
    payload = {
        "batch_id": state["batch_id"],
        "extracted_events": state.get("aligned_events", []),
        "deviations": state.get("deviations", []),
        "rca": state.get("rca", {}),
        "provider": provider,
        "model": model,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await database.save_analysis(state["batch_id"], payload, provider=provider, model=model)
    return {"final": payload}


def build_graph():
    g = StateGraph(GraphState)
    g.add_node("extract_events", node_extract_events)
    g.add_node("align_with_timeseries", node_align_with_timeseries)
    g.add_node("compute_deviations", node_compute_deviations)
    g.add_node("generate_rca", node_generate_rca)
    g.add_node("format_output", node_format_output)
    g.set_entry_point("extract_events")
    g.add_edge("extract_events", "align_with_timeseries")
    g.add_edge("align_with_timeseries", "compute_deviations")
    g.add_edge("compute_deviations", "generate_rca")
    g.add_edge("generate_rca", "format_output")
    g.add_edge("format_output", END)
    return g.compile()


_graph = None


def get_graph():
    global _graph
    if _graph is None:
        _graph = build_graph()
    return _graph


async def run_analysis(batch_id: str) -> dict[str, Any]:
    meta = data_loader.get_batch_meta(batch_id)
    if meta is None:
        raise ValueError(f"batch {batch_id} not found")
    settings = await database.get_settings()
    initial: GraphState = {
        "batch_id": batch_id,
        "settings": settings,
        "batch_meta": meta,
        "note": data_loader.get_batch_note(batch_id),
        "raw_events": data_loader.get_batch_events_raw(batch_id),
        "phase_windows": data_loader.get_phase_windows(batch_id),
    }
    graph = get_graph()
    result = await graph.ainvoke(initial)
    return result.get("final") or {}
