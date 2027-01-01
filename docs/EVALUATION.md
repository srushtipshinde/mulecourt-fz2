# External Dataset Evaluation (`EVALUATION.md`)

> **Status:** Adapter ready (`backend/eval/paysim.py`), **no real PaySim CSV has been run yet**. Do not quote PaySim numbers until you run the script on a locally downloaded file and replace the pending section below with its actual output.

## How to run (PaySim)
Download PaySim locally (do **not** commit the CSV to git), then run:

```bash
python backend/eval/paysim.py \
  --csv /path/to/PS_20174392719_1491204439457_log.csv \
  --sample-size 5000 \
  --seed 202702 \
  --split-fraction 0.7 \
  --output docs/EVALUATION.md
```

## Schema mapping
| PaySim column | MuleCourt field | Notes |
|---|---|---|
| `step` | `timestamp` | Mapped as hours since `2026-12-01T00:00:00+05:30` to preserve order |
| `amount` | `amount` | Transaction amount |
| `nameOrig` | `from` | Sender account ID |
| `nameDest` | `to` | Recipient account ID |
| `type` | `channel` | `TRANSFER`/`CASH_OUT` → `IMPS`, `PAYMENT` → `UPI-Merchant`, others → `UPI-P2P` |
| `isFraud` | `groundTruth` (eval only) | Never mapped to `isComplaintLinked` or account baselines |

## Account label derivation rule (evaluation only)
- PaySim labels **transactions** (`isFraud == 1`).
- An account is labelled `mule` if it appears as `nameOrig` or `nameDest` in at least one sampled transaction with `isFraud == 1`; otherwise `legit`.
- Neutral baselines are assigned to every account so `isFraud` never leaks into Prosecutor, Defence, or Tracer.

## Stages that cannot be evaluated on PaySim
- **Device-sharing & VPN/GPS signals:** PaySim contains no device IDs, IPs, or session logs (`devices = []`, `sessions = []`).
- **Money-Level Defence corroboration & "One Question":** PaySim has no GST invoices, payroll registers, or member rosters (`corroborations = []`).
- **Victim-complaint propagation & precision lien sizing:** `isComplaintLinked` is kept `False` so `isFraud` cannot leak, and balances are neutralized (`0`).

## Results
_Pending — run `backend/eval/paysim.py` on a locally downloaded PaySim CSV and commit only the measured summary (never the CSV)._
