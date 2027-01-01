# External Dataset Evaluation (`EVALUATION.md`)

> **Status:** Measured locally against Kaggle PaySim (`ealaxi/paysim1`, `PS_20174392719_1491204439457_log.csv`, 6,362,620 rows, 8,213 `isFraud == 1` rows / `0.129%`). The raw CSV is **not** committed to git.

## How to run (PaySim)
Download PaySim locally from Kaggle (`ealaxi/paysim1`), extract outside the repo (do **not** commit the CSV to git), and run:

```bash
python backend/eval/paysim.py \
  --csv /path/to/PS_20174392719_1491204439457_log.csv \
  --sample-size 5000 \
  --seed 202702 \
  --split-fraction 0.7 \
  --output docs/EVALUATION.md
```

`backend/eval/paysim.py` indexes transactions per account (`tx_by_acct`) to avoid `O(A × T)` full-list scans on large PaySim samples while preserving exact metric parity with `mulecourt_engine.bench.analyze_pack` (verified equal on a 200-row sample).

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
- Neutral baselines (`avgDailyInflow=1000`, `historicalActiveDays=180`, `dormantDaysBeforeSpike=0`, `repeatPayerRatio=0.5`, `businessHourRatio=0.5`) are assigned to every account so `isFraud` never leaks into Prosecutor, Defence, or Tracer.

## Stages that cannot be evaluated on PaySim
- **Device-sharing & VPN/GPS signals:** PaySim contains no device IDs, IPs, or session logs (`devices = []`, `sessions = []`).
- **Money-Level Defence corroboration & "One Question":** PaySim has no GST invoices, payroll registers, or member rosters (`corroborations = []`).
- **Victim-complaint propagation & precision lien sizing:** `isComplaintLinked` is kept `False` so `isFraud` cannot leak, and balances are neutralized (`0`).

## Measured results (holdout time split, `seed=202702`, `split-fraction=0.7`)

### 1. Default 5,000-row reservoir sample
- **Rows seen / sampled:** `6,362,620` / `5,000`
- **Accounts:** `9,977` (`14` labelled `mule`, `0.14%`)
- **Time split:** `step >= 324` (`2026-12-14T12:00:00+05:30`)
- **Train / test labelled accounts:** `6,968` / `3,009` (`12` positive in holdout)
- **Latency (eval loop):** `774.66 ms`

| Stage | Precision | Recall | False-Alert Rate | Review Workload | TP / FP / FN / TN |
|---|---:|---:|---:|---:|---|
| 1. Rules Baseline | 4.5% | 41.7% | 3.5% | 3.7% | 5 / 106 / 7 / 2891 |
| 2. Rules + Trained ML Model | 100.0%\* | 0.0% | 0.0% | 0.0% | 0 / 0 / 12 / 2997 |
| 3. MuleCourt (Prosecutor + Money Defence) | 4.5% | 41.7% | 3.5% | 3.7% | 5 / 106 / 7 / 2891 |

### 2. Larger 50,000-row reservoir sample
- **Rows seen / sampled:** `6,362,620` / `50,000`
- **Accounts:** `98,138` (`130` labelled `mule`, `0.13%`)
- **Time split:** `step >= 322` (`2026-12-14T10:00:00+05:30`)
- **Train / test labelled accounts:** `68,353` / `29,785` (`68` positive in holdout)
- **Latency (eval loop):** `9,063.48 ms`

| Stage | Precision | Recall | False-Alert Rate | Review Workload | TP / FP / FN / TN |
|---|---:|---:|---:|---:|---|
| 1. Rules Baseline | 1.5% | 27.9% | 4.1% | 4.1% | 19 / 1216 / 49 / 28501 |
| 2. Rules + Trained ML Model | 100.0%\* | 0.0% | 0.0% | 0.0% | 0 / 0 / 68 / 29717 |
| 3. MuleCourt (Prosecutor + Money Defence) | 1.5% | 27.9% | 4.1% | 4.1% | 19 / 1216 / 49 / 28501 |

*\*When `TP + FP = 0`, `mulecourt_engine.bench.build_benchmark_report` returns `precision = 1.0` (`100.0%`) by fallback convention. Actual positive predictions were **0** (`Recall = 0.0%`).*

## Honest analysis of what PaySim exposes
1. **Unweighted logistic regression collapses under `0.13%` imbalance:** Stage 2 predicted **0** positive accounts in both runs (`Recall = 0.0%`). PaySim lacks 5 of the 9 model features (dormancy, shared device, complaint link, repeat-payer ratio, account age variance), and MuleCourt's simple unweighted logistic regression (`lr=0.22, l2=0.03`, threshold `>= 60`) learns a strongly negative bias. Class-weighting / PR-AUC threshold calibration is needed before using this classifier on real imbalanced transaction streams.
2. **Stage 3 equals Stage 1 when corroboration is absent:** With `corroborations = []`, Money-Level Defence cannot verify any honest explanation (`outcome = "Insufficient evidence"`), so MuleCourt falls back directly to the Prosecutor rule flags.
3. **Low rule precision without complaints/devices/history:** With neutral baselines, the only active rules are sharp inflow deviation (`>= 10,000` vs neutral `1,000` baseline) and off-hour bursts (`< 08:00` or `>= 21:00`). These caught `41.7%` (5k) and `27.9%` (50k) of fraud-linked accounts at `3.5%`–`4.1%` false-alert rate, but low precision (`1.5%`–`4.5%`) because legitimate large off-hour transfers look identical without corroboration or device graphs.
4. **No tuning was performed:** Engine weights, thresholds, and neutral baselines were **not** adjusted after seeing these results.
