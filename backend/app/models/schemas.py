from __future__ import annotations

from typing import Any, Literal, Optional

from pydantic import BaseModel, Field


class BatchSummary(BaseModel):
    batch_id: str
    product_id: str
    recipe_version: str
    operator_shift: str
    start_time: str
    duration_h: float
    is_anomalous: int
    anomaly_type: Optional[str] = None
    quality_pass: int
    yield_kg: float


class PhaseWindow(BaseModel):
    phase: str
    start: str
    end: str
    t_pct_start: float
    t_pct_end: float


class TimeseriesPoint(BaseModel):
    timestamp: str
    t_pct: float
    phase: str
    temp_C: float
    pressure_bar: float
    pH: float
    agitator_rpm: float
    feed_A_Lph: float
    feed_B_Lph: float


class BatchDetail(BaseModel):
    meta: dict[str, Any]
    note: str
    raw_events: list[dict[str, Any]]
    phase_windows: list[PhaseWindow]
    timeseries: list[TimeseriesPoint]


class ExtractedEvent(BaseModel):
    text_source: str
    category: str
    severity: Literal["low", "medium", "high"] = "medium"
    affected_unit: str = ""
    summary_en: str = ""
    phase: Optional[str] = None
    t_pct_estimate: Optional[float] = None


class Deviation(BaseModel):
    phase: str
    sensor: str
    batch_mean: float
    golden_mean: float
    golden_std: float
    z_score: float
    direction: Literal["high", "low"]


class RCA(BaseModel):
    hypothesis: str
    confidence: Literal["low", "medium", "high"] = "low"
    supporting_evidence: list[str] = Field(default_factory=list)
    open_questions: list[str] = Field(default_factory=list)


class AnalysisResponse(BaseModel):
    batch_id: str
    extracted_events: list[ExtractedEvent]
    deviations: list[Deviation]
    rca: RCA
    provider: str
    model: str
    created_at: str
    cached: bool


class ChatMessage(BaseModel):
    role: Literal["user", "assistant", "system"]
    content: str


class ChatRequest(BaseModel):
    batch_id: str
    messages: list[ChatMessage]


class SettingsResponse(BaseModel):
    provider: Literal["ollama", "openrouter"]
    ollama_model: str
    openrouter_model: str
    has_openrouter_key: bool
    updated_at: str


class SettingsUpdate(BaseModel):
    provider: Optional[Literal["ollama", "openrouter"]] = None
    ollama_model: Optional[str] = None
    openrouter_model: Optional[str] = None
    openrouter_api_key: Optional[str] = None
