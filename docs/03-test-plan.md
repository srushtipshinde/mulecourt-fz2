# 3. Test Plan

Baseline on 2 January 2027: backend 3/3, frontend 13/13, build passes.

| Level | Covers | Where |
|---|---|---|
| Unit | Engine rules, tracer limits, parsers | `backend/tests`, `frontend/src/engine/__tests__` |
| Parity | Python equals TypeScript | new (C07) |
| API | Every endpoint, success and failure | new `backend/tests/test_server.py` (C10) |
| Evaluation | Held-out synthetic and PaySim | C03, C12 |
| Manual | Demo path, five tabs, 375 px, offline HTML | before each release |

## Must-pass cases
| Case | Expected | Task |
|---|---|---|
| Shuffle ground-truth labels after training | Verdicts, traces, liens unchanged | C01 |
| One purchase with a device ID | Not labelled mule | C02 |
| Failed upload, then appeal toggle | Old pack still works | C04 |
| Invalid JSON, unknown ID | 400 or 404 | C05 |
| Any lien | <= balance and <= disputed amount | C19 |

## Release check
Tests and build pass, no critical audit findings, demo run twice from reset, README numbers match the latest evaluation.
