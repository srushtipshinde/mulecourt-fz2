from __future__ import annotations

from typing import Any
from .prosecutor import compute_account_flow_stats

PROFILE_SPECS = [
    {"profile": "Small Merchant", "kinds": {"gst_invoice"}, "minRepeat": 0.55, "minBiz": 0.70, "minHist": 90, "breaks": "First-time senders, short history (<90d), shared device, or missing GST invoices."},
    {"profile": "Chit-Fund Organiser", "kinds": {"chit_member_list"}, "minRepeat": 0.80, "minBiz": 0.55, "minHist": 120, "breaks": "Payout goes to non-member or unverified member roster."},
    {"profile": "Rent / PG Collector", "kinds": {"rent_ledger"}, "minRepeat": 0.75, "minBiz": 0.50, "minHist": 90, "breaks": "Sudden unrelated amounts from strangers outside verified tenant deeds."},
    {"profile": "Salary / Vendor Payout", "kinds": {"payroll_register"}, "minRepeat": 0.80, "minBiz": 0.70, "minHist": 90, "breaks": "New recipients each cycle or missing payroll register."},
    {"profile": "Family / Hostel Pooling", "kinds": {"family_kyc_link"}, "minRepeat": 0.85, "minBiz": 0.40, "minHist": 60, "breaks": "No shared history before incident or unknown external recipients."},
    {"profile": "Marketplace / Freelancer", "kinds": {"marketplace_settlement"}, "minRepeat": 0.65, "minBiz": 0.60, "minHist": 90, "breaks": "Dormant account jumping to overnight high-volume pass-through."},
]


def evaluate_defence(account: dict[str, Any], transactions: list[dict[str, Any]], corroborations: list[dict[str, Any]], devices: list[dict[str, Any]]) -> dict[str, Any]:
    if not account.get("inDataset"):
        return {"accountId": account["id"], "totalFlaggedValue": 0, "supportedFlaggedValue": 0, "unexplainedShare": 1.0, "outcome": "Insufficient evidence", "bestProfile": None, "allProfiles": [], "antiSpoofWarnings": ["Account lies outside dataset boundary (cross-bank gap)."], "moneyPools": [], "complaintOverrideActive": False}

    stats = compute_account_flow_stats(account["id"], transactions)
    acct_corrs = [c for c in corroborations if c["accountId"] == account["id"]]
    shared_devs = [d for d in devices if account["id"] in d["linkedAccountIds"] and len(d["linkedAccountIds"]) > 1]

    incoming = stats["incoming"]
    total_flagged = stats["inflowTotal"] if stats["inflowTotal"] > 0 else stats["outflowTotal"]
    direct_cmp = any(c["kind"] == "victim_ncrp_complaint" and c["currentlyVerified"] and c["contradictsClaim"] for c in acct_corrs)
    complaint_override = direct_cmp or any(t.get("isComplaintLinked") for t in incoming)

    money_pools: list[dict[str, Any]] = []
    supported_val = 0.0
    contradicted_val = 0.0

    for tx in incoming:
        cid = tx.get("corroborationId")
        linked = next((c for c in acct_corrs if c["id"] == cid), None) if cid else None
        if tx.get("isComplaintLinked") and (not linked or not linked["currentlyVerified"]):
            contradicted_val += tx["amount"]
            money_pools.append({"poolLabel": f"{tx['id']} ({tx['from']} -> Rs {tx['amount']:,})", "amount": tx["amount"], "status": "Contradicted", "reason": f"Linked to NCRP complaint {tx.get('complaintId') or ''} without verified innocent proof."})
        elif linked and linked["currentlyVerified"] and not linked["contradictsClaim"]:
            supported_val += tx["amount"]
            money_pools.append({"poolLabel": f"{tx['id']} ({tx['from']} -> Rs {tx['amount']:,})", "amount": tx["amount"], "status": "Supported", "reason": f"Backed by verified record: {linked['title']}."})
        else:
            money_pools.append({"poolLabel": f"{tx['id']} ({tx['from']} -> Rs {tx['amount']:,})", "amount": tx["amount"], "status": "Unexplained", "reason": f"Record \"{linked['title']}\" not yet verified." if linked else "No independent corroboration for this transfer."})

    supported_val = min(supported_val, total_flagged)
    unexplained_share = max(0.0, min(1.0, 1.0 - supported_val / total_flagged)) if total_flagged > 0 else 0.0

    base = account["baseline"]
    all_profiles: list[dict[str, Any]] = []
    for spec in PROFILE_SPECS:
        anti_spoof: list[str] = []
        beh_ok = base["businessHourRatio"] >= spec["minBiz"] and base["dormantDaysBeforeSpike"] < 21
        beh_score = (0.6 if base["businessHourRatio"] >= spec["minBiz"] else 0.2) + (0.4 if base["dormantDaysBeforeSpike"] < 21 else 0.0)
        if base["dormantDaysBeforeSpike"] >= 21:
            anti_spoof.append(f"Dormant {base['dormantDaysBeforeSpike']}d before spike — sudden wake-up cannot rely on merchant camouflage.")

        hist_ok = base["historicalActiveDays"] >= spec["minHist"]
        rep_ok = base["repeatPayerRatio"] >= spec["minRepeat"]
        no_shared = len(shared_devs) == 0
        rel_ok = hist_ok and rep_ok and no_shared
        rel_score = (0.35 if hist_ok else 0.1) + (0.35 if rep_ok else 0.1) + (0.3 if no_shared else 0.0)
        if not hist_ok:
            anti_spoof.append(f"Insufficient history ({base['historicalActiveDays']}d vs {spec['minHist']}d required).")
        if not no_shared:
            anti_spoof.append(f"Shared mule device ({', '.join(d['id'] for d in shared_devs)}) breaks single-owner test.")

        matching = [c for c in acct_corrs if c["kind"] in spec["kinds"]]
        verified = [c for c in matching if c["currentlyVerified"] and not c["contradictsClaim"]]
        contradicted = [c for c in matching if c["contradictsClaim"]]
        corr_ok = len(verified) > 0 and len(contradicted) == 0
        corr_score = min(1.0, supported_val / max(total_flagged, 1.0)) if corr_ok else 0.0
        if contradicted:
            anti_spoof.append(contradicted[0]["description"])

        fit_score = max(0, min(100, round((beh_score * 0.25 + rel_score * 0.30 + corr_score * 0.45) * 100 - len(anti_spoof) * 14)))
        all_profiles.append({
            "profile": spec["profile"],
            "fitScore": fit_score,
            "explainedAmount": supported_val if corr_ok else 0,
            "axisChecks": [
                {"axis": "A / Behaviour", "passed": beh_ok, "score": beh_score, "detail": f"Business-hour {round(base['businessHourRatio']*100)}%, dormancy {base['dormantDaysBeforeSpike']}d."},
                {"axis": "B / Relationships", "passed": rel_ok, "score": rel_score, "detail": f"Repeat payers {round(base['repeatPayerRatio']*100)}%, history {base['historicalActiveDays']}d, shared devices {len(shared_devs)}."},
                {"axis": "C / Corroboration", "passed": corr_ok, "score": corr_score, "detail": f"Verified: {verified[0]['title']}" if corr_ok else ("Contradicted" if contradicted else "Pending or missing independent record.")},
            ],
            "antiSpoofFailures": anti_spoof,
            "whatBreaksIt": spec["breaks"],
        })

    all_profiles.sort(key=lambda p: p["fitScore"], reverse=True)
    best_profile = all_profiles[0] if all_profiles else None

    has_contradiction = contradicted_val > 0 or any(c["contradictsClaim"] and c["currentlyVerified"] for c in acct_corrs) or (account["claimedRole"] == "Small Merchant" and any(c["contradictsClaim"] for c in acct_corrs))
    if total_flagged == 0:
        outcome = "Insufficient evidence"
    elif has_contradiction and supported_val == 0:
        outcome = "Contradicted"
    elif unexplained_share <= 0.05 and not has_contradiction:
        outcome = "Supported"
    elif supported_val > 0 and unexplained_share < 0.95:
        outcome = "Partially supported"
    elif has_contradiction:
        outcome = "Contradicted"
    else:
        outcome = "Insufficient evidence"

    anti_warnings = list(dict.fromkeys(
        best_profile["antiSpoofFailures"] if (best_profile and account["claimedRole"] == best_profile["profile"])
        else [w for p in all_profiles if p["profile"] == account["claimedRole"] for w in p["antiSpoofFailures"]]
    ))

    return {
        "accountId": account["id"],
        "totalFlaggedValue": total_flagged,
        "supportedFlaggedValue": supported_val,
        "unexplainedShare": unexplained_share,
        "outcome": outcome,
        "bestProfile": best_profile,
        "allProfiles": all_profiles,
        "antiSpoofWarnings": anti_warnings,
        "moneyPools": money_pools,
        "complaintOverrideActive": complaint_override,
    }
