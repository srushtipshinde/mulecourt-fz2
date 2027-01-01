# MuleCourt FZ-2: Coding Prompts

AGENTS.md carries the rules automatically. Use the start prompt, or paste a single task prompt.

## Start here (paste into Antigravity once)

```
Read AGENTS.md, SDD.md, PROMPTS.md, CONTRIBUTING.md and everything in docs/. Run both test suites and the build and report the baseline.
Then work through the SDD tasks in this order: C01, C02, C04, C05, C18, C19, C12, C03, C07, C16, C06, C08, C13, C14, C15, C09, C10, C11, C17.
For each: create a branch, show a short plan, implement, test, open the app in the browser and check the affected screen, tick SDD.md, commit.
Stop after each task and wait for my approval before pushing or merging.
If a task is blocked or a result gets worse, say so plainly and do not work around it.
```

## Common context

```
Repo: mulecourt-fz2. Python stdlib backend in backend/, React + TypeScript + Vite frontend in frontend/.
The same engine exists twice (backend/mulecourt_engine and frontend/src/engine); keep behaviour identical in both.
Read the named files before editing. Make the smallest change that meets the acceptance criteria. No unrelated refactors.
Add or update tests. Run: python -m unittest discover -s tests (in backend) and npm test && npm run build:html (in frontend).
Never change a test expectation just to make it pass; explain any changed number.
Finish with: files changed, test output, anything left undone.
```

## C01: Label leak

```
groundTruth is an evaluation label and must not affect evidence or decisions.
1. In frontend/src/App.tsx, handleRequestCrossBankSession chooses IP, VPN flag and GPS from acct.groundTruth. Replace this with fixed per-account session fixtures that do not depend on the label; if none exists, return "no session data available".
2. In tracer.py and tracer.ts, propagation skips senders labelled innocent_recipient. Replace with a rule based only on observable data, or remove it.
Acceptance: a test shuffles every groundTruth value and verdicts, traces and liens stay unchanged (train the model before shuffling).
```

## C02: Upload labels

```
In dataset.py (_synthesize_accounts) and csvLoader.ts, uploads mark an account "mule" if it has a complaint or any device.
Add an "unknown" label used when the file gives none. Never derive a label from a device or complaint.
Exclude unknown accounts from training and metrics; use the existing no-training fallback when labelled data is too small.
The UI must say "No labels: accuracy not available" instead of showing 100% precision or recall.
Also review the synthesized baseline values, which currently change with has-complaint, and report where that biases verdicts.
Acceptance: a one-purchase CSV with a device_id is not labelled mule, in both languages.
```

## C03: Honest benchmark

```
On the 180-account pack the ML-only stage has 0 false alerts and MuleCourt has 3, and the rules baseline flags every honest test account.
Find which generator features separate the classes perfectly and which rule flags all honest accounts.
Add overlap: honest accounts with bursts, shared devices and short history; mules with repeat payers and business hours.
Fix the seed once. Do not tune data or thresholds until MuleCourt wins. Report all three stages as they come out.
Add a second seed as a check, and update README claims to match the measured results.
```

## C04: Safe state updates

```
In backend/server.py, AppState.set_pack assigns self.pack before analyze_pack succeeds.
Analyze first, assign pack and result only on success. Validate required account and transaction fields and return a clear 400.
Apply the same to toggle_corroboration.
Acceptance: after a failed upload, /api/health, /api/analyze and /api/appeal/toggle behave as before.
```

## C05: Request validation

```
In server.py and app_fastapi.py: invalid JSON, non-object body or bad Content-Length returns 400; unknown packId or corroborationId returns 404.
No request may drop the connection. Both servers return the same status codes.
```

## C06: UI and backend

```
The frontend computes everything locally and only mirrors some actions to the backend; uploads are never sent.
Smallest fix: call uploadToBackend after a successful local upload, show a visible "backend out of sync" state when any sync call fails, and change the badge text and README to say the browser engine computes the results.
Do not rewrite the app to be server-driven.
```

## C07: Parity

```
scenarioGenerator.ts uses mulberry32 and dataset.py uses random.Random, so the 180-account packs differ.
Implement the same mulberry32 in Python with identical call order, or generate one shared JSON fixture used by both.
Add a parity test comparing per-account verdicts and risk scores, freeze totals and confusion matrices. Zero differences allowed.
Also compare the two upload parsers (time split, cross-bank gap detection) and make them match.
```

## C08: Server hardening

```
In server.py: reject request bodies over 5 MB with 413, guard STATE with a lock, and make the static path check use Path.is_relative_to.
Document that state is shared by all visitors and there is no authentication. Do not add a login system.
```

## C09: Dev dependencies

```
Run npm audit in frontend/. Upgrade the affected dev tools (vitest is a major upgrade) without using --force blindly.
Read the migration notes, keep versions pinned by the lock file, then run tests and build:html.
```

## C10: CI and API tests

```
Add backend/tests/test_server.py covering every endpoint, including the failure cases from C04 and C05.
Add .github/workflows/ci.yml running backend tests, then npm ci, npm test and npm run build on push and pull request.
```

## C11: Docs

```
Remove the local path d:\MOVIES\mulecourt from frontend/README.md.
For the MHA SOP and Allahabad HC statements, list them for a human to verify; add a source only if one is given to you, otherwise remove the claim. Do not invent citations.
Match every feature claim in the READMEs to the code and list any you could not confirm.
```

## C12: PaySim

```
Add backend/eval/paysim.py. Input: a locally downloaded PaySim CSV path (do not commit the data).
Map step, amount, nameOrig, nameDest and isFraud to the upload schema. isFraud labels transactions: document the exact rule used to derive account labels, and use it for evaluation only.
PaySim has no devices or corroboration records: leave them empty and say which MuleCourt stages cannot be evaluated.
Use a time split, a fixed seed and a sample size that runs on a laptop. Write results, including bad ones, to docs/EVALUATION.md.
```

## C13: Persistence

```
Store investigator decisions and the audit log in SQLite using the Python stdlib. Add API endpoints and tests.
The standalone HTML keeps working without a server and says that nothing is saved.
```

## C14: Operational hardening

```
Return JSON errors without tracebacks, log method, path, status and duration (no account data), add basic security headers, and read allowed CORS origins from an environment variable.
```

## C15: UI quality

```
Add loading, empty and error states, keyboard focus and labels for controls, and fix layouts at 375 px. Keep the current visual style. Check every tab in the browser.
```

## C16: Demo

```
Add a guided demo using existing demo accounts: complaint, trace, defence, verify one record, verdict change, lien plan. Under 3 minutes, with reset. Label simulated data. Write docs/DEMO.md with the spoken points, using only measured numbers.
```

## C17: Docs

```
Write the root README: problem, architecture (Mermaid), setup, tests, measured results, limitations. Add a licence only after the team picks one.
```

## C18: Money metric

```
In bench.py compute_freeze_plan and planner.ts, innocentFundsSaved is full lockup minus lien. Rename it and its UI and README wording to "funds not held compared with full freeze".
If an "innocent funds" figure is kept, compute it from evaluation labels, show it only in the evaluation view, and hide it for unlabelled uploads. Update tests and docs/01-requirements.md.
```

## C19: Lien policy

```
In both planners, Review and Urgent review accounts with no traced victim money are held at balance x unexplained share.
Ask the team which policy they want: hold 0 until traced, or keep the hold as a clearly labelled exception. Do not choose yourself.
Then implement it in both languages, add a test that no lien exceeds balance (and disputed amount where traced), and update docs/02-design.md.
```
