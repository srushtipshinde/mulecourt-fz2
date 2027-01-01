# 1. Product Requirements

## Problem
Stolen money moves through layers of mule accounts within minutes. Freezing whole accounts also locks honest people's money.

## Users
| User | Needs |
|---|---|
| Bank fraud analyst | A ranked queue, the reasons, and an amount to hold |
| Investigator | The money trail, data gaps, exports, a recorded decision |
| Account holder (through the analyst) | A way to submit proof and have the verdict recomputed |

## Prototype scope
In: one analyst, synthetic or uploaded data, single server, human decision on every case.
Out: real bank integration, real personal data, automatic freezing, login and roles, production scale.

## Functional requirements
| ID | Requirement | Acceptance | Task |
|---|---|---|---|
| FR-01 | Load demo, scale or uploaded data | Bad files give a clear error and keep the old data | C04, C05 |
| FR-02 | Rank accounts by risk with reasons | Every flagged account lists the rules that fired | existing |
| FR-03 | Test honest explanations | Shows `U`, six profile fits and missing proof | existing |
| FR-04 | Trace complaint money | FIFO, pro-rata and LIFO range; cross-bank gaps shown | existing |
| FR-05 | Recommend a lien | Never above balance or disputed amount | C19 |
| FR-06 | Recompute after new proof | Verdict and audit log update | existing, C06 |
| FR-07 | Record human decision | Survives restart | C13 |
| FR-08 | Export graph and dossier | GraphML, GEXF, JSON, HTML | existing |
| FR-09 | Report detection quality | Precision, recall, false-alert rate on a held-out set | C03, C12 |
| FR-10 | Report money effect honestly | Renamed to "funds not held compared with full freeze" (`fullFreezeLockup - precisionLien`); eval-only innocent-funds estimate shown only in the evaluation view when labels exist, hidden for unlabelled uploads | C18 (done) |

## Non-functional requirements (targets, not yet measured)
| ID | Requirement |
|---|---|
| NFR-01 | Analyse the 180-account pack in under 2 s on a laptop |
| NFR-02 | Same input gives same output in Python and TypeScript (C07) |
| NFR-03 | No request drops the connection; errors are JSON (C05, C14) |
| NFR-04 | Keyboard usable, readable at 375 px (C15) |
| NFR-05 | Runs offline with no paid service or API key |
