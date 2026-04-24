from __future__ import annotations

import json
import logging

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from langchain_core.messages import HumanMessage, SystemMessage

from app.models.schemas import ChatRequest
from app.services import data_loader, database
from app.services.analysis_service import run_or_load
from app.services.llm_provider import build_chat_model
from app.utils.prompts import chat_system_prompt

router = APIRouter(prefix="/api/chat", tags=["chat"])

log = logging.getLogger("batch-copilot.chat")


@router.post("")
async def chat(request: ChatRequest):
    meta = data_loader.get_batch_meta(request.batch_id)
    if meta is None:
        raise HTTPException(status_code=404, detail=f"batch {request.batch_id} not found")

    note = data_loader.get_batch_note(request.batch_id)
    analysis = await run_or_load(request.batch_id, force=False)
    settings = await database.get_settings()

    system_text = chat_system_prompt(meta=meta, note=note, analysis=analysis)

    lc_messages = [SystemMessage(content=system_text)]
    for m in request.messages:
        if m.role == "user":
            lc_messages.append(HumanMessage(content=m.content))
        elif m.role == "assistant":
            from langchain_core.messages import AIMessage

            lc_messages.append(AIMessage(content=m.content))

    user_last = next((m for m in reversed(request.messages) if m.role == "user"), None)
    if user_last is not None:
        await database.add_chat_message(request.batch_id, "user", user_last.content)

    model = build_chat_model(settings, streaming=True)

    async def event_generator():
        full = ""
        try:
            async for chunk in model.astream(lc_messages):
                token = getattr(chunk, "content", "") or ""
                if not token:
                    continue
                full += token
                yield f"data: {json.dumps({'content': token})}\n\n"
        except Exception as exc:
            log.exception("chat stream failed")
            yield f"data: {json.dumps({'error': str(exc)})}\n\n"
        else:
            if full:
                await database.add_chat_message(request.batch_id, "assistant", full)
        yield "data: [DONE]\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
