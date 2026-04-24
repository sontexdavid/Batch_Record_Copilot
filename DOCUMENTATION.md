# Batch Record Copilot — Technische Dokumentation

> Hackathon Challenge B (Pharma / Biotech): Ein LLM-gestützter Copilot, der deutsche Freitext-Schichtnotizen mit Sensor-Zeitreihen aus Batch-Records korreliert, Abweichungen gegenüber einer *Golden Batch* quantifiziert und für anomale Batches eine Root-Cause-Analyse-Hypothese generiert.

---

## Inhaltsverzeichnis

1. [Projektüberblick](#1-projektüberblick)
2. [Problemstellung & Lösungsansatz](#2-problemstellung--lösungsansatz)
3. [Architektur (High-Level)](#3-architektur-high-level)
4. [Datenquellen & Datenmodell](#4-datenquellen--datenmodell)
5. [Backend im Detail](#5-backend-im-detail)
6. [LangGraph-Pipeline](#6-langgraph-pipeline)
7. [LLM-Provider-Abstraktion](#7-llm-provider-abstraktion)
8. [Deviation Engine (Golden Baseline)](#8-deviation-engine-golden-baseline)
9. [Persistenz & Caching](#9-persistenz--caching)
10. [REST-API](#10-rest-api)
11. [Chat-Streaming via SSE](#11-chat-streaming-via-sse)
12. [Frontend im Detail](#12-frontend-im-detail)
13. [End-to-End Datenfluss](#13-end-to-end-datenfluss)
14. [Setup & Betrieb](#14-setup--betrieb)
15. [Verifikation & Demo-Szenarien](#15-verifikation--demo-szenarien)
16. [Technologie-Stack](#16-technologie-stack)
17. [Design-Entscheidungen & Trade-offs](#17-design-entscheidungen--trade-offs)
18. [Erweiterungsmöglichkeiten](#18-erweiterungsmöglichkeiten)

---

## 1. Projektüberblick

In der pharmazeutischen und biotechnologischen Produktion wird jeder Batch durch zwei parallele Informationsströme dokumentiert:

- **Strukturierte Sensor-Zeitreihen** (`temp_C`, `pressure_bar`, `pH`, `agitator_rpm`, `feed_A_Lph`, `feed_B_Lph`) mit ca. 140 Messpunkten pro Batch, aufgeteilt in Prozessphasen (`Charge`, `HeatUp`, `React`, `Hold`, `CoolDown`, `Transfer`, `CIP`).
- **Unstrukturierte deutschsprachige Schichtnotizen** der Operator-Crews (z. B. *„Rührer-Sollwert auffällig hoch; korrigiert; Reglerparameter geprüft."*).

Wenn ein Batch aus der Spezifikation läuft, korrelieren Untersucher:innen beide Modalitäten heute **manuell**. Das dauert lang, ist fehleranfällig, und das implizite Wissen erfahrener Operator:innen ist schwer reproduzierbar.

**Der Copilot übernimmt diese Korrelation automatisch:**
1. Er strukturiert die deutschen Notizen in typisierte Events (Kategorie, Severity, betroffene Einheit, Phase).
2. Er vergleicht die Sensor-Zeitreihen gegen eine *Golden Baseline* (Mittelwert ± Standardabweichung über alle nicht-anomalen Batches, pro Phase) und flaggt statistisch auffällige Abweichungen.
3. Er generiert für anomale Batches eine **Root-Cause-Hypothese** mit Evidenz und offenen Fragen.
4. Er bietet einen **kontextuellen Chat**, in dem Untersucher:innen zu dem konkreten Batch nachfassen können — die Antworten streamen Token für Token.

**Benutzer-Erfahrung:** Sidebar mit 130 Batches (31 davon anomal, mit Warndreieck markiert) → Klick auf einen Batch öffnet ein Dashboard mit Multi-Sensor-Chart, deutscher Originalnotiz, extrahierten Events, numerischen Abweichungen, RCA-Panel und Chatbox.

---

## 2. Problemstellung & Lösungsansatz

### Challenge-Spezifikation
| Eingabe | Verarbeitung | Ausgabe |
|---|---|---|
| `caseB_batches.csv` — 130 Batches mit Metadaten | Golden Baseline aus nicht-anomalen Batches berechnen | Extrahierte Events (strukturiert) |
| `caseB_notes.csv` — deutsche Freitext-Notiz pro Batch | LLM-Extraktion der Events aus Notiz | Numerische Deviations (z-Scores) |
| `caseB_events.csv` — sporadisches Event-Log | Z-Score-Vergleich der Sensoren gegen Baseline | RCA-Hypothese mit Evidenz |
| `caseB_timeseries.csv` — 18 199 Zeitreihen-Punkte | LangGraph-Pipeline orchestriert die Schritte | Interaktiver Chat zum Batch |

### Drei Hebel, die den Copilot überhaupt tragfähig machen

1. **English-first Prompting auf deutschem Text.** Die System-Prompts sind auf Englisch, behalten aber den deutschen Originaltext in `text_source` und produzieren eine englische Zusammenfassung in `summary_en`. Das hält kleine lokale Modelle (`llama3.2`) bei der Struktur-Disziplin, ohne den Originalwortlaut zu verlieren.
2. **Numerik + LLM in getrennten Schritten.** Die Deviation-Berechnung ist reine Pandas-Arithmetik (deterministisch, schnell, beweisbar korrekt). Das LLM wird nur für das gebraucht, was es wirklich gut kann: Struktur aus Freitext, und Hypothesenformulierung. Halluzinationen über Zahlen werden so minimiert.
3. **Provider-Abstraktion mit Hot-Swap.** Ollama (lokal, kostenlos, offline) und OpenRouter (Cloud, stärkere Modelle) hinter einem gemeinsamen Interface. Wechsel erfolgt zur Laufzeit per Settings-Modal — kein Restart, kein Code-Change.

---

## 3. Architektur (High-Level)

```
 +---------------------+          +----------------------------------------+
 |      Browser        |          |      Backend (FastAPI, Port 8000)      |
 |                     |          |                                        |
 |   Next.js 14 App    |  REST    |   +-----------+    +----------------+  |
 |   React + Tailwind  | <------> |   |  Routers  |--->|   LangGraph    |  |
 |                     |   SSE    |   +-----------+    |   Pipeline     |  |
 +---------------------+          |         |          +----------------+  |
                                  |         |                   |          |
                                  |         v                   v          |
                                  |   +-----------+    +----------------+  |
                                  |   |  SQLite   |    |   Deviation    |  |
                                  |   |  app.db   |    |   Engine       |  |
                                  |   +-----------+    +----------------+  |
                                  |                            |           |
                                  |                            v           |
                                  |                    +----------------+  |
                                  |                    |  Data Loader   |  |
                                  |                    |   (Pandas)     |  |
                                  |                    +----------------+  |
                                  +---------|-----------------|------------+
                                            |                 |
                                  +---------v--------+   +----v---------------------+
                                  |  LLM Backends    |   |  CSVs (read-only)        |
                                  |                  |   |                          |
                                  |  * Ollama        |   |  * caseB_batches.csv     |
                                  |    (llama3.2)    |   |  * caseB_notes.csv       |
                                  |  * OpenRouter    |   |  * caseB_events.csv      |
                                  |    (OpenAI API)  |   |  * caseB_timeseries.csv  |
                                  +------------------+   +--------------------------+
```

**Port-Layout:**
- `:3000` → Next.js Dev-Server (Frontend)
- `:8000` → FastAPI (Backend, erlaubt CORS nur für `http://localhost:3000`)
- `:11434` → Ollama (lokal)

---

## 4. Datenquellen & Datenmodell

Die CSVs werden **nicht kopiert**, sondern aus dem Workshop-Ordner gelesen:

```
/Users/davidgall/Documents/HS Mainz/1. Semester/Innovation & IT/Hackathon/
└── workshop-bix-main/challenges/challenge b/
    ├── caseB_batches.csv     # 130 Zeilen (1 pro Batch)
    ├── caseB_notes.csv       # 130 Zeilen (1 Notiz pro Batch)
    ├── caseB_events.csv      # sporadisches, schwaches Event-Log
    └── caseB_timeseries.csv  # 18 199 Sensor-Messpunkte
```

### Beziehungen zwischen den Tabellen

```
          +-----------+
          |  BATCHES  |   (130 Zeilen, PK = batch_id)
          +-----------+
            |   |    |
            |   |    +---- 1:1 ----> NOTES        (1 deutsche Notiz pro Batch)
            |   |
            |   +---------- 1:n ----> EVENTS      (sporadisch, oft leer)
            |
            +-------------- 1:n ----> TIMESERIES  (~140 Messpunkte pro Batch)
```

### Spalten pro Tabelle

**BATCHES**
| Spalte | Typ | Beschreibung |
|---|---|---|
| `batch_id` (PK) | string | Eindeutige Kennung, z. B. `B_B005` |
| `product_id` | string | Produkt-Code |
| `recipe_version` | string | Rezept-Version |
| `operator_shift` | string | Früh / Spät / Nacht |
| `start_time` | datetime | Beginn des Batches |
| `duration_h` | float | Dauer in Stunden |
| `is_anomalous` | int (0/1) | 1 = Batch ist anomal |
| `anomaly_type` | string \| null | z. B. `rpm_high`, `feed_interrupt` |
| `root_cause_label` | string \| null | **Nur zur manuellen Verifikation — wird nicht vom Copilot gelesen** |
| `quality_pass` | int (0/1) | QC bestanden? |
| `yield_kg` | float | Ausbeute |

**NOTES**
| Spalte | Typ | Beschreibung |
|---|---|---|
| `batch_id` (FK) | string | Referenz auf BATCHES |
| `note_de` | text | Deutsche Freitext-Notiz |

**EVENTS**
| Spalte | Typ | Beschreibung |
|---|---|---|
| `batch_id` (FK) | string | Referenz auf BATCHES |
| `event_time` | datetime | Zeitstempel |
| `actor_role` | string | z. B. `operator`, `engineer` |
| `event_category` | string | Kategorie |
| `event_text` | text | Freitext |

**TIMESERIES**
| Spalte | Typ | Beschreibung |
|---|---|---|
| `batch_id` (FK) | string | Referenz auf BATCHES |
| `timestamp` | datetime | Zeitpunkt der Messung |
| `t_pct` | float (0..1) | Fortschritt im Batch |
| `phase` | string | `Charge`, `HeatUp`, `React`, `Hold`, `CoolDown`, `Transfer`, `CIP` |
| `temp_C` | float | Temperatur |
| `pressure_bar` | float | Druck |
| `pH` | float | pH-Wert |
| `agitator_rpm` | float | Rührer-Drehzahl |
| `feed_A_Lph` | float | Zulauf A |
| `feed_B_Lph` | float | Zulauf B |

Die Spalte `root_cause_label` wird vom Copilot **nicht gelesen**. Sie dient nur der manuellen Verifikation der generierten RCA-Hypothesen.

---

## 5. Backend im Detail

### Ordnerstruktur

```
backend/
├── requirements.txt
├── run.py                      # uvicorn-Launcher, Port 8000, --reload
└── app/
    ├── main.py                 # FastAPI-App, Lifespan, CORS, Router-Wiring
    ├── config.py               # Pfade, OLLAMA_BASE_URL, OPENROUTER_BASE_URL, Defaults
    ├── routers/
    │   ├── health.py           # GET /api/health
    │   ├── batches.py          # GET /api/batches, /{id}, /{id}/analysis
    │   ├── chat.py             # POST /api/chat (SSE-Streaming)
    │   └── settings.py         # GET/PUT /api/settings
    ├── services/
    │   ├── data_loader.py      # Pandas-Singletons + Golden Baseline
    │   ├── database.py         # aiosqlite (async) — settings, batch_analysis, chat_messages
    │   ├── llm_provider.py     # Factory Ollama | OpenRouter + JSON-Parser
    │   ├── deviations.py       # Z-Score vs. Golden Baseline pro Phase
    │   ├── graph.py            # LangGraph StateGraph mit 5 Nodes
    │   └── analysis_service.py # Cache-Lookup + Graph-Invocation
    ├── models/schemas.py       # Pydantic-Response-Modelle
    └── utils/prompts.py        # System-Prompts (Englisch) + User-Prompt-Builder
```

### FastAPI-Lifecycle (Startup → Runtime → Shutdown)

```
  uvicorn                     FastAPI.lifespan
     |                              |
     | -- startup ----------------> |
     |                              | init_db()  ---> SQLite: CREATE TABLEs + seed settings
     |                              |
     |                              | load_all() ---> DataLoader: 4 CSVs in Pandas
     |                              |                   |
     |                              |                   +-> compute_golden_baseline()
     |                              |                       (mean/std pro Phase+Sensor)
     |                              |
     | <-- "backend ready" -------- |
     |
     | ============== SERVER LÄUFT — Requests werden geroutet ==============
     |
     | -- shutdown ---------------> |
     |                              | (Ressourcen freigeben)
```

Die Pandas-DataFrames liegen als Modul-Globals in `data_loader.py` — einmalig beim Startup geladen, ab dann reiner Memory-Lookup pro Request (wichtig, weil 18 k Zeilen sonst mehrfach gelesen würden).

### Wichtige Implementierungsdetails

- `_safe()` in `data_loader.py` unwrapped `numpy.int64` / `numpy.float64` via `.item()` — ohne diesen Unwrap serialisiert Pydantic die Metadaten nicht.
- `pd.to_datetime(..., format="ISO8601")` ist nötig, weil manche Timestamps Mikrosekunden enthalten und manche nicht.
- Die tatsächlichen Phasen im CSV sind `Charge, HeatUp, React, Hold, CoolDown, Transfer, CIP` — das Mapping `CATEGORY_TO_PHASE_HINT` wurde entsprechend angepasst.

---

## 6. LangGraph-Pipeline

Die Analyse eines Batches ist ein **5-Node-Graph**. Er ist als `StateGraph` modelliert, damit spätere Verzweigungen (z. B. Phasen-spezifische RCA-Strategien) sauber ergänzbar sind.

### Ablauf (linear, von oben nach unten)

```
 Batch ausgewählt
       |
       v
 +--------------------------------------+
 |   INITIAL STATE                      |
 |   batch_meta, note, raw_events,      |
 |   phase_windows, settings            |
 +--------------------------------------+
       |
       v
 +==============================================+
 ||              LangGraph StateGraph          ||
 ||                                            ||
 ||  [1] node_extract_events                   ||   <-- LLM, JSON-Mode
 ||           |                                ||
 ||           v                                ||
 ||  [2] node_align_with_timeseries            ||   <-- Pure Python
 ||           |                                ||
 ||           v                                ||
 ||  [3] node_compute_deviations               ||   <-- Pandas Z-Score
 ||           |                                ||
 ||           v                                ||
 ||  [4] node_generate_rca                     ||   <-- LLM, JSON-Mode
 ||           |                                ||
 ||           v                                ||
 ||  [5] node_format_output                    ||   <-- Persist to SQLite
 ||                                            ||
 +==============================================+
       |
       v
  AnalysisPayload als JSON
```

**Farbcodierung (semantisch):**
- Nodes 1, 4 → LLM-Aufrufe (teuer, nicht-deterministisch)
- Nodes 2, 3 → reine Python-Arithmetik (deterministisch, schnell)
- Node 5 → Persistenz (SQLite-Write)

### State-Typ

```python
class GraphState(TypedDict, total=False):
    batch_id: str
    settings: dict            # Provider + Modell-Config (zur Laufzeit)
    batch_meta: dict          # Metadaten aus BATCHES
    note: str                 # deutsche Schichtnotiz
    raw_events: list[dict]    # aus EVENTS (sparsam)
    phase_windows: list[dict] # aus TIMESERIES abgeleitet
    extracted_events: list    # Output Node 1
    aligned_events: list      # Output Node 2 (+ phase, + t_pct_estimate)
    deviations: list          # Output Node 3
    rca: dict                 # Output Node 4
    final: dict               # Output Node 5 (persistiert)
```

### Node 1 — `node_extract_events` (LLM, JSON-Mode)

**Ziel:** Aus der deutschen Notiz typisierte Events extrahieren.

**Kategorien:** `Agitator | Pressure | pH | Feed | Temperature | Probe | Filter | Maintenance | Other`

**Prompt-Strategie:**
- System-Prompt auf Englisch (zwingt das Modell in einen disziplinierten Output-Modus).
- `text_source` behält den deutschen Originalwortlaut (für Nachvollziehbarkeit).
- `summary_en` ist die englische Zusammenfassung (einheitliche Sprache für RCA-Prompt downstream).
- **Early-Exit:** Enthält die Notiz `"ohne besondere Vorkommnisse"`, wird gar kein LLM-Aufruf gemacht — das spart ca. 70 % der Batches.

**JSON-Mode:**
- Ollama: `format="json"` erzwingt JSON-Output auf der Modell-Ebene.
- OpenRouter/OpenAI: `response_format={"type": "json_object"}`.
- Zusätzlich: Code-Fence-tolerant-Parser mit Regex-Fallback für Modelle, die Markdown-Zäune zusätzlich mitliefern.

### Node 2 — `node_align_with_timeseries` (Pure Python)

Weist jedem Event eine Phase und einen Progress-Anteil (`t_pct_estimate` ∈ [0..1]) zu.

**Strategie:**
1. Gibt es einen Timestamp im `raw_events`-Log? → Welche Phase war zu diesem Zeitpunkt aktiv?
2. Fallback: Mapping Kategorie → typische Phase (z. B. `Agitator` → `React`, weil der Rührer meist in der Reaktionsphase problematisch wird).

### Node 3 — `node_compute_deviations` (Pandas)

Delegiert an `services/deviations.py`. Siehe [Abschnitt 8](#8-deviation-engine-golden-baseline).

### Node 4 — `node_generate_rca` (LLM, JSON-Mode)

**Eingabe:** `batch_meta`, `aligned_events`, `deviations`.

**Output-Schema:**
```json
{
  "hypothesis": "string — concrete, references sensors by name",
  "confidence": "low | medium | high",
  "supporting_evidence": ["string", "..."],
  "open_questions": ["string", "..."]
}
```

**Early-Exit:** Gibt es keine Events, keine Abweichungen und ist `is_anomalous=0` → kein LLM-Aufruf, es wird eine vorgefertigte *"Batch läuft nominal"*-Hypothese zurückgegeben.

### Node 5 — `node_format_output` (Pure Python)

Konstruiert das finale `AnalysisPayload`, schreibt es in die `batch_analysis`-Tabelle (Cache). Der `provider`- und `model`-String werden mit abgelegt, damit später sichtbar ist, welches Modell ein Ergebnis erzeugt hat.

---

## 7. LLM-Provider-Abstraktion

Ein einziger Factory-Call entscheidet zur Laufzeit, welches Backend genutzt wird.

### Entscheidungsbaum

```
  build_chat_model(settings, streaming, json_mode)
                     |
                     v
            settings.provider?
            /                \
           /                  \
     "ollama"              "openrouter"
         |                      |
         v                      v
 +------------------+    API-Key vorhanden?
 |   ChatOllama     |    /           \
 |   base_url =     |   nein          ja
 |   localhost:11434|    |             |
 |   temperature=0.1|    v             v
 +------------------+  RuntimeError  streaming?
         |                             |
    json_mode?                  json_mode?
      /     \                    /      \
    yes      no                yes       no
     |        |                 |         |
     v        v                 v         v
  +format    (plain)      +response_   (plain
  ="json"                  format=     streaming)
                           json_object
                     +-------------------------+
                     |       ChatOpenAI        |
                     | base_url = openrouter   |
                     |   .ai/api/v1            |
                     +-------------------------+
```

**Warum das trägt:**

- OpenRouter ist **OpenAI-kompatibel**, d. h. `ChatOpenAI` von LangChain spricht direkt mit `https://openrouter.ai/api/v1` — kein eigener Client nötig.
- Beide Modell-Typen erben von `BaseChatModel`, also funktionieren `ainvoke()`, `astream()`, Message-Protokoll identisch downstream. Der Graph und der Chat-Router wissen **nicht**, welches Backend gerade aktiv ist.
- Switch erfolgt über `PUT /api/settings` → nächster `build_chat_model()`-Call liest die neue Config aus der SQLite.

**JSON-Parser-Robustheit:** `ainvoke_json()` hat einen Retry-Pfad: scheitert das erste Parsing, wird der System-Prompt um die Instruktion *"You MUST respond with ONLY a valid JSON object, no prose"* ergänzt und nochmal versucht. Das fängt die Fälle ab, in denen kleine Modelle doch Prosa drumrum schreiben.

---

## 8. Deviation Engine (Golden Baseline)

### Berechnung der Baseline (einmalig beim Startup)

```
  TIMESERIES DataFrame (18 199 Zeilen)
            |
            v
   Filter: is_anomalous = 0                       <-- JOIN mit BATCHES
            |
            v
   Group by (phase, sensor)
            |
            v
   mean, std pro Phase x Sensor
            |
            v
   Baseline-Dict:
       phase -> sensor -> { mean, std }
```

Die Baseline ist ein zweistufiges Dict:
```python
baseline["React"]["agitator_rpm"] = {"mean": 220.4, "std": 3.1}
```

### Detektion pro Batch

```
  compute_deviations(batch_id)
            |
            v
  Lade Batch-Zeitreihe
            |
            v
  Group by phase
            |
            v
  Fuer jeden Sensor pro Phase:
            |
            v
     batch_mean = series.mean()
            |
            v
     z = (batch_mean - golden_mean) / golden_std
            |
            v
     |z| >= DEVIATION_Z_THRESHOLD (2.0)?
           /              \
         nein              ja
          |                 |
          v                 v
    (ueberspringen)   Deviation emittieren:
                      { phase, sensor,
                        batch_mean, golden_mean,
                        z_score, direction }
                            |
                            v
                      Sortieren nach |z_score|
                      absteigend
                            |
                            v
                      list[Deviation]
```

Der Schwellwert `DEVIATION_Z_THRESHOLD=2.0` ist bewusst konservativ. Für `B_B005` kommt `agitator_rpm` mit z ≈ +3σ in zwei Phasen (`Hold`, `React`) raus — beides wird geflaggt. Für `B_B001` (nominaler Batch) bleibt die Liste leer.

---

## 9. Persistenz & Caching

Drei SQLite-Tabellen, alle über `aiosqlite` (async), damit sie FastAPIs Event-Loop nicht blockieren.

```sql
-- Singleton-Zeile (id=1) mit Provider-Config
CREATE TABLE settings (
    id INTEGER PRIMARY KEY CHECK (id=1),
    provider TEXT NOT NULL DEFAULT 'ollama',
    ollama_model TEXT NOT NULL DEFAULT 'llama3.2:latest',
    openrouter_model TEXT NOT NULL DEFAULT 'openai/gpt-4o-mini',
    openrouter_api_key TEXT,
    updated_at TEXT NOT NULL
);

-- Cache pro Batch — wird beim ersten Analyse-Request befüllt
CREATE TABLE batch_analysis (
    batch_id TEXT PRIMARY KEY,
    payload_json TEXT NOT NULL,
    provider TEXT NOT NULL,
    model TEXT NOT NULL,
    created_at TEXT NOT NULL
);

-- Chat-History pro Batch (nicht zum Frontend zurückgespielt in dieser Version)
CREATE TABLE chat_messages (
    id TEXT PRIMARY KEY,
    batch_id TEXT NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL
);
```

### Cache-Verhalten

```
  GET /api/batches/{id}/analysis
            |
            v
        force=true?
         /        \
       ja          nein
        |           |
        v           v
  clear_analysis   get_cached_analysis(id)
        |           |
        |           v
        |      Cache-Hit?
        |       /       \
        |     ja         nein
        |      |           |
        |      v           v
        |  return        run_analysis(id)   <-- LangGraph-Pipeline
        |  (cached=true)      |
        |                     v
        |              save_analysis()
        |                     |
        v                     v
        +---->  return (cached=false)
```

- Der `Re-run analysis`-Button im Frontend setzt `force=true`.
- Provider-Wechsel invalidiert den Cache **nicht automatisch** — der User muss manuell rerunnen. Bewusste Vereinfachung: der Cache speichert `provider` + `model`, also ist nachvollziehbar, womit ein Ergebnis erzeugt wurde.
- Der API-Key wird im Frontend **nie zurückgegeben**. Das `Settings`-Endpoint liefert nur `has_openrouter_key: bool`.

---

## 10. REST-API

Alle Endpoints unter dem Präfix `/api`. Alle Responses sind JSON.

| Methode | Pfad | Beschreibung | Response-Typ |
|---|---|---|---|
| `GET`  | `/api/health` | Health-Check | `{status: "ok"}` |
| `GET`  | `/api/batches` | Liste aller Batches mit Metadaten | `{batches: BatchSummary[]}` |
| `GET`  | `/api/batches/{id}` | Batch-Detail: Metadaten + Notiz + raw_events + Zeitreihe + Phasen | `BatchDetail` |
| `GET`  | `/api/batches/{id}/analysis?force=false` | LangGraph-Analyse (aus Cache oder frisch berechnet) | `AnalysisPayload` |
| `POST` | `/api/chat` | Batch-kontextueller Chat, SSE-Stream | `text/event-stream` |
| `GET`  | `/api/settings` | Aktuelle Provider-Config (ohne Key) | `Settings` |
| `PUT`  | `/api/settings` | Provider / Modell / Key ändern | `Settings` |

### Beispiel: `GET /api/batches/B_B005/analysis`

```json
{
  "batch_id": "B_B005",
  "extracted_events": [
    {
      "text_source": "Rührer-Sollwert auffällig hoch; korrigiert; Reglerparameter geprüft",
      "category": "Agitator",
      "severity": "high",
      "affected_unit": "agitator",
      "summary_en": "Agitator setpoint observed unusually high; corrected and controller parameters verified",
      "phase": "React",
      "t_pct_estimate": 0.45
    }
  ],
  "deviations": [
    {
      "phase": "React",
      "sensor": "agitator_rpm",
      "batch_mean": 230.1,
      "golden_mean": 220.4,
      "golden_std": 3.1,
      "z_score": 3.13,
      "direction": "high"
    }
  ],
  "rca": {
    "hypothesis": "Controller setpoint error on the agitator loop, likely caused by incorrect regulator parameters applied at phase transition into React.",
    "confidence": "medium",
    "supporting_evidence": [
      "agitator_rpm in React at +3.13σ vs golden baseline",
      "shift note explicitly references corrected setpoint and verified regulator parameters"
    ],
    "open_questions": [
      "Was the setpoint correction logged with a timestamp?",
      "Did the deviation impact product quality downstream?"
    ]
  },
  "provider": "ollama",
  "model": "llama3.2:latest",
  "created_at": "2026-04-23T10:12:45.123+00:00",
  "cached": false
}
```

---

## 11. Chat-Streaming via SSE

Der Chat-Endpoint ist der einzige Endpoint mit echter Streaming-Semantik. Er **umgeht den LangGraph bewusst** und ruft das LLM direkt per `astream()` auf — Token werden frame-weise als Server-Sent-Events rausgeschickt.

### Ablauf eines Chat-Requests

```
  Frontend             POST /api/chat          Batch-          LLM            SQLite
 (useBatchChat)                               Kontext
     |                      |                    |              |               |
     | ---{batch_id,        |                    |              |               |
     |    messages}-------> |                    |              |               |
     |                      | --get_batch_meta-->|              |               |
     |                      | --get_cached       |              |               |
     |                      |   _analysis------->|              |               |
     |                      | <------------------|              |               |
     |                      |                                    |               |
     |                      | -- System-Prompt + Kontext ------> |               |
     |                      |    model.astream([                 |               |
     |                      |      SystemMessage, ...history])   |               |
     |                      |                                    |               |
     |                      | <---- chunk 1 ("Der") -----------  |               |
     | <--- data: {"content":"Der"}\n\n                          |               |
     |                      |                                    |               |
     |                      | <---- chunk 2 (" Rührer") -------- |               |
     | <--- data: {"content":" Rührer"}\n\n                      |               |
     |                      |                                    |               |
     |                      | <---- chunk N (...) -------------- |               |
     | <--- data: {"content":"..."}\n\n                          |               |
     |                      |                                    |               |
     |                      | <---- STREAM ENDE --------------   |               |
     | <--- data: [DONE]\n\n                                     |               |
     |                      |                                                    |
     |                      | -- save_chat_message(user + assistant) ----------> |
```

### SSE-Frame-Protokoll

```
data: {"content": "Der"}\n\n
data: {"content": " Rührer"}\n\n
data: {"content": " lief"}\n\n
...
data: [DONE]\n\n
```

Fehler werden als `data: {"error": "..."}\n\n` übermittelt. Das **Frontend parst diese Frames manuell** — kein EventSource-API, weil wir POST-Bodies mitgeben müssen.

---

## 12. Frontend im Detail

### Tech-Stack
- **Next.js 14** App Router, TypeScript, Client-Components
- **Tailwind CSS** mit CSS-Variablen für Light/Dark-Mode
- **Recharts** für Zeitreihen-Chart
- **React Markdown** + Rehype Highlight für Chat-Antworten
- **lucide-react** Icons

### Ordnerstruktur

```
frontend/src/
├── app/
│   ├── layout.tsx              # ThemeProvider, dark default
│   ├── page.tsx                # Hauptseite: Sidebar + Dashboard + SettingsModal
│   └── globals.css             # CSS-Variablen für Theming
├── components/
│   ├── BatchSidebar.tsx        # 130 Batches, Anomaly-Icons, Settings-Gear
│   ├── DashboardPane.tsx       # Grid-Layout: Chart + Note + Events + RCA + Chat
│   ├── TimeseriesChart.tsx     # Recharts, 6 Serien + Phasen-ReferenceAreas
│   ├── NoteCard.tsx            # Deutsche Schichtnotiz
│   ├── EventsPanel.tsx         # Extrahierte Events + Deviations
│   ├── RCAPanel.tsx            # Hypothese + Evidenz + offene Fragen
│   ├── ChatBox.tsx             # Message-Liste + Input
│   ├── ChatInput.tsx           # Auto-resizing Textarea
│   ├── MessageBubble.tsx       # User/Assistant-Bubbles mit Streaming-Cursor
│   ├── SettingsModal.tsx       # Provider-Switch + API-Key-Input
│   ├── MarkdownRenderer.tsx    # Markdown mit Syntax-Highlighting
│   └── ThemeProvider.tsx       # Dark-Mode-Context
├── hooks/
│   ├── useBatches.ts           # Fetch alle Batches (einmalig)
│   ├── useBatchAnalysis.ts     # Parallel: Detail + Analysis, mit rerun()
│   ├── useBatchChat.ts         # SSE-State-Machine, Reset bei Batch-Wechsel
│   ├── useSettings.ts          # GET/PUT-Wrapper
│   └── useTheme.ts             # Toggle Dark/Light mit localStorage
└── lib/
    ├── api.ts                  # fetch-Wrapper + SSE-Parser
    └── types.ts                # TypeScript-Typen (Spiegel der Pydantic-Schemas)
```

### Layout

```
 +========== page.tsx (100vh Flex) ======================================+
 |                                                                       |
 | +------------+   +------------------------------------------------+   |
 | | BatchSide- |   |             DashboardPane (flex-1)             |   |
 | |   bar      |   |                                                |   |
 | |   (w-72)   |   | +-----------------------------------------+    |   |
 | |            |   | | Header: Batch-ID + Meta + Re-run-Button |    |   |
 | |  [Icon]    |   | +-----------------------------------------+    |   |
 | |  B_B001    |   |                                                |   |
 | |  [Icon]    |   | +-------------------------+ +----------------+ |   |
 | |  B_B002    |   | |                         | |                | |   |
 | |  [!] B_B005|   | |       Chart             | |   NoteCard     | |   |
 | |  ...       |   | |       (8x4 grid)        | |   (4x4 grid)   | |   |
 | |            |   | |                         | |                | |   |
 | |            |   | +-------------------------+ +----------------+ |   |
 | |            |   |                                                |   |
 | |            |   | +-------------------------+ +----------------+ |   |
 | |            |   | |   EventsPanel           | |   RCAPanel     | |   |
 | |            |   | |   (6x4 grid)            | |   (6x4 grid)   | |   |
 | |            |   | +-------------------------+ +----------------+ |   |
 | |            |   |                                                |   |
 | |            |   | +----------------------------------------------+|   |
 | |            |   | |                  ChatBox                     ||   |
 | |            |   | |                  (12x4 grid)                 ||   |
 | |            |   | +----------------------------------------------+|   |
 | +------------+   +------------------------------------------------+   |
 |                                                                       |
 |  SettingsModal  (Overlay, wenn geoeffnet)                             |
 +=======================================================================+
```

### State-Flow pro Batch-Auswahl

```
  User   BatchSidebar   page.tsx     DashboardPane   useBatchAnalysis   Backend
   |          |             |               |                |             |
   |-Klick--->|             |               |                |             |
   |          |-onSelect--->|               |                |             |
   |          |             |-batchId------>|                |             |
   |          |             |               |-useEffect----->|             |
   |          |             |               |                |-GET detail->|
   |          |             |               |                |-GET analys->|
   |          |             |               |                |  (parallel) |
   |          |             |               |                |<--data------|
   |          |             |               |<-setDetail-----|             |
   |          |             |               |<-setAnalysis---|             |
   |          |             |               |                |             |
   |          |             |               |-Render---------|             |
   |          |             |               | Chart + Note + |             |
   |          |             |               | Events + RCA   |             |
   |          |             |               |                              |
   |          |             |           useBatchChat                       |
   |          |             |               |                              |
   |          |             |            useEffect([batchId])              |
   |          |             |            messages = [] (Reset)             |
```

---

## 13. End-to-End Datenfluss

Das vollständige Bild eines einzelnen User-Klicks auf einen anomalen Batch:

```
  (1) User klickt auf B_B005
                |
                v
  (2) Frontend: GET /api/batches/B_B005
                |
                v
  (3) Backend: get_batch_meta + note + raw_events + timeseries + phase_windows
                |
                v
  (4) Frontend rendert Chart + Note SOFORT (schnell, kein LLM)

                --- parallel dazu ---

  (5) Frontend: GET /api/batches/B_B005/analysis
                |
                v
  (6) Backend: get_cached_analysis("B_B005")
                |
                v
             Cache-Hit?
             /        \
          ja           nein
           |             |
           |             v
           |    (7) run_analysis("B_B005")  ---- LangGraph startet
           |             |
           |             v
           |    [Node 1] node_extract_events
           |             |  -> LLM-Call (JSON-Mode)
           |             v
           |        { events: [...] }
           |             |
           |             v
           |    [Node 2] node_align_with_timeseries
           |             |  -> Timestamp/Category -> Phase
           |             v
           |    [Node 3] node_compute_deviations
           |             |  -> Pandas: Z-Score gegen Golden Baseline
           |             v
           |    [Node 4] node_generate_rca
           |             |  -> LLM-Call (JSON-Mode)
           |             v
           |        { hypothesis, confidence, evidence, open_questions }
           |             |
           |             v
           |    [Node 5] node_format_output
           |             |  -> save_analysis(payload) in SQLite
           |             v
           |    AnalysisPayload
           |             |
           v             v
  (8) Backend antwortet: 200 JSON
                |
                v
  (9) Frontend rendert EventsPanel + RCAPanel

                --- User fragt im Chat nach ---

  (10) User: "Warum war der Rührer auffällig?"
                |
                v
  (11) Frontend: POST /api/chat (SSE)
                |
                v
  (12) Backend: lade Batch-Kontext aus SQLite
                |
                v
  (13) Backend: model.astream([SystemMessage + History])
                |
           +----+----+----+----+----+----+   <-- Token fuer Token
           |    |    |    |    |    |    |
           v    v    v    v    v    v    v
  (14) Frontend erhaelt Chunks, aktualisiert Message live
                |
                v
  (15) "data: [DONE]" -> Stream beendet
                |
                v
  (16) Backend: save_chat_message (user + assistant)
```

---

## 14. Setup & Betrieb

### Voraussetzungen
- Python 3.12 (wegen `langchain-core >= 0.3.17` — Python 3.9 bricht beim Install)
- Node.js 18+
- Ollama lokal installiert und gestartet (`ollama serve`)
- Modell gepullt: `ollama pull llama3.2`

### Backend starten

```bash
cd hackathon/backend
python3.12 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
python run.py
# → http://localhost:8000
```

Beim ersten Start:
- `data/app.db` wird angelegt (SQLite).
- Die 4 CSVs werden eingelesen (Log: `loaded 130 batches, 18199 timeseries points`).
- Die Golden Baseline wird berechnet.

### Frontend starten

```bash
cd hackathon/frontend
npm install
npm run dev
# → http://localhost:3000
```

### Provider umschalten (ohne Restart)
1. Öffne `http://localhost:3000`.
2. Klick auf das Zahnrad-Icon oben rechts in der Sidebar.
3. Dropdown auf `OpenRouter (cloud)`.
4. OpenRouter-Modell eintragen (z. B. `openai/gpt-4o-mini`).
5. API-Key einfügen.
6. `Save` → sofort aktiv. Der nächste Analyse- oder Chat-Request nutzt das neue Backend.

Der grüne Punkt neben *"OpenRouter API key"* zeigt an, dass ein Key gespeichert ist (ohne den Key selbst preiszugeben).

---

## 15. Verifikation & Demo-Szenarien

### Backend-Checks

```bash
# Health
curl -s http://localhost:8000/api/health
# → {"status":"ok"}

# Alle Batches
curl -s http://localhost:8000/api/batches | jq '.batches | length'
# → 130

# Detail B_B001 (nominal)
curl -s http://localhost:8000/api/batches/B_B001 | jq '.timeseries | length'
# → ~47 Punkte

# Analyse B_B005 (agitator-rpm anomal)
curl -s http://localhost:8000/api/batches/B_B005/analysis | jq '.rca.hypothesis'
# → sollte 'agitator_rpm' oder 'controller setpoint' erwähnen

# Chat-Streaming (SSE)
curl -N -X POST http://localhost:8000/api/chat \
  -H "Content-Type: application/json" \
  -d '{"batch_id":"B_B005","messages":[{"role":"user","content":"Warum war der Rührer auffällig?"}]}'
```

### Frontend-Checks
- Sidebar zeigt **130 Batches**, davon **31 mit amberfarbenem Warndreieck**.
- `B_B001` → Notiz *"Batch verlief ohne besondere Vorkommnisse"*, Events-Panel leer, RCA sagt *"no significant deviations"*.
- `B_B005` → Rührer-Notiz, `Agitator`-Event extrahiert, mindestens eine `agitator_rpm`-Deviation, RCA mit Controller-Setpoint-Hypothese.
- `Re-run analysis` → Spinner rotiert, frisches Ergebnis nach wenigen Sekunden.
- Settings → Flip auf OpenRouter mit echtem Key → Chat funktioniert weiter, **kein Code-Change**.

### Ground-Truth-Abgleich
Die CSV `caseB_batches.csv` enthält eine Spalte `root_cause_label`, die **nicht an den Copilot** weitergegeben wird. Für `B_B005` steht dort `controller_setpoint_error` — die LLM-Hypothese sollte diesen Mechanismus semantisch treffen (z. B. *"controller setpoint error, likely caused by incorrect regulator parameters"*).

---

## 16. Technologie-Stack

### Backend
| Layer | Bibliothek | Version |
|---|---|---|
| Web-Framework | FastAPI | 0.115.0 |
| ASGI-Server | uvicorn[standard] | 0.30.6 |
| LLM-Orchestrierung | LangChain | >= 0.3.7 |
| Graph-Workflows | LangGraph | >= 0.2.45 |
| Lokale LLMs | langchain-ollama + Ollama | >= 0.2.0 |
| Cloud-LLMs | langchain-openai (→ OpenRouter) | >= 0.2.8 |
| Async DB | aiosqlite | 0.20.0 |
| Numerik | pandas + numpy | 2.2.3 / >=1.26,<2.0 |
| Validation | Pydantic v2 | 2.9.2 |

### Frontend
| Layer | Bibliothek | Version |
|---|---|---|
| Framework | Next.js | 14.2.35 |
| Sprache | TypeScript | 5.x |
| Styling | Tailwind CSS | 3.x |
| Chart | Recharts | 2.x |
| Markdown | react-markdown + remark-gfm + rehype-highlight | aktuelle |
| Icons | lucide-react | aktuelle |

---

## 17. Design-Entscheidungen & Trade-offs

### Bewusst gewählt
- **LangGraph statt eines monolithischen Prompts.** Der Graph trennt deterministische Arithmetik (Deviations) sauber von LLM-Kreativität (RCA). Halluzinationen über z-Scores sind damit strukturell ausgeschlossen.
- **Pandas-Singletons statt SQL-Store für die CSVs.** 18 k Zeilen passen problemlos in den Speicher, Pandas-Group-Bys sind schneller als SQL-Queries auf SQLite-Indices, und die Read-only-Natur der CSVs rechtfertigt den Cache.
- **English-first Prompting bei deutschem Input.** Kleine Modelle wie `llama3.2` halten englische JSON-Schemata disziplinierter ein. Der deutsche Originaltext bleibt in `text_source` erhalten — Nachvollziehbarkeit > Einsprachigkeit.
- **Chat umgeht LangGraph.** Der Chat-Endpoint ruft `model.astream()` direkt auf. Das vermeidet den Aufwand, LangGraphs Stream-Event-API zu parsen, und hält die SSE-Logik identisch zum Referenz-Backend (AIGenTest).
- **Provider-Abstraktion als erste Zeile.** Der Umschalter *Ollama ↔ OpenRouter* ist keine nachträgliche Erweiterung, sondern Kernarchitektur. Damit kann am Demo-Tag bei Modell-Problemen ad-hoc auf GPT-4o-mini gewechselt werden, ohne eine Zeile Code zu ändern.

### Trade-offs, die offen bleiben
- **Cache wird bei Provider-Wechsel nicht automatisch invalidiert.** Der User muss manuell rerunnen. Bewusst so, weil der Cache `provider` + `model` speichert (also nachvollziehbar), und automatische Invalidierung beim Demo unpraktisch wäre (User klickt durch Batches, wartet dann auf Reanalyse).
- **Keine Auth, keine Multi-User-Trennung.** Single-User-Demo.
- **Kein Chat-Persist-Return ans Frontend.** Chats werden in `chat_messages` geschrieben, aber nicht beim Seitenreload zurückgeladen — jeder Batch-Wechsel startet bei null. Reicht für die Demo; wäre mit einem `GET /api/chat/{batch_id}/messages`-Endpoint schnell nachrüstbar.
- **LLM-JSON-Mode ist nicht bei allen OpenRouter-Modellen zuverlässig.** Der Code-Fence-Parser plus Retry-mit-Strikt-Prompt fängt die meisten Fälle; aber bei exotischen Modellen kann es Edge-Cases geben.
- **Recharts bei 6 Serien auf 2 Y-Achsen an der Lesbarkeitsgrenze.** `feed_B_Lph` ist per Default ausgeblendet; User kann Serien per Klick togglen.

---

## 18. Erweiterungsmöglichkeiten

Wenn der Hackathon mehr Zeit hätte:

1. **Chat-History pro Batch persistent ins UI spielen.** Endpoint + Initialer Fetch in `useBatchChat`.
2. **Citation-Linking im Chat.** Die LLM-Antwort referenziert `[[E1]]` → im Events-Panel leuchtet das entsprechende Event auf.
3. **Phase-Deviations als Chart-Overlay.** Auffällige Phasen als rote `ReferenceArea`, damit visuell sofort klar wird, wo die z-Score-Outlier liegen.
4. **Multi-Batch-Vergleich.** Zwei Batches nebeneinander rendern — Delta zwischen Sensor-Verläufen hervorheben.
5. **Automatische Anomalie-Klassifikation.** Zusätzlicher LangGraph-Node, der aus Events + Deviations eine Kategorie vorschlägt (`rpm_high`, `feed_interrupt`, ...). Nützlich, weil die CSV eine `anomaly_type`-Spalte hat, die sich als Trainings-/Eval-Label nutzen ließe.
6. **Evaluation-Harness.** Alle 31 anomalen Batches mit `root_cause_label` als Ground Truth durchlaufen, LLM-Hypothesen per zweitem LLM-Judge gegen das Label scoren, Precision-Zahl ausgeben.
7. **Streaming der Analyse-Pipeline.** Statt `ainvoke()` den Graph per `astream_events()` rendern — UI zeigt dann in Echtzeit, welcher Node gerade läuft.
8. **PDF-Export des Reports.** Ein Klick → Chart + Events + RCA + Chat als PDF, für die regulatorische Dokumentation.

---

## Anhang: Schlüsseldateien im Überblick

| Datei | Zeilen | Zweck |
|---|---|---|
| `backend/app/main.py` | ~40 | FastAPI-Bootstrap, Lifespan, CORS |
| `backend/app/services/graph.py` | ~210 | LangGraph-Pipeline mit 5 Nodes |
| `backend/app/services/llm_provider.py` | ~95 | Provider-Factory + JSON-Parser |
| `backend/app/services/deviations.py` | ~50 | Z-Score gegen Golden Baseline |
| `backend/app/services/data_loader.py` | ~150 | Pandas-Singletons + Phasen-Windows |
| `backend/app/services/database.py` | ~120 | aiosqlite CRUD |
| `backend/app/routers/chat.py` | ~90 | SSE-Streaming-Chat |
| `backend/app/utils/prompts.py` | ~100 | Englische System-Prompts |
| `frontend/src/app/page.tsx` | ~30 | Top-Level-Layout |
| `frontend/src/components/DashboardPane.tsx` | ~160 | Grid-Layout-Komposition |
| `frontend/src/components/TimeseriesChart.tsx` | ~130 | Recharts-Multi-Series |
| `frontend/src/hooks/useBatchChat.ts` | ~90 | SSE-State-Machine |
| `frontend/src/lib/api.ts` | ~100 | Fetch-Wrapper + SSE-Parser |
