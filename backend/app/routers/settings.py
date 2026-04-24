from __future__ import annotations

from fastapi import APIRouter

from app.models.schemas import SettingsResponse, SettingsUpdate
from app.services import database

router = APIRouter(prefix="/api/settings", tags=["settings"])


def _to_response(row: dict) -> SettingsResponse:
    return SettingsResponse(
        provider=row["provider"],
        ollama_model=row["ollama_model"],
        openrouter_model=row["openrouter_model"],
        has_openrouter_key=bool(row.get("openrouter_api_key")),
        updated_at=row["updated_at"],
    )


@router.get("")
async def read_settings() -> SettingsResponse:
    row = await database.get_settings()
    return _to_response(row)


@router.put("")
async def write_settings(update: SettingsUpdate) -> SettingsResponse:
    patch = update.model_dump(exclude_none=True)
    row = await database.update_settings(patch)
    return _to_response(row)
