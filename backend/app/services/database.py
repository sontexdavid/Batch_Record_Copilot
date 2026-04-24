from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from typing import Any

import aiosqlite

from app.config import (
    DB_PATH,
    DEFAULT_OLLAMA_MODEL,
    DEFAULT_OPENROUTER_MODEL,
    DEFAULT_PROVIDER,
)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


async def get_db() -> aiosqlite.Connection:
    db = await aiosqlite.connect(str(DB_PATH))
    db.row_factory = aiosqlite.Row
    return db


async def init_db() -> None:
    db = await get_db()
    try:
        await db.executescript(
            """
            CREATE TABLE IF NOT EXISTS settings (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                provider TEXT NOT NULL,
                ollama_model TEXT NOT NULL,
                openrouter_model TEXT NOT NULL,
                openrouter_api_key TEXT,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS batch_analysis (
                batch_id TEXT PRIMARY KEY,
                payload_json TEXT NOT NULL,
                provider TEXT NOT NULL,
                model TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS chat_messages (
                id TEXT PRIMARY KEY,
                batch_id TEXT NOT NULL,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            """
        )
        cursor = await db.execute("SELECT id FROM settings WHERE id = 1")
        row = await cursor.fetchone()
        if row is None:
            await db.execute(
                """
                INSERT INTO settings
                    (id, provider, ollama_model, openrouter_model, openrouter_api_key, updated_at)
                VALUES (1, ?, ?, ?, NULL, ?)
                """,
                (DEFAULT_PROVIDER, DEFAULT_OLLAMA_MODEL, DEFAULT_OPENROUTER_MODEL, _now()),
            )
        await db.commit()
    finally:
        await db.close()


async def get_settings() -> dict[str, Any]:
    db = await get_db()
    try:
        cursor = await db.execute("SELECT * FROM settings WHERE id = 1")
        row = await cursor.fetchone()
        return dict(row) if row else {}
    finally:
        await db.close()


async def update_settings(patch: dict[str, Any]) -> dict[str, Any]:
    allowed = {"provider", "ollama_model", "openrouter_model", "openrouter_api_key"}
    fields = {k: v for k, v in patch.items() if k in allowed and v is not None}
    if not fields:
        return await get_settings()
    assignments = ", ".join(f"{k} = ?" for k in fields)
    values = list(fields.values()) + [_now()]
    db = await get_db()
    try:
        await db.execute(
            f"UPDATE settings SET {assignments}, updated_at = ? WHERE id = 1", values
        )
        await db.commit()
    finally:
        await db.close()
    return await get_settings()


async def get_cached_analysis(batch_id: str) -> dict[str, Any] | None:
    db = await get_db()
    try:
        cursor = await db.execute(
            "SELECT * FROM batch_analysis WHERE batch_id = ?", (batch_id,)
        )
        row = await cursor.fetchone()
        if row is None:
            return None
        data = dict(row)
        data["payload"] = json.loads(data.pop("payload_json"))
        return data
    finally:
        await db.close()


async def save_analysis(
    batch_id: str, payload: dict[str, Any], provider: str, model: str
) -> None:
    db = await get_db()
    try:
        await db.execute(
            """
            INSERT INTO batch_analysis (batch_id, payload_json, provider, model, created_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(batch_id) DO UPDATE SET
                payload_json = excluded.payload_json,
                provider = excluded.provider,
                model = excluded.model,
                created_at = excluded.created_at
            """,
            (batch_id, json.dumps(payload), provider, model, _now()),
        )
        await db.commit()
    finally:
        await db.close()


async def clear_analysis(batch_id: str) -> None:
    db = await get_db()
    try:
        await db.execute("DELETE FROM batch_analysis WHERE batch_id = ?", (batch_id,))
        await db.commit()
    finally:
        await db.close()


async def add_chat_message(batch_id: str, role: str, content: str) -> dict[str, Any]:
    msg_id = str(uuid.uuid4())
    now = _now()
    db = await get_db()
    try:
        await db.execute(
            """
            INSERT INTO chat_messages (id, batch_id, role, content, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (msg_id, batch_id, role, content, now),
        )
        await db.commit()
    finally:
        await db.close()
    return {"id": msg_id, "batch_id": batch_id, "role": role, "content": content, "created_at": now}


async def list_chat_messages(batch_id: str) -> list[dict[str, Any]]:
    db = await get_db()
    try:
        cursor = await db.execute(
            "SELECT * FROM chat_messages WHERE batch_id = ? ORDER BY created_at ASC",
            (batch_id,),
        )
        rows = await cursor.fetchall()
        return [dict(r) for r in rows]
    finally:
        await db.close()
