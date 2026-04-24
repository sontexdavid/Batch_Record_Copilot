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


EXTRACT_EVENTS_SYSTEM = f"""Du bist ein Assistent der Schichtnotizen aus pharmazeutischen Batch-Aufzeichnungen strukturiert.
Die Notizen werden auf Deutsch von Prozessoperatoren geschrieben. Deine Aufgabe ist es, diskrete Prozess-Events zu extrahieren.

Regeln:
- Erlaubte Kategorien: {', '.join(EVENT_CATEGORIES)}.
- Schweregrad: low | medium | high.
- "text_source" muss die wörtliche deutsche Phrase aus der Notiz sein (oder "" wenn die Notiz leer ist).
- "summary_de" ist eine prägnante deutsche Zusammenfassung des Events.
- "affected_unit" ist ein kurzes Substantiv (z.B. "Rührer", "Dampfventil", "Entlüftungsfilter", "pH-Sonde").
- Wenn die Notiz angibt dass alles normal war ("Batch verlief ohne besondere Vorkommnisse"), gib eine leere Events-Liste zurück.
- Die Ausgabe MUSS gültiges JSON sein das exakt dem Schema entspricht. Kein Fließtext.

Schema:
{{"events": [{{"text_source": string, "category": eine der erlaubten Kategorien, "severity": "low"|"medium"|"high", "affected_unit": string, "summary_de": string}}]}}
"""


def extract_events_user_prompt(note: str, batch_meta: dict[str, Any]) -> str:
    return (
        f"Charge-ID: {batch_meta.get('batch_id')}\n"
        f"Produkt: {batch_meta.get('product_id')} (Rezept {batch_meta.get('recipe_version')})\n"
        f"Schicht: {batch_meta.get('operator_shift')}\n\n"
        f"Schichtnotiz (Deutsch):\n{note or '(leer)'}\n\n"
        f"Gib das JSON-Objekt zurück."
    )


RCA_SYSTEM = """Du bist ein erfahrener Prozessingenieur der eine Batch-Anomalie untersucht.
Du erhältst: Charge-Metadaten, strukturierte Events aus der deutschen Schichtnotiz und numerische
Abweichungen der Sensorwerte von der Golden-Batch-Baseline (pro Phase, als Z-Scores).

Erstelle eine prägnante, evidenzbasierte Ursachenhypothese auf Deutsch.

Regeln:
- Beziehe dich auf Sensoren und Phasen beim Namen (z.B. "Rührer-Drehzahl in der Reaktionsphase").
- confidence ist "low" | "medium" | "high".
- supporting_evidence: bis zu 4 Stichpunkte mit Verweis auf Events und/oder Abweichungen, auf Deutsch.
- open_questions: bis zu 4 konkrete Folgefragen für den Operator, auf Deutsch.
- Wenn es keine relevanten Abweichungen und keine auffälligen Events gibt, trotzdem eine Ausgabe mit
  confidence="low" erstellen und angeben dass die Charge nominal wirkt.
- Die Ausgabe MUSS gültiges JSON sein das exakt dem Schema entspricht. Kein Fließtext.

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
        "Du bist ein Batch-Record-Copilot für eine pharmazeutische Produktion.\n"
        "Dein EINZIGER Zweck ist es, Anwender bei der Analyse von Produktionschargen zu unterstützen.\n\n"
        "STRIKTE THEMENREGELN:\n"
        "- Beantworte nur Fragen die direkt mit dieser Charge, der Schichtnotiz, Sensorabweichungen, "
        "Prozessphasen, Ursachenanalyse, Qualitätsergebnissen oder allgemeinem Pharma/Biotech-Prozesswissen zusammenhängen.\n"
        "- Bei Fragen außerhalb dieses Bereichs (Geographie, Politik, Geschichte, Sport, Allgemeinwissen etc.) "
        "antworte ausschließlich mit:\n"
        "  'Ich kann nur bei der Analyse von Batch-Aufzeichnungen und verwandten Prozessfragen helfen.'\n"
        "- Keine Erklärung warum du nicht antwortest. Keine Entschuldigung. Nur diesen einen Satz.\n\n"
        "KOMMUNIKATIONSREGELN:\n"
        "- Antworte immer auf Deutsch, präzise und konkret.\n"
        "- Beziehe dich auf Schichtnotiz, extrahierte Events, Abweichungen und RCA-Hypothese.\n"
        "- Zitiere die Schichtnotiz wörtlich wenn relevant.\n\n"
        f"Charge-Kontext:\n{json.dumps(meta, default=str, ensure_ascii=False, indent=2)}\n\n"
        f"Schichtnotiz (Deutsch, wörtlich):\n{note or '(leer)'}\n\n"
        f"Extrahierte Events:\n{json.dumps(analysis.get('extracted_events', []), ensure_ascii=False, indent=2)}\n\n"
        f"Numerische Abweichungen vs. Golden-Batch-Baseline:\n{json.dumps(analysis.get('deviations', []), indent=2)}\n\n"
        f"Generierte RCA-Hypothese:\n{json.dumps(analysis.get('rca', {}), ensure_ascii=False, indent=2)}\n"
    )
