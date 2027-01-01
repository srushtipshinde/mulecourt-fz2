"""PaySim CSV adapter and time-split evaluation script for MuleCourt FZ-2 (C12).

PaySim data is NOT committed to git. Download PaySim locally and run:
    python backend/eval/paysim.py --csv /path/to/PS_20174392719_1491204439457_log.csv
"""
from __future__ import annotations

import argparse
import csv
import random
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from mulecourt_engine.bench import analyze_pack  # noqa: E402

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


def evaluate_paysim_csv(
    csv_path: Path,
    sample_size: int = 5000,
    seed: int = 202702,
    split_fraction: float = 0.7,
) -> dict[str, Any]:
    pack = load_paysim_pack(csv_path, sample_size=sample_size, seed=seed, split_fraction=split_fraction)
    result = analyze_pack(pack)
    return {
        "meta": pack["meta"],
        "splitTimestamp": pack["splitTimestamp"],
        "accountsCount": len(pack["accounts"]),
        "benchmarkReport": result["benchmarkReport"],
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
