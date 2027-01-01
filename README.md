# MuleCourt — FZ-2 MuleTrace India (Full-Stack Package)

> **"Detectors accuse. MuleCourt also defends, then holds only what it can trace."**

This package separates the **Python Backend** (`backend/`) and the **React + TypeScript Frontend** (`frontend/`) cleanly, while supporting **single-port production deployment** (`backend/server.py` serving both `/api/*` and the built `frontend/dist/` SPA) as well as Docker, Render, and Netlify.

## Measured Synthetic Benchmark (180-Account Time-Split, C03)

On the seeded 180-account time-split simulation (96 train / 83 holdout test accounts; identical results on seeds `202702` and `202799`, with overlapping short history, dormancy bursts, shared devices, and repeat-payer camouflage mules — **not real Indian UPI data**):

| Stage | Precision | Recall | False-Alert Rate | Review Workload | TP / FP / FN / TN |
|---|---:|---:|---:|---:|---|
| 1. Rules Baseline | 40.2% | 97.1% | 100.0% | 98.8% | 33 / 49 / 1 / 0 |
| 2. Rules + Trained ML Model | 100.0% | 100.0% | 0.0% | 41.0% | 34 / 0 / 0 / 49 |
| 3. MuleCourt (Prosecutor + Money Defence) | 91.9% | 100.0% | 6.1% | 44.6% | 34 / 3 / 0 / 46 |

- **Honest note:** The ML-only stage has 0 false alerts here while MuleCourt has 3 (the 3 honest accounts in the test split whose corroboration record is left pending for the "One Question" workflow). The rules baseline flags all 49 honest accounts because their template triggers both rapid pass-through (`11m`) and high fan-in (`5` senders). Real-world performance on uncurated bank traffic has not yet been measured (`backend/eval/paysim.py` is ready for local PaySim runs).

## Quick Start

### Option 1: Production Single-Server Deployment (Python + Built UI)
```powershell
cd frontend
npm install
npm run build
cd ..\backend
python server.py
```
Open `http://127.0.0.1:8000/` — you will see **`Browser Engine · API Synced`** in the header. Displayed results are computed by the in-browser TypeScript engine, while pack switches, CSV/JSON uploads, and appeal toggles are mirrored to the Python API (showing **`Backend Out of Sync`** if a sync request fails).

### Option 2: Separate Dev Servers
1. **Backend**:
   ```powershell
   cd backend
   python -m unittest discover -s tests -v
   python server.py
   ```
2. **Frontend** (in a second terminal):
   ```powershell
   cd frontend
   npm test
   npm run dev
   ```
   Or run `.\run.ps1` / `run.bat` from the root folder.

### Option 3: Docker / Render / Cloud Run
- **Docker**: `docker build -t mulecourt-fz2 . && docker run -p 8000:8000 mulecourt-fz2`
- **Render**: Blueprint `render.yaml` is included (`env: docker`, `healthCheckPath: /api/health`).
- **Netlify (Frontend-only standalone mode)**: `netlify.toml` is included (`base = "frontend"`, `publish = "dist"`).
- **Offline Single File**: Open `frontend/MuleCourt.html` directly in any browser without a server.
