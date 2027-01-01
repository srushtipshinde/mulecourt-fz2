"""PaySim CSV adapter and time-split evaluation script for MuleCourt FZ-2 (C12).

PaySim data is NOT committed to git. Download PaySim locally and run:
    python backend/eval/paysim.py --csv /path/to/PS_20174392719_1491204439457_log.csv
"""
from __future__ import annotations

import argparse
import csv
import math
import random
import sys
import time
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from mulecourt_engine.bench import compute_bench_verdict  # noqa: E402
from mulecourt_engine.defence import evaluate_defence  # noqa: E402
from mulecourt_engine.prosecutor import (  # noqa: E402
    FEATURE_NAMES,
    _sigmoid,
    evaluate_prosecutor,
    extract_features,
    parse_ts_ms,
)
from mulecourt_engine.tracer import (  # noqa: E402
    compute_tri_accounting_range,
    compute_victim_money_propagation,
)

KNOWN_LABELS = {"mule", "mixed_hijacked", "legit", "innocent_recipient"}

IST = timezone(timedelta(hours=5, minutes=30))
SIM_EPOCH = datetime(2026, 12, 1, 0, 0, tzinfo=IST)


def map_channel(tx_type: str) -> str:
    upper = tx_type.strip().upper()
    if upper in {"TRANSFER", "CASH_OUT"}:
        return "IMPS"
    if upper == "PAYMENT":
        return "UPI-Merchant"
    return "UPI-P2P"


def load_paysim_pack(
    csv_path: Path,
    sample_size: int = 5000,
    seed: int = 202702,
    split_fraction: float = 0.7,
) -> dict[str, Any]:
    """Load and sample a PaySim CSV into MuleCourt's DatasetPack schema.

    Account label derivation rule (evaluation & time-split training ONLY):
      - `isFraud == 1` labels transactions in PaySim.
      - An account is labelled `"mule"` if it participates as `nameOrig` or
        `nameDest` in at least one row with `isFraud == 1`; otherwise `"legit"`.
      - `isComplaintLinked` is kept `False` on every transaction and account
        baselines are neutral constants so `isFraud` never leaks into scoring.
    PaySim contains no device IDs, IP/session logs, or corroboration documents,
    so `devices`, `sessions`, and `corroborations` are left empty.
    """
    if not csv_path.is_file():
        raise FileNotFoundError(f"PaySim CSV not found: {csv_path}")

    rng = random.Random(seed)
    sampled_rows: list[dict[str, str]] = []
    seen = 0

    with csv_path.open("r", encoding="utf-8", newline="") as fh:
        reader = csv.DictReader(fh)
        required = {"step", "amount", "nameOrig", "nameDest", "isFraud"}
        fieldnames = set(reader.fieldnames or [])
        missing = required - fieldnames
        if missing:
            raise ValueError(f"PaySim CSV missing required columns: {sorted(missing)}")

        for row in reader:
            seen += 1
            if sample_size <= 0 or len(sampled_rows) < sample_size:
                sampled_rows.append(row)
            else:
                j = rng.randint(0, seen - 1)
                if j < sample_size:
                    sampled_rows[j] = row

    if not sampled_rows:
        raise ValueError("PaySim CSV contained no data rows.")

    sampled_rows.sort(key=lambda r: int(r["step"]))
    steps = [int(r["step"]) for r in sampled_rows]
    split_idx = max(0, min(len(steps) - 1, int(len(steps) * split_fraction)))
    split_step = steps[split_idx]
    split_ts = (SIM_EPOCH + timedelta(hours=split_step)).isoformat()

    transactions: list[dict[str, Any]] = []
    account_ids: set[str] = set()
    fraud_accounts: set[str] = set()
    tx_count_by_acct: dict[str, int] = {}

    for idx, row in enumerate(sampled_rows):
        step = int(row["step"])
        frm = row["nameOrig"].strip()
        to = row["nameDest"].strip()
        amt = float(row["amount"])
        is_fraud = str(row["isFraud"]).strip() in {"1", "true", "True"}
        ts = (SIM_EPOCH + timedelta(hours=step, minutes=idx % 60)).isoformat()

        account_ids.add(frm)
        account_ids.add(to)
        tx_count_by_acct[frm] = tx_count_by_acct.get(frm, 0) + 1
        tx_count_by_acct[to] = tx_count_by_acct.get(to, 0) + 1
        if is_fraud:
            fraud_accounts.add(frm)
            fraud_accounts.add(to)

        transactions.append({
            "id": f"PAYSIM-TX-{idx + 1}",
            "from": frm,
            "to": to,
            "amount": amt,
            "timestamp": ts,
            "channel": map_channel(row.get("type", "")),
            "note": row.get("type", "PAYSIM") or "PAYSIM",
            # Keep complaint linkage false so evaluation label `isFraud` never leaks.
            "isComplaintLinked": False,
            "crossBankGap": False,
        })

    neutral_baseline = {
        "avgDailyInflow": 1000.0,
        "avgTicketSize": 1000.0,
        "repeatPayerRatio": 0.5,
        "businessHourRatio": 0.5,
        "historicalActiveDays": 180,
        "dormantDaysBeforeSpike": 0,
    }

    accounts = [
        {
            "id": aid,
            "handle": f"{aid.lower()}@paysim",
            "displayName": aid,
            "bank": "PAYSIM-EVAL",
            "inDataset": True,
            "accountAgeDays": 180,
            "openingBalance": 0.0,
            "currentBalance": 0.0,
            "registeredCity": "Unknown (PaySim)",
            "claimedRole": "Unknown",
            "groundTruth": "mule" if aid in fraud_accounts else "legit",
            "scenarioTag": "PaySim evaluation account",
            "summaryContext": f"Mapped from PaySim ({tx_count_by_acct.get(aid, 0)} sampled transfers).",
            "baseline": dict(neutral_baseline),
            "deviceIds": [],
            "ipAddresses": [],
        }
        for aid in sorted(account_ids)
    ]

    return {
        "id": "paysim-eval",
        "name": f"PaySim Sample ({len(transactions)} tx, seed={seed})",
        "description": "Mapped from local PaySim CSV (no devices, sessions, or corroborations).",
        "accounts": accounts,
        "transactions": transactions,
        "devices": [],
        "corroborations": [],
        "sessions": [],
        "isTimeSplit": True,
        "splitTimestamp": split_ts,
        "meta": {
            "sourceFile": csv_path.name,
            "rowsSeen": seen,
            "rowsSampled": len(transactions),
            "sampleSeed": seed,
            "splitStep": split_step,
            "fraudAccountsCount": len(fraud_accounts),
        },
    }


def _evaluate_pack_indexed(pack: dict[str, Any]) -> dict[str, Any]:
    """Evaluate a DatasetPack using per-account transaction indices.

    Avoids O(A * T) full-list scans on large PaySim samples while matching
    `mulecourt_engine.bench.analyze_pack` exactly for all benchmark metrics.
    """
    accounts = pack["accounts"]
    transactions = pack["transactions"]
    devices = pack["devices"]
    corroborations = pack["corroborations"]
    sessions = pack["sessions"]
    split_ts = pack.get("splitTimestamp")
    split_ms = parse_ts_ms(split_ts) if split_ts else None

    tx_by_acct: dict[str, list[dict[str, Any]]] = defaultdict(list)
    min_ts: dict[str, float] = {}
    for t in transactions:
        ms = parse_ts_ms(t["timestamp"])
        frm, to = t["from"], t["to"]
        tx_by_acct[frm].append(t)
        if to != frm:
            tx_by_acct[to].append(t)
        if frm not in min_ts or ms < min_ts[frm]:
            min_ts[frm] = ms
        if to not in min_ts or ms < min_ts[to]:
            min_ts[to] = ms

    if pack.get("isTimeSplit") and split_ms is not None:
        train_accts = [
            a for a in accounts
            if a.get("inDataset") and min_ts.get(a["id"], split_ms) < split_ms
        ]
    else:
        train_accts = accounts

    usable_train = [
        a for a in train_accts
        if a.get("inDataset")
        and a["id"] != "ACC-VICTIM-01"
        and not a["id"].startswith("SIM-VICTIM-")
        and a.get("groundTruth") in KNOWN_LABELS
    ]

    if len(usable_train) < 4:
        model: dict[str, Any] = {
            "weights": [1.2, 0.8, 0.9, 1.5, 0.7, 1.4, 2.0, -1.2, -1.0],
            "bias": -0.4,
            "means": [0.3] * len(FEATURE_NAMES),
            "stds": [0.35] * len(FEATURE_NAMES),
            "trainSamples": len(usable_train),
            "trainedOnSplit": False,
        }
    else:
        X = [extract_features(a, tx_by_acct[a["id"]], devices, sessions) for a in usable_train]
        y = [1.0 if a["groundTruth"] in {"mule", "mixed_hijacked"} else 0.0 for a in usable_train]
        d = len(FEATURE_NAMES)
        n = len(X)
        means = [sum(row[j] for row in X) / n for j in range(d)]
        stds = [max(0.05, math.sqrt(sum((row[j] - means[j]) ** 2 for row in X) / n)) for j in range(d)]
        Z = [[(row[j] - means[j]) / stds[j] for j in range(d)] for row in X]

        weights = [0.0] * d
        bias = 0.0
        lr, l2 = 0.22, 0.03
        for _ in range(140):
            grad_w = [0.0] * d
            grad_b = 0.0
            for i in range(n):
                z = bias + sum(weights[j] * Z[i][j] for j in range(d))
                err = _sigmoid(z) - y[i]
                grad_b += err
                for j in range(d):
                    grad_w[j] += err * Z[i][j]
            bias -= (lr * grad_b) / n
            for j in range(d):
                weights[j] -= lr * (grad_w[j] / n + l2 * weights[j])

        model = {
            "weights": weights,
            "bias": bias,
            "means": means,
            "stds": stds,
            "trainSamples": n,
            "trainedOnSplit": True,
        }

    t0 = time.perf_counter()
    v_map = compute_victim_money_propagation(accounts, transactions)
    analyses: list[dict[str, Any]] = []
    for acc in accounts:
        atx = tx_by_acct[acc["id"]]
        pros = evaluate_prosecutor(acc, atx, devices, sessions, model)
        defn = evaluate_defence(acc, atx, corroborations, devices)
        v_in = v_map.get(acc["id"], 0.0)
        if acc.get("inDataset") and v_in > 0:
            outflow = sum(t["amount"] for t in atx if t["from"] == acc["id"])
            tr = compute_tri_accounting_range(acc["openingBalance"], v_in, outflow, acc["currentBalance"], v_in, acc["id"])
        else:
            tr = None
        verdict, reason = compute_bench_verdict(pros, defn)
        analyses.append({
            "account": acc,
            "prosecutor": pros,
            "defence": defn,
            "traceRange": tr,
            "verdict": verdict,
            "verdictReason": reason,
        })
    latency_ms = max(0.2, (time.perf_counter() - t0) * 1000.0)

    usable = [
        a for a in analyses
        if a["account"].get("inDataset")
        and a["account"]["id"] != "ACC-VICTIM-01"
        and not a["account"]["id"].startswith("SIM-VICTIM-")
    ]
    if split_ms is not None:
        train_c = sum(
            1 for a in usable
            if a["account"].get("groundTruth") in KNOWN_LABELS
            and min_ts.get(a["account"]["id"], split_ms) < split_ms
        )
        eval_all = [a for a in usable if min_ts.get(a["account"]["id"], split_ms) >= split_ms]
    else:
        train_c = 0
        eval_all = usable

    eval_labeled = [a for a in eval_all if a["account"].get("groundTruth") in KNOWN_LABELS]
    labeled_count = len(eval_labeled)

    def stats_for(preds: list[tuple[bool, bool]], all_preds: list[bool]) -> dict[str, Any]:
        workload = (sum(1 for yp in all_preds if yp) / len(all_preds)) if all_preds else 0.0
        if labeled_count == 0:
            return {
                "tp": 0, "fp": 0, "fn": 0, "tn": 0,
                "precision": None,
                "recall": None,
                "falseAlertRate": None,
                "reviewWorkloadPct": workload,
            }
        tp = sum(1 for yt, yp in preds if yt and yp)
        fp = sum(1 for yt, yp in preds if not yt and yp)
        fn = sum(1 for yt, yp in preds if yt and not yp)
        tn = sum(1 for yt, yp in preds if not yt and not yp)
        return {
            "tp": tp, "fp": fp, "fn": fn, "tn": tn,
            "precision": tp / (tp + fp) if (tp + fp) else 1.0,
            "recall": tp / (tp + fn) if (tp + fn) else 1.0,
            "falseAlertRate": fp / (fp + tn) if (fp + tn) else 0.0,
            "reviewWorkloadPct": (tp + fp) / len(preds) if preds else 0.0,
        }

    is_pos = lambda a: a["account"]["groundTruth"] in {"mule", "mixed_hijacked"}
    s1 = stats_for(
        [(is_pos(a), a["prosecutor"]["rulesFlagged"]) for a in eval_labeled],
        [a["prosecutor"]["rulesFlagged"] for a in eval_all],
    )
    s2 = stats_for(
        [(is_pos(a), a["prosecutor"]["riskScore"] >= 60) for a in eval_labeled],
        [a["prosecutor"]["riskScore"] >= 60 for a in eval_all],
    )
    s3 = stats_for(
        [(is_pos(a), a["verdict"] in {"Review", "Urgent review"}) for a in eval_labeled],
        [a["verdict"] in {"Review", "Urgent review"} for a in eval_all],
    )

    return {
        "trainCount": train_c,
        "testCount": len(eval_labeled) if labeled_count > 0 else len(eval_all),
        "labeledCount": labeled_count,
        "splitTimestamp": split_ts,
        "processingLatencyMs": round(latency_ms, 2),
        "metrics": [
            {"stageName": "1. Rules Baseline", **s1},
            {"stageName": "2. Rules + Trained ML Model", **s2},
            {"stageName": "3. MuleCourt (Prosecutor + Money Defence)", **s3},
        ],
    }


def evaluate_paysim_csv(
    csv_path: Path,
    sample_size: int = 5000,
    seed: int = 202702,
    split_fraction: float = 0.7,
) -> dict[str, Any]:
    pack = load_paysim_pack(csv_path, sample_size=sample_size, seed=seed, split_fraction=split_fraction)
    benchmark_report = _evaluate_pack_indexed(pack)
    return {
        "meta": pack["meta"],
        "splitTimestamp": pack["splitTimestamp"],
        "accountsCount": len(pack["accounts"]),
        "benchmarkReport": benchmark_report,
    }


def _fmt_pct(value: float | None) -> str:
    return "—" if value is None else f"{value * 100:.1f}%"


def format_markdown_report(summary: dict[str, Any]) -> str:
    meta = summary["meta"]
    report = summary["benchmarkReport"]
    lines = [
        "# PaySim Evaluation Results (C12)",
        "",
        f"- **Source file:** `{meta['sourceFile']}` (not committed)",
        f"- **Rows seen / sampled:** {meta['rowsSeen']} / {meta['rowsSampled']} (seed `{meta['sampleSeed']}`)",
        f"- **Accounts:** {summary['accountsCount']} ({meta['fraudAccountsCount']} labelled `mule` by rule below)",
        f"- **Time split:** step `>= {meta['splitStep']}` (`{summary['splitTimestamp']}`)",
        f"- **Train / test labelled accounts:** {report['trainCount']} / {report['labeledCount']}",
        f"- **Latency:** {report['processingLatencyMs']:.2f} ms",
        "",
        "## Account label derivation rule (evaluation only)",
        "- `isFraud == 1` marks fraudulent transactions in PaySim.",
        "- An account is labelled `mule` if it appears as `nameOrig` or `nameDest` in at least one sampled transaction with `isFraud == 1`; otherwise `legit`.",
        "- `isComplaintLinked` stays `False` and account baselines are neutral constants so `isFraud` never leaks into scoring.",
        "",
        "## Stages that cannot be evaluated on PaySim",
        "- Shared device / VPN / GPS session signals (PaySim has no device or IP logs).",
        "- Money-Level Defence corroboration and counterfactual \"One Question\" (PaySim has no GST/invoice/roster records).",
        "- Victim-complaint propagation and precision lien sizing (no NCRP complaint links; opening balances set neutral at `0`).",
        "",
        "## Measured results (holdout time split)",
        "",
        "| Stage | Precision | Recall | False-Alert Rate | Review Workload | TP / FP / FN / TN |",
        "|---|---:|---:|---:|---:|---|",
    ]
    for m in report["metrics"]:
        lines.append(
            f"| {m['stageName']} | {_fmt_pct(m['precision'])} | {_fmt_pct(m['recall'])} | "
            f"{_fmt_pct(m['falseAlertRate'])} | {_fmt_pct(m['reviewWorkloadPct'])} | "
            f"{m['tp']} / {m['fp']} / {m['fn']} / {m['tn']} |"
        )
    lines.append("")
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate MuleCourt on a local PaySim CSV.")
    parser.add_argument("--csv", required=True, type=Path, help="Path to local PaySim CSV file.")
    parser.add_argument("--sample-size", type=int, default=5000, help="Reservoir sample size (0 = all rows).")
    parser.add_argument("--seed", type=int, default=202702, help="Fixed random seed.")
    parser.add_argument("--split-fraction", type=float, default=0.7, help="Chronological train fraction.")
    parser.add_argument("--output", type=Path, default=None, help="Optional Markdown output path.")
    args = parser.parse_args()

    summary = evaluate_paysim_csv(
        args.csv,
        sample_size=args.sample_size,
        seed=args.seed,
        split_fraction=args.split_fraction,
    )
    md = format_markdown_report(summary)
    print(md)
    if args.output:
        args.output.write_text(md, encoding="utf-8")


if __name__ == "__main__":
    main()
