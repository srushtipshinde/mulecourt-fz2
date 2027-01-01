# MuleCourt FZ-2: Agent Rules

Project: Incursion 2027, Firewall Zero, FZ-2 (MuleTrace India). Finds mule accounts, tests the honest explanation, holds only traceable money.
Judged on: working prototype, code quality, innovation, architecture and scalability, feasibility.

## Layout
- `backend/`: Python engine and stdlib API. `frontend/`: React, TypeScript, Vite; second copy of the engine in `src/engine/`.
- `SDD.md` is the source of truth for tasks; specs are in `docs/`. `PROMPTS.md` holds the task prompts.

## Rules
1. One task ID per branch and commit. Read the files first, write a short plan, then change code.
2. Keep Python and TypeScript behaviour identical.
3. `groundTruth` is for evaluation only. It never affects evidence, verdicts, traces or liens.
4. Never tune data, thresholds or tests to make a number look good. Report losses.
5. No invented results, citations or features. Anything simulated is labelled "simulated" in the UI.
6. No secrets, real personal data or large datasets in git.
7. Core backend stays runnable without paid services or API keys.
8. Verdicts are risk indicators for human review, never "fraud confirmed".

## Done means
`python -m unittest discover -s tests` (in `backend`) and `npm test && npm run build:html` (in `frontend`) pass, the changed screen was opened in the browser, and the task is ticked in `SDD.md`.
