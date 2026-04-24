from pathlib import Path

DATA_DIR = Path(__file__).parent.parent / "data"
DB_PATH = DATA_DIR / "app.db"

WORKSHOP_CSV_DIR = Path(
    "/Users/davidgall/Documents/HS Mainz/1. Semester/Innovation & IT/Hackathon/"
    "workshop-bix-main/challenges/challenge b"
)
CSV_BATCHES = WORKSHOP_CSV_DIR / "caseB_batches.csv"
CSV_EVENTS = WORKSHOP_CSV_DIR / "caseB_events.csv"
CSV_NOTES = WORKSHOP_CSV_DIR / "caseB_notes.csv"
CSV_TIMESERIES = WORKSHOP_CSV_DIR / "caseB_timeseries.csv"

DEFAULT_PROVIDER = "ollama"
OLLAMA_BASE_URL = "http://localhost:11434"
DEFAULT_OLLAMA_MODEL = "llama3.2:latest"
OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1"
DEFAULT_OPENROUTER_MODEL = "openai/gpt-4o-mini"

TIMESERIES_DOWNSAMPLE = 3
DEVIATION_Z_THRESHOLD = 2.0
