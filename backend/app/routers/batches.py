from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from app.services import data_loader

router = APIRouter(prefix="/api/batches", tags=["batches"])


@router.get("")
async def list_batches():
    return {"batches": data_loader.list_batches()}


@router.get("/{batch_id}")
async def get_batch(batch_id: str):
    meta = data_loader.get_batch_meta(batch_id)
    if meta is None:
        raise HTTPException(status_code=404, detail=f"batch {batch_id} not found")
    return {
        "meta": meta,
        "note": data_loader.get_batch_note(batch_id),
        "raw_events": data_loader.get_batch_events_raw(batch_id),
        "phase_windows": data_loader.get_phase_windows(batch_id),
        "timeseries": data_loader.get_batch_timeseries(batch_id),
    }


@router.get("/{batch_id}/analysis")
async def get_analysis(batch_id: str, force: bool = Query(False)):
    # Analysis pipeline is wired in Phase C. Placeholder response keeps the
    # endpoint live so the frontend contract is stable during early development.
    from app.services.analysis_service import run_or_load  # lazy import

    meta = data_loader.get_batch_meta(batch_id)
    if meta is None:
        raise HTTPException(status_code=404, detail=f"batch {batch_id} not found")
    return await run_or_load(batch_id, force=force)
