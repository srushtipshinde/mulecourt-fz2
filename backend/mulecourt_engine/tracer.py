from __future__ import annotations

from collections import deque
from typing import Any
from .prosecutor import parse_ts_ms


def compute_tri_accounting_range(own_before: float, victim_in: float, total_outflow: float, current_balance: float, disputed_amount: float, account_id: str) -> dict[str, Any]:
    total_pool = max(1.0, own_before + victim_in)
    fifo_onward = min(victim_in, max(0.0, total_outflow - own_before))
    fifo_in = max(0.0, victim_in - fifo_onward)

    pro_onward = min(victim_in, round(total_outflow * (victim_in / total_pool)))
    pro_in = max(0.0, victim_in - pro_onward)

    lifo_onward = min(victim_in, total_outflow)
    lifo_in = max(0.0, victim_in - lifo_onward)

    min_on, max_on = min(fifo_onward, pro_onward, lifo_onward), max(fifo_onward, pro_onward, lifo_onward)
    min_in, max_in = min(fifo_in, pro_in, lifo_in), max(fifo_in, pro_in, lifo_in)
    suggested_lien = max(0, round(min(pro_in, current_balance, disputed_amount)))

    return {
        "accountId": account_id,
        "ownFundsBefore": own_before,
        "victimFundsIn": victim_in,
        "totalOutflow": total_outflow,
        "remainingBalance": current_balance,
        "views": [
            {"method": "First in, first out (FIFO)", "victimSentOnward": round(fifo_onward), "victimStillInAccount": round(fifo_in)},
            {"method": "Pro-rata (proportional)", "victimSentOnward": round(pro_onward), "victimStillInAccount": round(pro_in)},
            {"method": "Last in, first out (LIFO)", "victimSentOnward": round(lifo_onward), "victimStillInAccount": round(lifo_in)},
        ],
        "certainRangeOnward": [round(min_on), round(max_on)],
        "certainRangeInAccount": [round(min_in), round(max_in)],
        "suggestedLien": suggested_lien,
        "lienPolicyNote": f"Pro-rata policy recommends holding Rs {suggested_lien:,} (capped at balance Rs {round(current_balance):,} and disputed Rs {round(disputed_amount):,}).",
    }


def compute_victim_money_propagation(accounts: list[dict[str, Any]], transactions: list[dict[str, Any]]) -> dict[str, float]:
    sorted_tx = sorted(transactions, key=lambda t: parse_ts_ms(t["timestamp"]))
    acct_map = {a["id"]: a for a in accounts}
    victim_in: dict[str, float] = {}
    tainted_pool: dict[str, float] = {}

    for tx in sorted_tx:
        if tx.get("isComplaintLinked"):
            tainted_pool[tx["to"]] = tainted_pool.get(tx["to"], 0.0) + tx["amount"]
            victim_in[tx["to"]] = victim_in.get(tx["to"], 0.0) + tx["amount"]
        elif tainted_pool.get(tx["from"], 0.0) > 0:
            frm = acct_map.get(tx["from"])
            if frm and frm.get("groundTruth") == "innocent_recipient":
                continue
            moved = min(tainted_pool[tx["from"]], tx["amount"])
            if moved > 0:
                tainted_pool[tx["from"]] -= moved
                tainted_pool[tx["to"]] = tainted_pool.get(tx["to"], 0.0) + moved
                victim_in[tx["to"]] = victim_in.get(tx["to"], 0.0) + moved
    return victim_in


def trace_account_range(account: dict[str, Any], accounts: list[dict[str, Any]], transactions: list[dict[str, Any]]) -> dict[str, Any] | None:
    if not account.get("inDataset"):
        return None
    v_map = compute_victim_money_propagation(accounts, transactions)
    v_in = v_map.get(account["id"], 0.0)
    if v_in <= 0:
        return None
    outflow = sum(t["amount"] for t in transactions if t["from"] == account["id"])
    return compute_tri_accounting_range(account["openingBalance"], v_in, outflow, account["currentBalance"], v_in, account["id"])


def run_recursive_trace(seed_account_id: str, accounts: list[dict[str, Any]], transactions: list[dict[str, Any]], devices: list[dict[str, Any]], max_depth: int = 4, max_hops: int = 18) -> dict[str, Any]:
    acct_map = {a["id"]: a for a in accounts}
    hops: list[dict[str, Any]] = []
    data_gaps: list[str] = []
    visited_tx: set[str] = set()

    def has_shared_dev(aid: str) -> bool:
        return any(aid in d["linkedAccountIds"] and len(d["linkedAccountIds"]) > 1 for d in devices)

    def pick_trigger(tx: dict[str, Any], peer_id: str) -> str | None:
        if tx.get("isComplaintLinked"):
            return "Known fraud association"
        if has_shared_dev(tx["from"]) or has_shared_dev(tx["to"]):
            return "Shared infrastructure"
        peer = acct_map.get(peer_id)
        if peer and peer["baseline"]["dormantDaysBeforeSpike"] >= 21:
            return "Historical deviation"
        t_ms = parse_ts_ms(tx["timestamp"])
        rapid = any(
            o["id"] != tx["id"] and (o["from"] == peer_id or o["to"] == peer_id) and abs(parse_ts_ms(o["timestamp"]) - t_ms) <= 3600000
            for o in transactions
        )
        if rapid and tx["amount"] >= 5000:
            return "Rapid pass-through"
        if tx.get("crossBankGap"):
            return "New beneficiary"
        return None

    for direction in ("upstream", "downstream"):
        q: deque[tuple[str, int]] = deque([(seed_account_id, 0)])
        seen = {seed_account_id}
        while q and len(hops) < max_hops:
            aid, depth = q.popleft()
            if depth >= max_depth:
                continue
            edges = (
                sorted((t for t in transactions if t["to"] == aid), key=lambda t: t["amount"], reverse=True)
                if direction == "upstream"
                else sorted((t for t in transactions if t["from"] == aid), key=lambda t: parse_ts_ms(t["timestamp"]))
            )
            for tx in edges:
                key = f"{direction}:{tx['id']}"
                if len(hops) >= max_hops or key in visited_tx:
                    continue
                peer_id = tx["from"] if direction == "upstream" else tx["to"]
                trigger = pick_trigger(tx, peer_id)
                if not trigger:
                    continue
                visited_tx.add(key)
                peer = acct_map.get(peer_id)
                is_gap = bool(tx.get("crossBankGap") or (peer and not peer.get("inDataset")))
                hops.append({
                    "step": len(hops) + 1, "direction": direction, "txId": tx["id"],
                    "fromId": tx["from"], "toId": tx["to"], "amount": tx["amount"],
                    "timestamp": tx["timestamp"], "trigger": trigger,
                    "confirmed": not tx.get("inferred"), "crossBankGap": is_gap,
                    "gapReason": f"Cross-bank boundary at {peer_id}: dataset visibility ends here." if is_gap else None,
                })
                if is_gap and direction == "downstream":
                    data_gaps.append(f"Rs {tx['amount']:,} moved via {tx['id']} to {tx['to']} (off-dataset bank boundary).")
                elif not is_gap and peer and peer.get("inDataset") and peer_id not in seen:
                    seen.add(peer_id)
                    q.append((peer_id, depth + 1))

    conf_amt = sum(h["amount"] for h in hops if h["confirmed"] and not h["crossBankGap"])
    gap_amt = sum(h["amount"] for h in hops if h["crossBankGap"])
    cov = round((conf_amt / (conf_amt + gap_amt)) * 100) if (conf_amt + gap_amt) > 0 else 100

    return {"seedAccountId": seed_account_id, "seedTxId": hops[0]["txId"] if hops else None, "maxDepthReached": max_depth if hops else 0, "hops": hops, "dataGaps": data_gaps, "traceCoveragePct": cov}
