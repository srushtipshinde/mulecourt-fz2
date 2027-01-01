# MuleCourt FZ-2 Python Backend

Standalone Python backend implementing the full MuleCourt engine:
- `mulecourt_engine/dataset.py` — Core 16-account narrative graph, 180-account time-split scenario generator, and Organizer CSV/JSON loader.
- `mulecourt_engine/prosecutor.py` — Behavioural/graph rules + L2-regularized logistic classifier trained on the time-split window with Shapley attributions.
- `mulecourt_engine/defence.py` — Money-level Unexplained Share (`U`), 6 honest profile 3-axis tests, and Anti-Spoof Camouflage Guards.
- `mulecourt_engine/tracer.py` — Tri-Accounting Certain Range (FIFO/Pro-Rata/LIFO) + bounded recursive upstream/downstream tracer + cross-bank data gaps.
- `mulecourt_engine/bench.py` — Bench Verdict, Counterfactual "One Question", Precision Freeze Planner, Time-Split Ablation Benchmarks, and GraphML export.

## Run (Zero External Dependencies)
```powershell
python server.py
```
Starts REST JSON API at `http://127.0.0.1:8000`.

> **Prototype limitation (C08):** Server state is shared in memory across all visitors and there is **no authentication**. Request bodies are capped at 5 MB (`413`). Do not host with real personal or banking data.

## Run Tests
```powershell
python -m unittest discover -s tests -v
```

## Optional FastAPI Mode
```powershell
pip install -r requirements.txt
uvicorn app_fastapi:app --reload --port 8000
```
