# Batch Record Copilot

Hackathon Challenge B prototype: structures German shift notes, aligns them with sensor timeseries, and generates RCA hypotheses for anomalous batches.

Stack: FastAPI + LangChain/LangGraph + aiosqlite (backend) and Next.js 14 + Tailwind + Recharts (frontend). LLM is switchable between local Ollama and OpenRouter from the Settings modal — no code change required.

## Backend

```
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
python run.py
# http://localhost:8000/api/health
```

Requires Ollama running locally with `llama3.2` pulled (`ollama pull llama3.2`). OpenRouter is optional — paste a key in the UI to switch.

## Frontend

```
cd frontend
npm install
npm run dev
# http://localhost:3000
```

## Data

CSVs are read in place from the workshop folder:
`workshop-bix-main/challenges/challenge b/caseB_{batches,events,notes,timeseries}.csv`.
Backend path is hardcoded in `backend/app/config.py`.
