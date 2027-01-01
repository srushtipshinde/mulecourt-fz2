from __future__ import annotations

import math
from datetime import datetime
from typing import Any

FEATURE_NAMES = [
    "rapid_pass_through",
    "pass_through_ratio",
    "fan_in_out_degree",
    "dormancy_wakeup",
    "off_hour_ratio",
    "shared_device_flag",
    "ncrp_complaint_flag",
    "repeat_payer_ratio",
    "historical_active_log",
]


def parse_ts_ms(ts: str) -> float:
    return datetime.fromisoformat(ts).timestamp() * 1000.0


def compute_account_flow_stats(account_id: str, transactions: list[dict[str, Any]]) -> dict[str, Any]:
    incoming = sorted((t for t in transactions if t["to"] == account_id), key=lambda t: parse_ts_ms(t["timestamp"]))
    outgoing = sorted((t for t in transactions if t["from"] == account_id), key=lambda t: parse_ts_ms(t["timestamp"]))

    inflow_total = sum(t["amount"] for t in incoming)
    outflow_total = sum(t["amount"] for t in outgoing)
    unique_senders = len({t["from"] for t in incoming})
    unique_recipients = len({t["to"] for t in outgoing})
    pass_through_ratio = min(1.0, outflow_total / inflow_total) if inflow_total > 0 else 0.0

    min_turnaround_minutes: float | None = None
    for inc in incoming:
        t_in = parse_ts_ms(inc["timestamp"])
        for out in outgoing:
            t_out = parse_ts_ms(out["timestamp"])
            if t_out >= t_in:
                diff = (t_out - t_in) / 60000.0
                if min_turnaround_minutes is None or diff < min_turnaround_minutes:
                    min_turnaround_minutes = diff

    all_tx = incoming + outgoing
    off_hour_count = 0
    for t in all_tx:
        hr = datetime.fromisoformat(t["timestamp"]).hour
        if hr < 8 or hr >= 21:
            off_hour_count += 1
    off_hour_ratio = off_hour_count / len(all_tx) if all_tx else 0.0
    complaint_count = sum(1 for t in all_tx if t.get("isComplaintLinked"))

    return {
        "incoming": incoming,
        "outgoing": outgoing,
        "inflowTotal": inflow_total,
        "outflowTotal": outflow_total,
        "uniqueSenders": unique_senders,
        "uniqueRecipients": unique_recipients,
        "passThroughRatio": pass_through_ratio,
        "minTurnaroundMinutes": min_turnaround_minutes,
        "offHourRatio": off_hour_ratio,
        "complaintCount": complaint_count,
    }


def extract_features(account: dict[str, Any], transactions: list[dict[str, Any]], devices: list[dict[str, Any]], sessions: list[dict[str, Any]]) -> list[float]:
    stats = compute_account_flow_stats(account["id"], transactions)
    mt = stats["minTurnaroundMinutes"]
    rapid_pass = (1.0 - mt / 30.0) if (mt is not None and mt <= 30) else 0.0
    fan_deg = min(1.0, (stats["uniqueSenders"] + stats["uniqueRecipients"]) / 12.0)
    base = account["baseline"]
    spike = (stats["inflowTotal"] / base["avgDailyInflow"]) if base["avgDailyInflow"] > 0 else 1.0
    dormancy = 1.0 if (base["dormantDaysBeforeSpike"] >= 21 and spike >= 4) else 0.0
    shared_dev = 1.0 if any(account["id"] in d["linkedAccountIds"] and len(d["linkedAccountIds"]) > 1 for d in devices) else 0.0
    proxy_flag = 0.25 if any(s["accountId"] == account["id"] and s.get("isVpnOrProxy") for s in sessions) else 0.0
    cmp_flag = 1.0 if stats["complaintCount"] > 0 else 0.0
    hist_log = min(1.0, math.log1p(base["historicalActiveDays"]) / math.log1p(1000))
    return [
        rapid_pass,
        stats["passThroughRatio"],
        fan_deg,
        dormancy,
        min(1.0, stats["offHourRatio"] + proxy_flag * 0.2),
        shared_dev,
        cmp_flag,
        base["repeatPayerRatio"],
        hist_log,
    ]


def _sigmoid(z: float) -> float:
    if z > 20:
        return 1.0
    if z < -20:
        return 0.0
    return 1.0 / (1.0 + math.exp(-z))


def train_risk_classifier(train_accounts: list[dict[str, Any]], transactions: list[dict[str, Any]], devices: list[dict[str, Any]], sessions: list[dict[str, Any]]) -> dict[str, Any]:
    usable = [
        a for a in train_accounts
        if a.get("inDataset")
        and a["id"] != "ACC-VICTIM-01"
        and not a["id"].startswith("SIM-VICTIM-")
        and a.get("groundTruth") in {"mule", "mixed_hijacked", "legit", "innocent_recipient"}
    ]
    if len(usable) < 4:
        return {"weights": [1.2, 0.8, 0.9, 1.5, 0.7, 1.4, 2.0, -1.2, -1.0], "bias": -0.4, "means": [0.3] * len(FEATURE_NAMES), "stds": [0.35] * len(FEATURE_NAMES), "trainSamples": len(usable), "trainedOnSplit": False}

    X = [extract_features(a, transactions, devices, sessions) for a in usable]
    y = [1.0 if a["groundTruth"] in {"mule", "mixed_hijacked"} else 0.0 for a in usable]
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

    return {"weights": weights, "bias": bias, "means": means, "stds": stds, "trainSamples": n, "trainedOnSplit": True}


def evaluate_prosecutor(account: dict[str, Any], transactions: list[dict[str, Any]], devices: list[dict[str, Any]], sessions: list[dict[str, Any]], trained_model: dict[str, Any] | None = None) -> dict[str, Any]:
    if not account.get("inDataset"):
        return {"accountId": account["id"], "rulesFlagged": False, "rulesTriggered": [], "mlScore": 0, "riskScore": 0, "shapReasons": [], "expansionTriggers": []}

    stats = compute_account_flow_stats(account["id"], transactions)
    rules_triggered: list[str] = []
    triggers: list[str] = []
    shap_reasons: list[dict[str, Any]] = []

    mt = stats["minTurnaroundMinutes"]
    if mt is not None and mt <= 30 and stats["passThroughRatio"] >= 0.7:
        rules_triggered.append(f"Rapid pass-through ({round(mt)}m turnaround, {round(stats['passThroughRatio'] * 100)}% moved onward)")
        triggers.append("Rapid pass-through")
        shap_reasons.append({"feature": "min_turnaround_minutes", "impact": 22, "detail": f"Funds forwarded in {round(mt)} min."})
    else:
        shap_reasons.append({"feature": "min_turnaround_minutes", "impact": -6, "detail": "No sub-30 minute pass-through spike."})

    if stats["uniqueSenders"] >= 5 or stats["uniqueRecipients"] >= 4:
        rules_triggered.append(f"High counterparty fan ({stats['uniqueSenders']} senders -> {stats['uniqueRecipients']} recipients)")
        triggers.append("Velocity or splitting")
        shap_reasons.append({"feature": "fan_in_out_degree", "impact": 18, "detail": f"{stats['uniqueSenders']} senders and {stats['uniqueRecipients']} recipients."})

    base = account["baseline"]
    spike = (stats["inflowTotal"] / base["avgDailyInflow"]) if base["avgDailyInflow"] > 0 else 1.0
    if base["dormantDaysBeforeSpike"] >= 21 and spike >= 4:
        rules_triggered.append(f"Dormancy break ({base['dormantDaysBeforeSpike']}d idle -> {spike:.1f}x daily inflow)")
        triggers.append("Historical deviation")
        shap_reasons.append({"feature": "dormancy_spike_ratio", "impact": 24, "detail": f"Idle {base['dormantDaysBeforeSpike']} days before {spike:.1f}x surge."})
    elif spike >= 10 and base["historicalActiveDays"] > 60:
        rules_triggered.append(f"Sharp baseline deviation ({spike:.1f}x daily inflow)")
        triggers.append("Historical deviation")
        shap_reasons.append({"feature": "baseline_inflow_zscore", "impact": 16, "detail": f"Inflow {spike:.1f}x baseline."})
    else:
        shap_reasons.append({"feature": "historical_stability", "impact": -8, "detail": f"{base['historicalActiveDays']} active days without dormancy wake-up."})

    shared_devs = [d for d in devices if account["id"] in d["linkedAccountIds"] and len(d["linkedAccountIds"]) > 1]
    if shared_devs:
        rules_triggered.append(f"Shared device fingerprint ({', '.join(d['id'] for d in shared_devs)})")
        triggers.append("Shared infrastructure")
        shap_reasons.append({"feature": "shared_device_degree", "impact": 20, "detail": f"Device shared across {len(shared_devs[0]['linkedAccountIds'])} accounts."})

    proxy_ses = [s for s in sessions if s["accountId"] == account["id"] and s.get("isVpnOrProxy")]
    if proxy_ses:
        rules_triggered.append(f"VPN / Proxy session IP ({proxy_ses[0]['ip']}) — supporting signal only")
        triggers.append("Shared infrastructure")
        shap_reasons.append({"feature": "proxy_ip_signal", "impact": 9, "detail": "VPN/proxy session (requires corroboration)."})

    if stats["offHourRatio"] >= 0.45 and stats["inflowTotal"] > 0:
        rules_triggered.append(f"Off-hour transaction burst ({round(stats['offHourRatio'] * 100)}% outside 08:00-21:00)")
        triggers.append("New beneficiary")
        shap_reasons.append({"feature": "off_hour_ratio", "impact": 14, "detail": "Late night / early morning transfers."})

    if stats["complaintCount"] > 0:
        rules_triggered.append(f"Direct NCRP victim complaint link ({stats['complaintCount']} transfer(s))")
        triggers.append("Known fraud association")
        shap_reasons.append({"feature": "ncrp_complaint_link", "impact": 28, "detail": "Linked directly to NCRP complaint."})

    if base["repeatPayerRatio"] < 0.3:
        shap_reasons.append({"feature": "repeat_payer_ratio", "impact": 11, "detail": "Low repeat payer ratio."})
    elif base["repeatPayerRatio"] >= 0.75:
        shap_reasons.append({"feature": "repeat_payer_ratio", "impact": -9, "detail": "High repeat payer ratio."})

    if trained_model and trained_model.get("trainedOnSplit"):
        raw = extract_features(account, transactions, devices, sessions)
        z_tot = trained_model["bias"]
        contribs = []
        for j, fname in enumerate(FEATURE_NAMES):
            std_v = (raw[j] - trained_model["means"][j]) / trained_model["stds"][j]
            c_log = trained_model["weights"][j] * std_v
            z_tot += c_log
            contribs.append({"feature": fname, "impact": round(c_log * 14), "detail": f"Observed {raw[j]:.2f} vs train mean {trained_model['means'][j]:.2f}."})
        ml_score = max(2, min(99, round(_sigmoid(z_tot) * 100)))
        final_shap = sorted(contribs, key=lambda r: abs(r["impact"]), reverse=True)[:6]
    else:
        raw_score = 26 + sum(r["impact"] for r in shap_reasons)
        ml_score = max(2, min(99, round(raw_score)))
        final_shap = sorted(shap_reasons, key=lambda r: abs(r["impact"]), reverse=True)

    rules_flagged = (
        len(rules_triggered) >= 2
        or stats["complaintCount"] > 0
        or len(shared_devs) > 0
        or (mt is not None and mt <= 30 and stats["uniqueSenders"] >= 4)
    )
    risk_score = max(ml_score, min(98, ml_score + 6) if rules_flagged else ml_score)

    return {
        "accountId": account["id"],
        "rulesFlagged": rules_flagged,
        "rulesTriggered": rules_triggered,
        "mlScore": ml_score,
        "riskScore": risk_score,
        "shapReasons": final_shap,
        "expansionTriggers": list(dict.fromkeys(triggers)),
    }
