from __future__ import annotations

import json
import logging
import re
from typing import Any

from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import HumanMessage, SystemMessage
from langchain_ollama import ChatOllama
from langchain_openai import ChatOpenAI

from app.config import OLLAMA_BASE_URL, OPENROUTER_BASE_URL

log = logging.getLogger("batch-copilot.llm")


def build_chat_model(
    settings: dict[str, Any], streaming: bool = False, json_mode: bool = False
) -> BaseChatModel:
    provider = settings.get("provider", "ollama")
    if provider == "ollama":
        kwargs: dict[str, Any] = {
            "model": settings.get("ollama_model", "llama3.2:latest"),
            "base_url": OLLAMA_BASE_URL,
            "temperature": 0.1,
        }
        if json_mode:
            kwargs["format"] = "json"
        return ChatOllama(**kwargs)

    if provider == "openrouter":
        api_key = settings.get("openrouter_api_key")
        if not api_key:
            raise RuntimeError(
                "OpenRouter provider selected but no API key set. "
                "Save a key in Settings or switch back to Ollama."
            )
        kwargs = {
            "model": settings.get("openrouter_model", "openai/gpt-4o-mini"),
            "api_key": api_key,
            "base_url": OPENROUTER_BASE_URL,
            "temperature": 0.1,
            "streaming": streaming,
        }
        if json_mode:
            kwargs["model_kwargs"] = {"response_format": {"type": "json_object"}}
        return ChatOpenAI(**kwargs)

    raise ValueError(f"unknown provider: {provider!r}")


_JSON_OBJECT_RE = re.compile(r"\{.*\}", re.DOTALL)


def _extract_json(text: str) -> dict[str, Any]:
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```[a-zA-Z0-9_]*\n", "", cleaned)
        cleaned = re.sub(r"\n?```$", "", cleaned)
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        pass
    match = _JSON_OBJECT_RE.search(cleaned)
    if match:
        try:
            return json.loads(match.group(0))
        except json.JSONDecodeError:
            pass
    raise ValueError(f"could not parse JSON from model output: {text[:400]!r}")


async def ainvoke_json(model: BaseChatModel, system: str, user: str) -> dict[str, Any]:
    msgs = [SystemMessage(content=system), HumanMessage(content=user)]
    response = await model.ainvoke(msgs)
    content = response.content if isinstance(response.content, str) else str(response.content)
    try:
        return _extract_json(content)
    except ValueError:
        log.warning("first JSON parse failed, retrying with stricter instruction")
        retry = [
            SystemMessage(content=system + "\n\nYou MUST respond with ONLY a valid JSON object, no prose."),
            HumanMessage(content=user),
        ]
        response = await model.ainvoke(retry)
        content = response.content if isinstance(response.content, str) else str(response.content)
        return _extract_json(content)


def model_label(settings: dict[str, Any]) -> str:
    provider = settings.get("provider", "ollama")
    if provider == "ollama":
        return settings.get("ollama_model", "llama3.2:latest")
    return settings.get("openrouter_model", "openai/gpt-4o-mini")
