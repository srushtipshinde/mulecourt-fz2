# MuleCourt — FZ-2 MuleTrace India (Full-Stack Package)

> **"Detectors accuse. MuleCourt also defends, then holds only what it can trace."**

This package separates the **Python Backend** (`backend/`) and the **React + TypeScript Frontend** (`frontend/`) cleanly, while supporting **single-port production deployment** (`backend/server.py` serving both `/api/*` and the built `frontend/dist/` SPA) as well as Docker, Render, and Netlify.

## Quick Start

### Option 1: Production Single-Server Deployment (Python + Built UI)
```powershell
cd frontend
npm install
npm run build
cd ..\backend
python server.py
```
Open `http://127.0.0.1:8000/` — you will see **`Python API Connected`** in the header.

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
