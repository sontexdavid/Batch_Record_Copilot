from __future__ import annotations

import base64
import io
import logging
from typing import Annotated

import pandas as pd
from fastapi import APIRouter, File, HTTPException, UploadFile
from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel

from app.config import DATA_DIR
from app.services import data_loader, database
from app.services.llm_provider import ainvoke_json, build_chat_model

log = logging.getLogger("batch-copilot.upload")
router = APIRouter(prefix="/api/upload", tags=["upload"])

DEFAULT_NOTE = "Batch verlief ohne besondere Vorkommnisse"

REQUIRED_COLUMNS: dict[str, set[str]] = {
    "batches": {
        "batch_id", "product_id", "recipe_version", "operator_shift",
        "start_time", "duration_h", "is_anomalous", "anomaly_type",
        "quality_pass", "yield_kg",
    },
    "events": {"batch_id", "event_time", "actor_role", "event_category", "event_text"},
    "timeseries": {
        "batch_id", "timestamp", "t_pct", "phase", "temp_C", "pressure_bar",
        "pH", "agitator_rpm", "feed_A_Lph", "feed_B_Lph",
    },
    "notes": {"batch_id", "shift_notes"},
}


# ── CSV upload ────────────────────────────────────────────────────────────────

@router.post("/csv/{csv_type}")
async def upload_csv(csv_type: str, file: Annotated[UploadFile, File()]):
    if csv_type not in REQUIRED_COLUMNS:
        raise HTTPException(400, f"Unknown csv_type '{csv_type}'. Must be one of: {sorted(REQUIRED_COLUMNS)}")

    raw = await file.read()
    try:
        df = pd.read_csv(io.BytesIO(raw))
    except Exception as exc:
        raise HTTPException(400, f"Could not parse CSV: {exc}") from exc

    missing = REQUIRED_COLUMNS[csv_type] - set(df.columns)
    if missing:
        raise HTTPException(400, f"CSV missing required columns: {sorted(missing)}")

    dest = DATA_DIR / f"caseB_{csv_type}.csv"
    df.to_csv(dest, index=False, encoding="utf-8")
    log.info("saved %d rows -> %s", len(df), dest)

    try:
        data_loader.load_all()
    except Exception as exc:
        raise HTTPException(500, f"CSV saved but in-memory reload failed: {exc}") from exc

    return {"ok": True, "rows": len(df), "csv_type": csv_type}


# ── Clear all data ────────────────────────────────────────────────────────────

@router.post("/clear")
async def clear_all():
    data_loader.reset_all()
    return {"ok": True}


# ── Handwritten note OCR + multi-batch extraction ────────────────────────────

class BatchNote(BaseModel):
    batch_id: str
    note: str
    from_ocr: bool


class NoteImageResponse(BaseModel):
    ok: bool
    raw_text: str
    batch_notes: list[BatchNote]


@router.post("/note-image", response_model=NoteImageResponse)
async def ocr_note_image(file: Annotated[UploadFile, File()]):
    raw = await file.read()
    content_type = file.content_type or "image/jpeg"
    data_url = f"data:{content_type};base64,{base64.b64encode(raw).decode()}"

    settings = await database.get_settings()
    try:
        model = build_chat_model(settings)
    except RuntimeError as exc:
        raise HTTPException(400, str(exc)) from exc

    # Step 1: vision LLM transcribes the handwritten image
    ocr_msgs = [
        SystemMessage(content=(
            "You are an OCR assistant for handwritten pharmaceutical manufacturing notes. "
            "Transcribe every word exactly as written. Preserve line breaks. "
            "Return only the transcribed text — no commentary."
        )),
        HumanMessage(content=[
            {"type": "image_url", "image_url": {"url": data_url}},
            {"type": "text", "text": "Transcribe all handwritten text from this note."},
        ]),
    ]
    try:
        ocr_response = await model.ainvoke(ocr_msgs)
    except Exception as exc:
        log.exception("OCR step failed")
        raise HTTPException(500, f"OCR failed: {exc}") from exc

    raw_text = ocr_response.content if isinstance(ocr_response.content, str) else str(ocr_response.content)
    log.info("OCR extracted %d chars", len(raw_text))

    # Step 2: parse which batch IDs are mentioned and extract their notes
    known_ids = data_loader.list_batch_ids()
    mentioned: dict[str, str] = {}

    if known_ids and raw_text.strip():
        ids_list = ", ".join(known_ids)
        system_parse = (
            "You parse handwritten pharmaceutical batch notes and extract per-batch observations. "
            "Respond ONLY with a valid JSON object, no markdown, no prose."
        )
        user_parse = (
            f"Known batch IDs in this system: {ids_list}\n\n"
            f"Transcribed note text:\n{raw_text}\n\n"
            "Extract every batch that is explicitly mentioned with a specific observation. "
            "Return JSON with key \"batch_notes\" containing a list of objects "
            "{\"batch_id\": \"...\", \"note\": \"...\"}. "
            "Include only batches with specific observations — omit batches where nothing "
            "unusual is noted. If nothing relevant is found, return {\"batch_notes\": []}."
        )
        try:
            parsed = await ainvoke_json(model, system_parse, user_parse)
            for item in parsed.get("batch_notes", []):
                bid = str(item.get("batch_id", "")).strip()
                note = str(item.get("note", "")).strip()
                if bid and note:
                    mentioned[bid] = note
        except Exception:
            log.warning("batch extraction parsing failed; falling back to raw text only")

    # Build full list: OCR-sourced notes + default for unmentioned batches
    result: list[BatchNote] = []
    for bid in mentioned:
        result.append(BatchNote(batch_id=bid, note=mentioned[bid], from_ocr=True))
    for bid in known_ids:
        if bid not in mentioned:
            result.append(BatchNote(batch_id=bid, note=DEFAULT_NOTE, from_ocr=False))

    return NoteImageResponse(ok=True, raw_text=raw_text, batch_notes=result)


# ── Bulk save notes ───────────────────────────────────────────────────────────

class BulkNoteItem(BaseModel):
    batch_id: str
    note: str


class BulkNotesPayload(BaseModel):
    notes: list[BulkNoteItem]


@router.post("/notes-bulk")
async def save_notes_bulk(body: BulkNotesPayload):
    pairs = [(item.batch_id, item.note) for item in body.notes]
    data_loader.upsert_notes_bulk(pairs)
    return {"ok": True, "saved": len(pairs)}
