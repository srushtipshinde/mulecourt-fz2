# 5. Runbook and Demo

## Run
```bash
cd frontend && npm ci && npm run build
cd ../backend && python server.py      # http://127.0.0.1:8000
```
Docker: `docker build -t mulecourt . && docker run -p 8000:8000 mulecourt`

Backup if the network or server fails: open `frontend/MuleCourt.html` (rebuild first with `npm run build:html`).

## 3-minute demo
1. Problem: whole-account freezes hurt honest people (20 s).
2. Alert queue: a mule and an honest look-alike (30 s).
3. Case trial: reasons, defence, money trail (60 s).
4. Verify one record and watch the verdict and audit log change (30 s).
5. Freeze planner: full freeze against targeted lien (25 s).
6. Measured results and limitations (15 s).

## Likely judge questions
| Question | Honest answer |
|---|---|
| Is the data real? | No. Synthetic, plus PaySim only after C12 |
| Does it beat a plain ML model? | Not on the current synthetic set: ML has 0 false alerts, MuleCourt 3. Update after C03 |
| What does it add? | Explanations, proof handling, money tracing and proportional holds |
| What is missing for production? | See `04-security-privacy.md` |
