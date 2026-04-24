from __future__ import annotations

from typing import Any

from app.services import database
from app.services.graph import run_analysis


async def run_or_load(batch_id: str, force: bool = False) -> dict[str, Any]:
    if not force:
        cached = await database.get_cached_analysis(batch_id)
        if cached is not None:
            payload = cached["payload"]
            payload["cached"] = True
            return payload
    await database.clear_analysis(batch_id)
    payload = await run_analysis(batch_id)
    payload["cached"] = False
    return payload
