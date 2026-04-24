from __future__ import annotations

import json
from typing import Any

EVENT_CATEGORIES = [
    "Agitator",
    "Pressure",
    "pH",
    "Feed",
    "Temperature",
    "Probe",
    "Filter",
    "Maintenance",
    "Other",
]

CATEGORY_TO_PHASE_HINT = {
    "Agitator": "React",
    "Pressure": "React",
    "pH": "React",
    "Feed": "React",
    "Temperature": "HeatUp",
    "Probe": "React",
    "Filter": "Transfer",
    "Maintenance": "CIP",
}


EXTRACT_EVENTS_SYSTEM = f"""You are an assistant that structures shift notes from pharma/biotech batch records.
The notes are written in German by process operators. Your job is to extract discrete process events.

Rules:
- Allowed categories: {', '.join(EVENT_CATEGORIES)}.
- Severity: low | medium | high.
- "text_source" must be the verbatim German phrase from the note (or "" if the note is empty).
- "summary_en" is a concise English paraphrase.
- "affected_unit" is a short noun (e.g. "Ruehrer", "Dampfventil", "Entlueftungsfilter", "pH-Sonde").
- If the note indicates everything was routine ("Batch verlief ohne besondere Vorkommnisse"), return an empty events list.
- Output MUST be valid JSON matching the schema exactly. No prose.

Schema:
{{"events": [{{"text_source": string, "category": one of the allowed categories, "severity": "low"|"medium"|"high", "affected_unit": string, "summary_en": string}}]}}
"""


def extract_events_user_prompt(note: str, batch_meta: dict[str, Any]) -> str:
    return (
        f"Batch id: {batch_meta.get('batch_id')}\n"
        f"Product: {batch_meta.get('product_id')} (recipe {batch_meta.get('recipe_version')})\n"
        f"Operator shift: {batch_meta.get('operator_shift')}\n\n"
        f"Shift note (German):\n{note or '(empty)'}\n\n"
        f"Return the JSON object."
    )


RCA_SYSTEM = """You are a senior process engineer investigating a batch record anomaly.
You receive: batch metadata, structured events extracted from the German shift note, and numeric deviations
of sensor values from the Golden Batch baseline (per phase, expressed as z-scores).

Produce a concise, evidence-grounded root-cause hypothesis.

Rules:
- Reference sensors and phases by name (e.g. "agitator_rpm in Reaction").
- confidence is "low" | "medium" | "high".
- supporting_evidence: up to 4 bullet strings citing events and/or deviations.
- open_questions: up to 4 actionable follow-up questions for the operator.
- If there are no meaningful deviations and no suspicious events, still produce output with
  confidence="low" and hypothesis noting the batch looks nominal.
- Output MUST be valid JSON matching the schema exactly. No prose.

Schema:
{"hypothesis": string, "confidence": "low"|"medium"|"high", "supporting_evidence": [string], "open_questions": [string]}
"""


def rca_user_prompt(
    batch_meta: dict[str, Any],
    aligned_events: list[dict[str, Any]],
    deviations: list[dict[str, Any]],
) -> str:
    return (
        f"Batch metadata:\n{json.dumps(batch_meta, default=str, indent=2)}\n\n"
        f"Aligned events from shift note:\n{json.dumps(aligned_events, ensure_ascii=False, indent=2)}\n\n"
        f"Numeric deviations vs Golden Batch baseline:\n{json.dumps(deviations, indent=2)}\n\n"
        f"Return the JSON object."
    )


def chat_system_prompt(meta: dict[str, Any], note: str, analysis: dict[str, Any]) -> str:
    return (
        "You are a batch record copilot. The user is inspecting a specific pharma batch.\n"
        "Answer questions concisely; reference the shift note, extracted events, deviations, and RCA.\n"
        "You can quote the note in German but explain in English unless the user writes in German, "
        "in which case you may answer in German.\n\n"
        f"Batch context:\n{json.dumps(meta, default=str, ensure_ascii=False, indent=2)}\n\n"
        f"Shift note (German, verbatim):\n{note or '(empty)'}\n\n"
        f"Extracted events:\n{json.dumps(analysis.get('extracted_events', []), ensure_ascii=False, indent=2)}\n\n"
        f"Numeric deviations vs Golden Batch baseline:\n{json.dumps(analysis.get('deviations', []), indent=2)}\n\n"
        f"Generated RCA hypothesis:\n{json.dumps(analysis.get('rca', {}), ensure_ascii=False, indent=2)}\n"
    )
