# 2. System Design (as built at commit 1e5ee34)

## Architecture
```mermaid
flowchart LR
  F[CSV / JSON or demo pack] --> UI[React UI]
  UI --> TS[TypeScript engine in browser]
  UI -. health, pack switch, appeal toggle .-> API[Python server]
  API --> PY[Python engine]
```
The UI shows only browser-engine results. Keeping two engines is a prototype choice; parity is enforced by C07. Long term, keep one engine.

## Engine flow
```mermaid
flowchart LR
  T[Transfers, devices, sessions] --> P[Prosecutor: rules + logistic model]
  C[Corroboration records] --> D[Defence: unexplained share U]
  T --> D
  T --> R[Tracer: FIFO, pro-rata, LIFO]
  P --> B[Bench verdict]
  D --> B
  B --> L[Freeze planner]
  R --> L
```

## Data model (`frontend/src/types/mulecourt.ts`)
| Entity | Key fields |
|---|---|
| Account | id, bank, inDataset, openingBalance, currentBalance, claimedRole, baseline, groundTruth (evaluation only) |
| Transaction | id, from, to, amount, timestamp, channel, isComplaintLinked, corroborationId, crossBankGap |
| Corroboration | id, accountId, kind, currentlyVerified, contradictsClaim, provenance |
| Device | id, linkedAccountIds |
| Session | accountId, ip, isVpnOrProxy, gpsCity |

## Verdict rules (first match wins)
`highRisk` = risk score >= 60 or rules flagged. `highU` = U >= 0.35.

| Condition | Verdict |
|---|---|
| Complaint link and outcome not Supported | Urgent review |
| Contradicted and risk >= 55 | Urgent review |
| Supported, U <= 0.05, complaint link | Watch |
| Supported, U <= 0.05 | Clear |
| Partially supported, highU or highRisk | Review |
| Partially supported | Watch |
| highRisk and highU, risk >= 80 (or >= 70 with anti-spoof warning) | Urgent review |
| highRisk and highU | Review |
| highU | Watch |
| otherwise | Clear |

## Lien policy (C19)
- **Clear / Watch:** hold `Rs 0`.
- **Review / Urgent review with no traced victim-complaint money:** hold `Rs 0` until victim money is traced (strictly matches "holds only what it can trace").
- **Review / Urgent review with traced victim-complaint money:** hold `min(proRataVictimInAccount, currentBalance, victimFundsIn)`. No lien may exceed the account balance or the traced disputed amount.

## API (`backend/server.py`)
| Method and path | Body | Returns |
|---|---|---|
| GET `/api/health` | | status, pack, staticReady |
| GET `/api/analyze` | | pack summary, analyses, freezePlan, benchmarkReport |
| GET `/api/case/{id}` | | one analysis, or 404 |
| GET `/api/freeze-plan`, `/api/benchmarks` | | that section |
| GET `/api/export/graphml` | | XML |
| POST `/api/pack` | `{"packId": "demo-16" or "scale-180-split"}` | same as analyze |
| POST `/api/appeal/toggle` | `{"corroborationId": "..."}` | same as analyze |
| POST `/api/upload` | `{"filename": "...", "content": "..."}` | same as analyze, or 400 |

Target error behaviour is in C05 and C14.

## Upload CSV
Required: `from,to,amount`. Optional: `id,timestamp,channel,is_complaint,device_id`. The two parsers differ in other columns (C07).
