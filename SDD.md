# MuleCourt FZ-2: Spec-Driven Development Sheet

Audited: `srushtipshinde/mulecourt-fz2`, branch `main`, commit `1e5ee34` ("first commit"), 2 January 2027.

**Document set:** `docs/01-requirements.md`, `02-design.md`, `03-test-plan.md`, `04-security-privacy.md`, `05-runbook-demo.md`, `CONTRIBUTING.md`, `AGENTS.md`, `PROMPTS.md`. This file is the task and status sheet.

## 1. Spec

**Goal:** detect suspected mule accounts, test the honest explanation, and hold only traceable money. All output is for human review.

**Pipeline:** Prosecutor (rules + logistic model) → Defence (unexplained share `U`) → Tracer (FIFO / pro-rata / LIFO) → Bench (Clear / Watch / Review / Urgent review).

| Part                              | Files                                                             |
| --------------------------------- | ----------------------------------------------------------------- |
| Python engine                     | `backend/mulecourt_engine/`                                       |
| API + static server               | `backend/server.py`, `backend/app_fastapi.py` (optional)          |
| TypeScript engine (a second copy) | `frontend/src/engine/`                                            |
| UI                                | `frontend/src/App.tsx`, `frontend/src/components/`                |
| Deploy                            | `Dockerfile`, `render.yaml`, `netlify.toml`, `run.bat`, `run.ps1` |

## 2. Done

"Tested" means a test or probe was run. "Code present" means the code exists but the screen or command was not exercised.

| Feature                                           | Status                                                |
| ------------------------------------------------- | ----------------------------------------------------- |
| Backend unit tests                                | Tested: 3/3 pass (Python 3.12)                        |
| Frontend tests                                    | Tested: 13/13 pass                                    |
| TypeScript check and production build             | Tested: passes                                        |
| `frontend/MuleCourt.html` matches current source  | Tested: rebuild is identical                          |
| Python and TS agree on the 16-account demo        | Tested: same verdicts, scores, freeze totals, metrics |
| Rules, model, defence, tracer, bench, freeze plan | Tested in part by the above                           |
| Production dependencies                           | `npm audit --omit=dev`: 0 vulnerabilities             |
| Five UI tabs, appeal replay, audit log            | Code present                                          |
| EN / Hindi / Marathi summary, dossier download    | Code present                                          |
| GraphML / GEXF / JSON export in UI                | Code present                                          |
| CSV / JSON upload in the browser                  | Code present                                          |
| Docker, Render, Netlify, run scripts              | Code present, not run                                 |
| FastAPI mode                                      | Code present, not run                                 |

## 3. Not done or broken

| ID  | Priority | Problem                                                              | Evidence                                                                                                                                                                         |
| --- | -------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C01 | P0       | Answer labels leak into the engine and evidence                      | The simulated "cross-bank session" in `App.tsx` invents a VPN IP when `groundTruth === 'mule'`. Both tracers use `innocent_recipient` to stop propagation                        |
| C02 | P0       | Uploads label any account with a device as a mule                    | Probe: one 500-rupee purchase with a device ID gave the buyer `mule`. Same rule in `csvLoader.ts`                                                                                |
| C03 | P0       | Benchmark does not support the headline claim                        | Scale pack, TP/FP/FN/TN: rules 34/49/0/0, ML 34/0/0/49, MuleCourt 34/3/0/46. The ML stage alone beats the full system                                                            |
| C04 | P0       | A failed upload leaves the server state broken                       | Upload returned 400, but health showed the new pack and the next appeal toggle dropped the connection                                                                            |
| C05 | P1       | Bad requests are not rejected                                        | Invalid JSON drops the connection. Unknown pack ID and unknown corroboration ID return 200                                                                                       |
| C06 | P1       | UI does not really use the backend                                   | All results are computed in the browser. Uploads are never sent (`uploadToBackend` unused), so later toggles hit the wrong pack. "Python API Connected" only means health passed |
| C07 | P1       | Engines differ on the 180-account pack                               | 41 risk scores and freeze totals differ (different random generators). Innocent funds saved: Python 2,447,077; TS 2,587,668                                                      |
| C08 | P1       | All users share one server state; no lock, auth or upload size limit | `STATE` global in `server.py`, CORS `*`                                                                                                                                          |
| C09 | P2       | Dev dependencies have known vulnerabilities                          | `npm audit`: 3 critical, 3 moderate                                                                                                                                              |
| C10 | P2       | No CI, and tests miss the API                                        | No `.github/workflows`; no server tests                                                                                                                                          |
| C11 | P2       | README gaps                                                          | Local path `d:\MOVIES\mulecourt` in `frontend/README.md`; legal claim (MHA SOP, Allahabad HC) has no source link                                                                 |

Also note: on the demo pack the model trains and scores on the same accounts, so do not present demo scores as accuracy. Investigator decisions are held in memory and are lost on reload. The accounts-CSV argument in `loadOrganizerDataset` is never passed by the UI.

## 4. Change plan (one commit each, in this order)

| ID  | Files                                                      | Done when                                                                     | Commit message                                            | Status |
| --- | ---------------------------------------------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------- | ------ |
| C01 | `App.tsx`, both tracers                                    | Changing `groundTruth` changes metrics only                                   | `fix: stop ground-truth labels reaching engine decisions` | [x]    |
| C02 | `dataset.py`, `csvLoader.ts`                               | Unlabelled uploads are "unknown" and show no accuracy metrics                 | `fix: do not infer fraud labels for uploads`              | [x]    |
| C03 | both scenario generators, ablation view, README            | Harder look-alikes; real results reported, including losses                   | `fix: make ablation benchmark honest`                     | [x]    |
| C04 | `server.py`                                                | Failed upload leaves the old pack fully working                               | `fix: apply dataset only after successful analysis`       | [x]    |
| C05 | `server.py`, `app_fastapi.py`                              | Bad input gets 400 or 404 with JSON                                           | `fix: validate API requests`                              | [x]    |
| C06 | `App.tsx`, `apiClient.ts`, upload bar                      | Upload reaches backend, or the badge and docs say the browser engine computes | `fix: align UI with backend state`                        | [x]    |
| C07 | generators, new parity test                                | Same scale-pack results in both languages                                     | `test: enforce Python and TypeScript parity`              | [x]    |
| C08 | `server.py`                                                | Size limit and lock added; shared state documented or split per session       | `fix: harden shared server state`                         | [x]    |
| C09 | `package.json`, lock file                                  | `npm audit` has no critical items; tests and build pass                       | `chore: upgrade vulnerable dev tooling`                   | [ ]    |
| C10 | `.github/workflows/ci.yml`, `backend/tests/test_server.py` | CI runs both test suites and the build                                        | `ci: add tests and build workflow`                        | [ ]    |
| C11 | READMEs                                                    | No local paths; legal claims sourced or removed                               | `docs: correct setup steps and claims`                    | [ ]    |

C03 and C07 both edit the generators: finish C03 first, then make the two match.

## 4B. Industry-ready and hackathon additions (after C01-C11)

| ID  | Priority | Work                                                                                       | Done when                                                                                     | Status |
| --- | -------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- | ------ |
| C12 | P0       | PaySim adapter and evaluation (the FZ-2 brief says to build on PaySim, IEEE-CIS, Elliptic) | A documented script scores a PaySim sample and reports precision, recall and false-alert rate | [x]    |
| C13 | P1       | Save decisions and audit log (SQLite)                                                      | They survive a server restart and can be exported                                             | [ ]    |
| C14 | P1       | Errors, logging, security headers, configurable CORS                                       | No raw tracebacks to clients; each request is logged without personal data                    | [ ]    |
| C15 | P1       | UI states and accessibility                                                                | Loading, empty and error states; keyboard use; works at 375 px                                | [ ]    |
| C16 | P1       | Guided demo                                                                                | A 3-minute path from complaint to lien, with a reset button                                   | [x]    |
| C17 | P2       | Root README, architecture diagram, licence                                                 | A new person can run it from the README alone                                                 | [ ]    |

| C18 | P0 | "Innocent funds saved" is full freeze minus lien, so it includes mule accounts' money | Renamed to "funds not held", or computed only from evaluation labels and shown as such | [x] |
| C19 | P0 | Untraced Review accounts are held by unexplained share, and no disputed-amount cap applies, which contradicts "holds only what it can trace" | Team picks: hold 0 without a trace, or state the exception in UI and README | [x] |

C10 is partly done: the CI workflow is included; API tests are still to write.

**Order if time is short:** C01, C02, C04, C18, C19, C12, C03, C16, C06, then the rest.

**Dates (from event listings, confirm with the organisers):** Round 1 evaluation 25 Dec 2026 to 5 Jan 2027; top 50 announced 6 Jan; 24-hour finale 30-31 Jan at DYPIT.

## 5. How to commit each change

```bash
git switch -c fix/c01-label-leak
# apply the change, then check
(cd backend && python -m unittest discover -s tests)
(cd frontend && npm test && npm run build:html)
git add -A
git diff --cached --stat
git commit -m "fix: stop ground-truth labels reaching engine decisions"
git push -u origin fix/c01-label-leak
```

Open a pull request, merge, run `git switch main && git pull`, then start the next ID.

## 6. Not checked

- Only the public FZ-2 summary was found; the full problem statement and rules on pre-built code were not checked.
- UI screens were not clicked through; Docker, Render, Netlify and FastAPI were not run.
- The legal references were not verified.
