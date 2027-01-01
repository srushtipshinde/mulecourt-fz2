# MuleCourt — FZ-2 MuleTrace India

> **"Detectors accuse. MuleCourt also defends, then holds only what it can trace."**

Prototype for **Incursion 2027 · Firewall Zero · FZ-2 (MuleTrace India)**. Detects suspected mule accounts, tests honest explanations at the transaction/money level (`U`), traces complaint-linked money with FIFO/Pro-Rata/LIFO bounds, and recommends **Rs 0** until victim money is traced (all verdicts are risk indicators for human review, never proof of wrongdoing).

## Live Demo
- **Hosted app (Railway, Docker):** https://mulecourt-web-production.up.railway.app (full-stack API + React SPA, `/api/health`)
- **Offline single-file fallback (`v0.1.0-demo`):** https://github.com/srushtipshinde/mulecourt-fz2/releases/tag/v0.1.0-demo (`MuleCourt.html`, runs locally without a server)
- **3-minute walkthrough:** [docs/DEMO.md](docs/DEMO.md)

## Problem

Stolen funds move through layered accounts within minutes. Blanket account freezes can lock legitimate merchants, chit-fund pools, rent collectors, and family pooling accounts alongside suspected mules. MuleCourt pairs a **Prosecutor** with a **Money-Level Defence** and a **Proportional Tracer**, then leaves every final decision to a human analyst.

## Architecture

```mermaid
flowchart LR
  Data["Synthetic demo-16 / scale-180 / CSV or JSON upload"] --> UI["React + Vite Frontend"]
  UI --> TS["Browser TypeScript Engine (src/engine)"]
  UI -. "Mirrored pack, upload, appeal & SQLite decisions" .-> API["Python stdlib API (backend/server.py)"]
  API --> PY["Python Engine (backend/mulecourt_engine)"]
  API --> DB["SQLite (decisions & audit_log)"]
  TS --> Bench["Prosecutor -> Defence (U) -> Tracer -> Bench -> Lien Plan"]
  PY --> Bench
```

- **Browser Engine · API Synced:** displayed results are computed by the in-browser TypeScript engine (kept in parity with Python by `backend/tests/fixtures/scale_parity_snapshot.json`). Pack switches, CSV/JSON uploads, appeal toggles, and human decisions are mirrored to the Python API when connected; the header shows **`Browser Engine · Backend Out of Sync`** if a sync call fails.
- **Standalone offline mode:** `frontend/MuleCourt.html` works with no server (decisions and audit logs are not saved after reload).

## Setup & Quick Start

### Option 1: Single-port server (Python API + Built UI)
```bash
cd frontend
npm ci
npm run build
cd ../backend
python server.py
```
Open `http://127.0.0.1:8000/`. Header badge shows **`Browser Engine · API Synced`**.

Optional environment variables:
- `PORT` (default `8000`), `HOST` (default `127.0.0.1`, or `0.0.0.0` when `PORT` is set)
- `MULECOURT_DB_PATH` (default `backend/data/mulecourt.db`)
- `MULECOURT_CORS_ORIGINS` (comma-separated allowlist; defaults to local `127.0.0.1` / `localhost` ports `5173` and `8000`)
- `MULECOURT_API_TOKEN` (optional; when set, requires `Authorization: Bearer <token>` or `X-API-Key: <token>` on `/api/*` except `/api/health`)
- `MULECOURT_RATE_LIMIT_PER_MIN` (default `120`; sliding 60-second window per IP, `0` disables)

Additional hardening:
- Per-tab `X-Session-Id` isolates visitor pack/appeal state in memory (TTL 1 hour, max 64 sessions; defaults to shared `"default"` when omitted).
- SQLite `audit_log` is SHA-256 hash-chained; verify integrity anytime via `GET /api/audit-log/verify`.

### Option 2: Separate dev servers
```bash
# Terminal 1
cd backend && python server.py

# Terminal 2
cd frontend && npm run dev
```
Or run `.\run.ps1` / `run.bat` on Windows.

### Option 3: Railway / Docker / Render / Netlify / Offline HTML
- **Railway (currently live):** https://mulecourt-web-production.up.railway.app (single-container `Dockerfile` serving API + built SPA; healthcheck `/api/health`; mount a volume at `/app/backend/data` if you want SQLite data to persist across redeploys)
- **Docker:** `docker build -t mulecourt-fz2 . && docker run -p 8000:8000 mulecourt-fz2`
- **Render:** `render.yaml` (`env: docker`, `healthCheckPath: /api/health`)
- **Netlify (frontend only):** `netlify.toml` (`base = "frontend"`, `publish = "dist"`)
- **Offline single file:** open `frontend/MuleCourt.html` (rebuild via `cd frontend && npm run build:html`)

## Tests & Checks

```bash
# Backend (Python stdlib, 17 tests incl. API, SQLite, hash chain, sessions, auth/rate limit, parity, label-shuffle, PaySim adapter)
cd backend && python -m unittest discover -s tests -v

# Frontend (Vitest v5.1.2, 16 tests incl. parity snapshot, plus TypeScript build & offline HTML)
cd frontend && npm test && npm run build:html

# Security audit (frontend)
cd frontend && npm audit   # 0 vulnerabilities as of C09
```

## Measured Results (Synthetic — Not Real UPI Data)

### 1. 180-Account Time-Split Holdout (96 train / 83 test, seeds `202702` & `202799`, C03)
| Stage | Precision | Recall | False-Alert Rate | Review Workload | TP / FP / FN / TN |
|---|---:|---:|---:|---:|---|
| 1. Rules Baseline | 40.2% | 97.1% | 100.0% | 98.8% | 33 / 49 / 1 / 0 |
| 2. Rules + Trained ML Model | 100.0% | 100.0% | 0.0% | 41.0% | 34 / 0 / 0 / 49 |
| 3. MuleCourt (Prosecutor + Money Defence) | 91.9% | 100.0% | 6.1% | 44.6% | 34 / 3 / 0 / 46 |

- On this synthetic pack, ML-only has 0 false alerts while MuleCourt has 3 (the 3 honest test accounts with pending corroboration awaiting the "One Question" check). The rules baseline flags all 49 honest accounts due to their template burst (`11m` turnaround, `5` senders).
- Real external dataset evaluation on **PaySim** (`ealaxi/paysim1`, 5k & 50k reservoir samples) is recorded honestly in [docs/EVALUATION.md](docs/EVALUATION.md): at `0.13%` fraud prevalence without devices/corroborations/complaint links, Rules catch `27.9%`–`41.7%` of fraud accounts (`1.5%`–`4.5%` precision, `3.5%`–`4.1%` FAR), Stage 3 equals Stage 1, and the unweighted logistic model predicts `0` positives (`Recall = 0.0%`).

### 2. Core Demo Freeze Plan (`demo-16`, C18 + C19)
- Legacy full-freeze lockup: **Rs 1,46,500**
- MuleCourt precision lien total: **Rs 37,529** (**Rs 0** on every account with no traced victim money; traced liens capped at `min(proRata, balance, disputed)`)
- Funds not held compared with full freeze: **Rs 1,08,971** (includes both honest and flagged account balances; eval-only innocent-balance estimate is shown only in the Evaluation view when labels exist)

## Docs & Guided Demo
- [SDD.md](SDD.md) — task checklist & audit log
- [docs/01-requirements.md](docs/01-requirements.md), [02-design.md](docs/02-design.md), [03-test-plan.md](docs/03-test-plan.md), [04-security-privacy.md](docs/04-security-privacy.md), [05-runbook-demo.md](docs/05-runbook-demo.md)
- [docs/DEMO.md](docs/DEMO.md) — 3-minute guided demo script (built into the app with a **Reset** button)
- [docs/EVALUATION.md](docs/EVALUATION.md) — PaySim adapter & measured external evaluation results

## Limitations & Safeguards
- **100% synthetic data:** no real personal, banking, NCRP, GST, or NPCI data is used. Never upload or commit real data.
- **No user login / RBAC:** per-tab `X-Session-Id` isolates visitor pack/appeal state in memory (shared `"default"` when omitted) and optional `MULECOURT_API_TOKEN` protects `/api/*`, but there is no multi-user authentication or role system. SQLite files on container hosts (e.g. Railway) are ephemeral across redeploys unless a volume is mounted at `/app/backend/data`.
- **Cross-bank boundaries:** visibility stops at dataset edges (`EXT-BANK-GAP`).
- **Dual engines:** Python and TypeScript copies are verified identical on the 180-account snapshot; long term, consolidate to one engine.
- **Risk indicators only:** outputs never prove wrongdoing or constitute legal advice; human reviewers authorize any lien.

## Licence
[MIT License](LICENSE) — Copyright (c) 2027 MuleCourt FZ-2 Contributors.
