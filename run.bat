@echo off
echo Starting MuleCourt Backend (port 8000) and Frontend (port 5173)...
start "MuleCourt Backend" cmd /k "cd /d %~dp0backend && python server.py"
start "MuleCourt Frontend" cmd /k "cd /d %~dp0frontend && npm run dev"
