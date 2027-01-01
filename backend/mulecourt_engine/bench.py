from __future__ import annotations

import time
import xml.sax.saxutils as xmlutil
from typing import Any

from .defence import evaluate_defence
from .prosecutor import evaluate_prosecutor, parse_ts_ms, train_risk_classifier
from .tracer import run_recursive_trace, trace_account_range


def compute_bench_verdict(prosecutor: dict[str, Any], defence: dict[str, Any]) -> tuple[str, str]:
    high_risk = prosecutor["riskScore"] >= 60 or prosecutor["rulesFlagged"]
    high_unexp = defence["unexplainedShare"] >= 0.35

    if defence["complaintOverrideActive"] and defence["outcome"] != "Supported":
        return "Urgent review", f"Direct NCRP complaint linkage with {round(defence['unexplainedShare']*100)}% unexplained value."
    if defence["outcome"] == "Contradicted" and prosecutor["riskScore"] >= 55:
        return "Urgent review", f"Prosecutor risk {prosecutor['riskScore']}/100 and contradicted claim."
    if defence["outcome"] == "Supported" and defence["unexplainedShare"] <= 0.05:
        if defence["complaintOverrideActive"]:
            return "Watch", "Transaction-level proof explains value, but upstream complaint link remains retained."
        return "Clear", f"Money-level Defence explains 100% of inflows (U = 0%)."
    if defence["outcome"] == "Partially supported":
        return ("Review" if (high_unexp or high_risk) else "Watch"), f"Mixed funds: {round(defence['unexplainedShare']*100)}% remains unresolved."
    if high_risk and high_unexp:
        severe = prosecutor["riskScore"] >= 80 or (prosecutor["riskScore"] >= 70 and len(defence["antiSpoofWarnings"]) > 0)
        return ("Urgent review" if severe else "Review"), f"Prosecutor risk {prosecutor['riskScore']}/100 and {round(defence['unexplainedShare']*100)}% unexplained."
    if high_unexp:
        return "Watch", "Lacks independent corroboration; monitor before action."
    return "Clear", "Low Prosecutor risk and consistent verified activity."


def compute_one_question(account: dict[str, Any], transactions: list[dict[str, Any]], corroborations: list[dict[str, Any]], devices: list[dict[str, Any]], prosecutor: dict[str, Any], current_defence: dict[str, Any], current_verdict: str) -> dict[str, Any]:
    candidates = [c for c in corroborations if c["accountId"] == account["id"] and not c.get("contradictsClaim")]
    if not candidates:
        return {"hasQuestion": False, "questionText": "Collect cross-bank or identity proof for manual review.", "targetCorroborationId": None, "targetTitle": "None", "currentU": current_defence["unexplainedShare"], "currentVerdict": current_verdict, "ifTrueU": current_defence["unexplainedShare"], "ifTrueVerdict": current_verdict, "ifFalseU": current_defence["unexplainedShare"], "ifFalseVerdict": current_verdict, "leverageDeltaU": 0.0}

    best: tuple[float, dict[str, Any]] | None = None
    for cand in candidates:
        c_true = [{**c, "currentlyVerified": True} if c["id"] == cand["id"] else c for c in corroborations]
        d_true = evaluate_defence(account, transactions, c_true, devices)
        v_true, _ = compute_bench_verdict(prosecutor, d_true)

        c_false = [{**c, "currentlyVerified": False} if c["id"] == cand["id"] else c for c in corroborations]
        d_false = evaluate_defence(account, transactions, c_false, devices)
        v_false, _ = compute_bench_verdict(prosecutor, d_false)

        delta_u = abs(d_false["unexplainedShare"] - d_true["unexplainedShare"])
        flips = v_true != v_false
        score = delta_u + (0.5 if flips else 0.0) + (0.25 if not cand["currentlyVerified"] else 0.0)
        res = {
            "hasQuestion": delta_u > 0.01 or flips,
            "questionText": f"Verify \"{cand['title']}\": if confirmed, U moves from {round(current_defence['unexplainedShare']*100)}% to {round(d_true['unexplainedShare']*100)}% ({v_true}).",
            "targetCorroborationId": cand["id"],
            "targetTitle": cand["title"],
            "currentU": current_defence["unexplainedShare"],
            "currentVerdict": current_verdict,
            "ifTrueU": d_true["unexplainedShare"],
            "ifTrueVerdict": v_true,
            "ifFalseU": d_false["unexplainedShare"],
            "ifFalseVerdict": v_false,
            "leverageDeltaU": delta_u,
        }
        if best is None or score > best[0]:
            best = (score, res)
    return best[1]


def analyze_pack(pack: dict[str, Any]) -> dict[str, Any]:
    accounts = pack["accounts"]
    transactions = pack["transactions"]
    devices = pack["devices"]
    corroborations = pack["corroborations"]
    sessions = pack["sessions"]

    split_ts = pack.get("splitTimestamp")
    if pack.get("isTimeSplit") and split_ts:
        split_ms = parse_ts_ms(split_ts)
        train_accts = [
            a for a in accounts
            if a.get("inDataset") and min((parse_ts_ms(t["timestamp"]) for t in transactions if t["from"] == a["id"] or t["to"] == a["id"]), default=split_ms) < split_ms
        ]
    else:
        train_accts = accounts

    model = train_risk_classifier(train_accts, transactions, devices, sessions)
    t0 = time.perf_counter()
    analyses: list[dict[str, Any]] = []
    for acc in accounts:
        pros = evaluate_prosecutor(acc, transactions, devices, sessions, model)
        defn = evaluate_defence(acc, transactions, corroborations, devices)
        tr = trace_account_range(acc, accounts, transactions)
        rec = run_recursive_trace(acc["id"], accounts, transactions, devices)
        verdict, reason = compute_bench_verdict(pros, defn)
        oq = compute_one_question(acc, transactions, corroborations, devices, pros, defn, verdict)
        analyses.append({"account": acc, "prosecutor": pros, "defence": defn, "traceRange": tr, "recursiveTrace": rec, "verdict": verdict, "verdictReason": reason, "oneQuestion": oq})
    latency_ms = max(0.2, (time.perf_counter() - t0) * 1000.0)

    return {"analyses": analyses, "freezePlan": compute_freeze_plan(analyses), "benchmarkReport": build_benchmark_report(analyses, transactions, latency_ms, split_ts)}


def compute_freeze_plan(analyses: list[dict[str, Any]]) -> dict[str, Any]:
    known_labels = {"mule", "mixed_hijacked", "legit", "innocent_recipient"}
    items = []
    legacy_locked = 0.0
    legacy_inno = 0.0
    prec_total = 0.0
    prec_not_held = 0.0
    has_eval_labels = False

    for c in analyses:
        acc = c["account"]
        if not acc.get("inDataset") or acc["id"] == "ACC-VICTIM-01" or acc["id"].startswith("SIM-VICTIM-"):
            continue
        if not (c["prosecutor"]["rulesFlagged"] or c["prosecutor"]["riskScore"] >= 55 or c["traceRange"]):
            continue
        bal = acc["currentBalance"]
        truth = acc.get("groundTruth")
        leg_trig = c["prosecutor"]["rulesFlagged"] or c["prosecutor"]["riskScore"] >= 60
        full_lock = bal if leg_trig else 0
        traced_rem = c["traceRange"]["views"][1]["victimStillInAccount"] if c["traceRange"] else 0
        if leg_trig:
            legacy_locked += full_lock
            if truth in known_labels:
                has_eval_labels = True
                inno_port = bal if truth in {"legit", "innocent_recipient"} else max(0, bal - traced_rem)
                legacy_inno += inno_port

        if c["verdict"] in {"Clear", "Watch"}:
            lien = 0
            rat = f"Cleared / Watch by Defence; Rs {bal:,} not held."
        elif c["traceRange"] and c["traceRange"]["suggestedLien"] > 0:
            disputed = c["traceRange"]["victimFundsIn"]
            lien = max(0, min(c["traceRange"]["suggestedLien"], bal, disputed))
            rat = f"Pro-rata traced lien (Rs {lien:,} of Rs {bal:,}, capped at disputed Rs {disputed:,})."
        else:
            lien = 0
            rat = "Hold Rs 0 until victim-complaint money is traced to this account."

        not_held = max(0, full_lock - lien)
        prec_total += lien
        prec_not_held += not_held
        items.append({"accountId": acc["id"], "accountName": acc["displayName"], "currentBalance": bal, "fullFreezeLockup": full_lock, "precisionLien": lien, "fundsNotHeld": not_held, "rationale": rat})

    return {
        "hasEvaluationLabels": has_eval_labels,
        "legacyFullFreezeTotalLocked": round(legacy_locked),
        "legacyInnocentLocked": round(legacy_inno) if has_eval_labels else None,
        "precisionTotalLien": round(prec_total),
        "precisionFundsNotHeld": round(prec_not_held),
        "items": sorted(items, key=lambda x: x["fullFreezeLockup"], reverse=True),
    }


def build_benchmark_report(analyses: list[dict[str, Any]], transactions: list[dict[str, Any]], latency_ms: float, split_ts: str | None) -> dict[str, Any]:
    known_labels = {"mule", "mixed_hijacked", "legit", "innocent_recipient"}
    usable = [
        a for a in analyses
        if a["account"].get("inDataset")
        and a["account"]["id"] != "ACC-VICTIM-01"
        and not a["account"]["id"].startswith("SIM-VICTIM-")
    ]
    if split_ts:
        split_ms = parse_ts_ms(split_ts)
        train_c = sum(
            1 for a in usable
            if a["account"].get("groundTruth") in known_labels
            and min((parse_ts_ms(t["timestamp"]) for t in transactions if t["from"] == a["account"]["id"] or t["to"] == a["account"]["id"]), default=split_ms) < split_ms
        )
        eval_all = [a for a in usable if min((parse_ts_ms(t["timestamp"]) for t in transactions if t["from"] == a["account"]["id"] or t["to"] == a["account"]["id"]), default=split_ms) >= split_ms]
    else:
        train_c = 0
        eval_all = usable

    eval_labeled = [a for a in eval_all if a["account"].get("groundTruth") in known_labels]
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


def export_graphml(analyses: list[dict[str, Any]], transactions: list[dict[str, Any]]) -> str:
    nodes = "\n".join(
        f'    <node id="{xmlutil.escape(a["account"]["id"])}"><data key="d_label">{xmlutil.escape(a["account"]["displayName"])}</data><data key="d_verdict">{xmlutil.escape(a["verdict"])}</data></node>'
        for a in analyses
    )
    edges = "\n".join(
        f'    <edge id="{xmlutil.escape(t["id"])}" source="{xmlutil.escape(t["from"])}" target="{xmlutil.escape(t["to"])}"><data key="e_amount">{t["amount"]}</data></edge>'
        for t in transactions
    )
    return f'<?xml version="1.0" encoding="UTF-8"?>\n<graphml xmlns="http://graphml.graphdrawing.org/xmlns">\n  <key id="d_label" for="node" attr.name="label" attr.type="string"/>\n  <key id="d_verdict" for="node" attr.name="verdict" attr.type="string"/>\n  <key id="e_amount" for="edge" attr.name="amount_inr" attr.type="double"/>\n  <graph id="MuleCourt" edgedefault="directed">\n{nodes}\n{edges}\n  </graph>\n</graphml>'
