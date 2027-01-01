from __future__ import annotations

import csv
import io
import json
from datetime import datetime
from typing import Any

CITIES = ["Pune", "Delhi", "Jaipur", "Nagpur", "Bengaluru", "Noida", "Surat", "Kolkata"]
BANKS = ["AXIS-SIM", "SBI-SIM", "HDFC-SIM", "ICICI-SIM"]


def _imul32(a: int, b: int) -> int:
    """Exact JS Math.imul(a, b) signed 32-bit multiply."""
    res = (a * b) & 0xFFFFFFFF
    return res - 0x100000000 if res & 0x80000000 else res


class _Mulberry32:
    """Exact Python port of frontend scenarioGenerator.ts mulberry32 PRNG."""

    def __init__(self, seed: int) -> None:
        self._a = seed & 0xFFFFFFFF

    def random(self) -> float:
        self._a = (self._a + 0x6D2B79F5) & 0xFFFFFFFF
        a = self._a
        t = _imul32(a ^ (a >> 15), 1 | a) & 0xFFFFFFFF
        t = ((t + _imul32(t ^ (t >> 7), 61 | t)) ^ t) & 0xFFFFFFFF
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296.0


def get_core_demo_pack() -> dict[str, Any]:
    """100% synthetic Indian digital-payment / UPI-style narrative graph."""
    accounts = [
        {
            "id": "ACC-VICTIM-01",
            "handle": "neha.sharma91@okicici",
            "displayName": "Neha Sharma (Complainant)",
            "bank": "ICICI-SIM",
            "inDataset": True,
            "accountAgeDays": 940,
            "openingBalance": 64000,
            "currentBalance": 14000,
            "registeredCity": "Pune",
            "claimedRole": "Personal Savings",
            "groundTruth": "legit",
            "scenarioTag": "NCRP Complainant",
            "summaryContext": "Filed NCRP complaint #NCRP-2026-88412 after fake task scam coerced Rs 50,000 transfer.",
            "baseline": {"avgDailyInflow": 1800, "avgTicketSize": 1200, "repeatPayerRatio": 0.82, "businessHourRatio": 0.78, "historicalActiveDays": 720, "dormantDaysBeforeSpike": 0},
            "deviceIds": ["DEV-VICTIM-01"],
            "ipAddresses": ["49.36.112.14"],
        },
        {
            "id": "ACC-MULE-A",
            "handle": "vikas.traders88@okaxis",
            "displayName": "Vikas Traders (Layer-1 Mule)",
            "bank": "AXIS-SIM",
            "inDataset": True,
            "accountAgeDays": 145,
            "openingBalance": 1200,
            "currentBalance": 2200,
            "registeredCity": "Jaipur",
            "claimedRole": "Small Merchant",
            "groundTruth": "mule",
            "scenarioTag": "Dormant Wake-Up + Rapid Split",
            "summaryContext": "Dormant 94 days before receiving Rs 50,000 victim funds and splitting within 9 minutes.",
            "baseline": {"avgDailyInflow": 150, "avgTicketSize": 250, "repeatPayerRatio": 0.12, "businessHourRatio": 0.25, "historicalActiveDays": 14, "dormantDaysBeforeSpike": 94},
            "deviceIds": ["DEV-MULE-99"],
            "ipAddresses": ["103.88.45.201"],
        },
        {
            "id": "ACC-MULE-A2",
            "handle": "rohit.k.pay@oksbi",
            "displayName": "Rohit K (Feeder Mule)",
            "bank": "SBI-SIM",
            "inDataset": True,
            "accountAgeDays": 68,
            "openingBalance": 500,
            "currentBalance": 900,
            "registeredCity": "Bharatpur",
            "claimedRole": "Unknown",
            "groundTruth": "mule",
            "scenarioTag": "Shared Device Feeder Mule",
            "summaryContext": "Low-age account sharing DEV-MULE-99; forwards Rs 15,000 victim-linked funds into ACC-MULE-B.",
            "baseline": {"avgDailyInflow": 200, "avgTicketSize": 400, "repeatPayerRatio": 0.10, "businessHourRatio": 0.20, "historicalActiveDays": 9, "dormantDaysBeforeSpike": 41},
            "deviceIds": ["DEV-MULE-99"],
            "ipAddresses": ["103.88.45.201"],
        },
        {
            "id": "ACC-MULE-B",
            "handle": "suresh.ent@okhdfcbank",
            "displayName": "Suresh Enterprises (Camouflage Mule)",
            "bank": "HDFC-SIM",
            "inDataset": True,
            "accountAgeDays": 112,
            "openingBalance": 20000,
            "currentBalance": 10000,
            "registeredCity": "Delhi",
            "claimedRole": "Small Merchant",
            "groundTruth": "mule",
            "scenarioTag": "Adversarial #2: Disguised Merchant Mule",
            "summaryContext": "Imitates merchant hours & micro-transfers; holds Rs 20,000 own + Rs 50,000 victim funds, sends Rs 60,000 onward.",
            "baseline": {"avgDailyInflow": 1900, "avgTicketSize": 850, "repeatPayerRatio": 0.46, "businessHourRatio": 0.72, "historicalActiveDays": 22, "dormantDaysBeforeSpike": 28},
            "deviceIds": ["DEV-MULE-99", "DEV-MULE-102"],
            "ipAddresses": ["103.88.45.201", "185.220.101.44"],
        },
        {
            "id": "ACC-MULE-C1",
            "handle": "kiran.logix@okaxis",
            "displayName": "Kiran Logix (Layer-3 Ring)",
            "bank": "AXIS-SIM",
            "inDataset": True,
            "accountAgeDays": 82,
            "openingBalance": 1800,
            "currentBalance": 11800,
            "registeredCity": "Noida",
            "claimedRole": "Salary / Vendor Payout",
            "groundTruth": "mule",
            "scenarioTag": "Cyclic Mule Ring Node 1",
            "summaryContext": "Receives split proceeds from ACC-MULE-B and cycles through C2 and D1.",
            "baseline": {"avgDailyInflow": 300, "avgTicketSize": 500, "repeatPayerRatio": 0.14, "businessHourRatio": 0.31, "historicalActiveDays": 12, "dormantDaysBeforeSpike": 35},
            "deviceIds": ["DEV-MULE-102"],
            "ipAddresses": ["185.220.101.44"],
        },
        {
            "id": "ACC-MULE-C2",
            "handle": "deepak.impex@okicici",
            "displayName": "Deepak Impex (Layer-3 Ring)",
            "bank": "ICICI-SIM",
            "inDataset": True,
            "accountAgeDays": 95,
            "openingBalance": 900,
            "currentBalance": 16900,
            "registeredCity": "Gurugram",
            "claimedRole": "Unknown",
            "groundTruth": "mule",
            "scenarioTag": "Cyclic Mule Ring Node 2",
            "summaryContext": "Part of rapid fan-out and cyclic ring with C1 and D1.",
            "baseline": {"avgDailyInflow": 220, "avgTicketSize": 450, "repeatPayerRatio": 0.11, "businessHourRatio": 0.22, "historicalActiveDays": 11, "dormantDaysBeforeSpike": 44},
            "deviceIds": ["DEV-MULE-103"],
            "ipAddresses": ["185.220.101.44"],
        },
        {
            "id": "ACC-MULE-D1",
            "handle": "nova.cashout@oksbi",
            "displayName": "Nova Cashout Hub (Aggregator)",
            "bank": "SBI-SIM",
            "inDataset": True,
            "accountAgeDays": 54,
            "openingBalance": 400,
            "currentBalance": 4400,
            "registeredCity": "Kolkata",
            "claimedRole": "Unknown",
            "groundTruth": "mule",
            "scenarioTag": "Fan-In Aggregator -> Cross-Bank Exit",
            "summaryContext": "Aggregates funds from C1 & C2 and pushes Rs 32,000 across dataset boundary.",
            "baseline": {"avgDailyInflow": 180, "avgTicketSize": 600, "repeatPayerRatio": 0.08, "businessHourRatio": 0.18, "historicalActiveDays": 8, "dormantDaysBeforeSpike": 29},
            "deviceIds": ["DEV-MULE-103"],
            "ipAddresses": ["185.220.101.44"],
        },
        {
            "id": "EXT-BANK-GAP",
            "handle": "offdataset.beneficiary@extbank",
            "displayName": "External Bank Account [Off-Dataset Boundary]",
            "bank": "OFF-DATASET-EXT",
            "inDataset": False,
            "accountAgeDays": 0,
            "openingBalance": 0,
            "currentBalance": 0,
            "registeredCity": "Unknown (Cross-Bank)",
            "claimedRole": "Unknown",
            "groundTruth": "mule",
            "scenarioTag": "Cross-Bank Data Visibility Edge",
            "summaryContext": "External institution outside participating dataset; marked as Data Gap.",
            "baseline": {"avgDailyInflow": 0, "avgTicketSize": 0, "repeatPayerRatio": 0, "businessHourRatio": 0, "historicalActiveDays": 0, "dormantDaysBeforeSpike": 0},
            "deviceIds": [],
            "ipAddresses": [],
        },
        {
            "id": "ACC-CHIT-01",
            "handle": "priya.chitfund@oksbi",
            "displayName": "Priya Mahila Chit Committee",
            "bank": "SBI-SIM",
            "inDataset": True,
            "accountAgeDays": 680,
            "openingBalance": 4500,
            "currentBalance": 6500,
            "registeredCity": "Pune",
            "claimedRole": "Chit-Fund Organiser",
            "groundTruth": "legit",
            "scenarioTag": "Demo Look-Alike: Honest Chit-Fund",
            "summaryContext": "Collects Rs 5,000 from 10 recurring members and disburses Rs 48,000 pot immediately.",
            "baseline": {"avgDailyInflow": 2100, "avgTicketSize": 5000, "repeatPayerRatio": 0.92, "businessHourRatio": 0.86, "historicalActiveDays": 420, "dormantDaysBeforeSpike": 0},
            "deviceIds": ["DEV-CHIT-01"],
            "ipAddresses": ["106.210.44.81"],
        },
        {
            "id": "ACC-KIRANA-01",
            "handle": "rajesh.kirana@okaxis",
            "displayName": "Rajesh Kirana & General Store",
            "bank": "AXIS-SIM",
            "inDataset": True,
            "accountAgeDays": 1120,
            "openingBalance": 18500,
            "currentBalance": 22100,
            "registeredCity": "Nagpur",
            "claimedRole": "Small Merchant",
            "groundTruth": "legit",
            "scenarioTag": "Adversarial #1: Legitimate Look-Alike Merchant",
            "summaryContext": "High-velocity fan-in from repeat neighbourhood shoppers + verified GST invoices.",
            "baseline": {"avgDailyInflow": 4800, "avgTicketSize": 540, "repeatPayerRatio": 0.84, "businessHourRatio": 0.94, "historicalActiveDays": 980, "dormantDaysBeforeSpike": 0},
            "deviceIds": ["DEV-KIRANA-01"],
            "ipAddresses": ["49.35.91.12"],
        },
        {
            "id": "ACC-MERCH-INNOCENT",
            "handle": "metro.electronics@okhdfcbank",
            "displayName": "Metro Electronics & Appliances",
            "bank": "HDFC-SIM",
            "inDataset": True,
            "accountAgeDays": 1460,
            "openingBalance": 84000,
            "currentBalance": 94000,
            "registeredCity": "Delhi",
            "claimedRole": "Small Merchant",
            "groundTruth": "innocent_recipient",
            "scenarioTag": "Adversarial #5: Guilt-by-Association Shield",
            "summaryContext": "Legitimate store paid Rs 10,000 by ACC-MULE-B for physical smartphone (#INV-MET-904).",
            "baseline": {"avgDailyInflow": 16500, "avgTicketSize": 4200, "repeatPayerRatio": 0.71, "businessHourRatio": 0.92, "historicalActiveDays": 1210, "dormantDaysBeforeSpike": 0},
            "deviceIds": ["DEV-METRO-POS"],
            "ipAddresses": ["122.176.84.19"],
        },
        {
            "id": "ACC-FREELANCE-01",
            "handle": "kavita.studio@okicici",
            "displayName": "Kavita Design Studio (Mixed Funds)",
            "bank": "ICICI-SIM",
            "inDataset": True,
            "accountAgeDays": 510,
            "openingBalance": 12000,
            "currentBalance": 25000,
            "registeredCity": "Bengaluru",
            "claimedRole": "Marketplace / Freelancer",
            "groundTruth": "mixed_hijacked",
            "scenarioTag": "Adversarial #3 & #4: Briefly Misused + Mixed Funds",
            "summaryContext": "410d freelancer receiving Rs 45,000 verified milestone + Rs 32,000 overnight burst.",
            "baseline": {"avgDailyInflow": 2200, "avgTicketSize": 15000, "repeatPayerRatio": 0.85, "businessHourRatio": 0.88, "historicalActiveDays": 390, "dormantDaysBeforeSpike": 0},
            "deviceIds": ["DEV-KAVITA-01"],
            "ipAddresses": ["49.207.18.63"],
        },
        {
            "id": "ACC-RENT-01",
            "handle": "sharma.pg.hostel@oksbi",
            "displayName": "Sharma Boys PG & Rent Collector",
            "bank": "SBI-SIM",
            "inDataset": True,
            "accountAgeDays": 840,
            "openingBalance": 9000,
            "currentBalance": 13000,
            "registeredCity": "Pune",
            "claimedRole": "Rent / PG Collector",
            "groundTruth": "mixed_hijacked",
            "scenarioTag": "Mixed Rent Ledger + Unexplained Stranger Inflow",
            "summaryContext": "Collects Rs 48,000 verified tenant rent + Rs 18,000 unexplained stranger inflow.",
            "baseline": {"avgDailyInflow": 1800, "avgTicketSize": 8000, "repeatPayerRatio": 0.91, "businessHourRatio": 0.85, "historicalActiveDays": 600, "dormantDaysBeforeSpike": 0},
            "deviceIds": ["DEV-RENT-01"],
            "ipAddresses": ["106.210.77.9"],
        },
        {
            "id": "ACC-PAYOUT-01",
            "handle": "arjun.payroll@okaxis",
            "displayName": "Arjun Logistics Staff Payouts",
            "bank": "AXIS-SIM",
            "inDataset": True,
            "accountAgeDays": 980,
            "openingBalance": 125000,
            "currentBalance": 29000,
            "registeredCity": "Thane",
            "claimedRole": "Salary / Vendor Payout",
            "groundTruth": "legit",
            "scenarioTag": "Legitimate Fan-Out Payroll Account",
            "summaryContext": "Receives corporate settlement and pays recurring weekly wages to 6 riders.",
            "baseline": {"avgDailyInflow": 14000, "avgTicketSize": 16000, "repeatPayerRatio": 0.96, "businessHourRatio": 0.95, "historicalActiveDays": 860, "dormantDaysBeforeSpike": 0},
            "deviceIds": ["DEV-PAYOUT-01"],
            "ipAddresses": ["115.96.22.41"],
        },
        {
            "id": "ACC-HOSTEL-01",
            "handle": "ananya.mess.pool@okhdfcbank",
            "displayName": "Ananya Hostel Mess & Trip Pool",
            "bank": "HDFC-SIM",
            "inDataset": True,
            "accountAgeDays": 430,
            "openingBalance": 2400,
            "currentBalance": 3100,
            "registeredCity": "Pune",
            "claimedRole": "Family / Hostel Pooling",
            "groundTruth": "legit",
            "scenarioTag": "Adversarial #6: Shared Campus Wi-Fi / VPN Noise",
            "summaryContext": "Student pooling mess bills among 5 roommates on shared campus Wi-Fi/VPN.",
            "baseline": {"avgDailyInflow": 650, "avgTicketSize": 900, "repeatPayerRatio": 0.95, "businessHourRatio": 0.70, "historicalActiveDays": 310, "dormantDaysBeforeSpike": 0},
            "deviceIds": ["DEV-HOSTEL-SHARED"],
            "ipAddresses": ["185.220.101.44"],
        },
        {
            "id": "ACC-MULE-E1",
            "handle": "fastloan.kyc@oksbi",
            "displayName": "FastLoan KYC Desk (Fake Job Mule)",
            "bank": "SBI-SIM",
            "inDataset": True,
            "accountAgeDays": 39,
            "openingBalance": 600,
            "currentBalance": 1600,
            "registeredCity": "Nuh",
            "claimedRole": "Marketplace / Freelancer",
            "groundTruth": "mule",
            "scenarioTag": "New Account Midnight Fan-In + Pass-Through",
            "summaryContext": "39d account receiving midnight stranger credits and sweeping 96% to D1.",
            "baseline": {"avgDailyInflow": 120, "avgTicketSize": 300, "repeatPayerRatio": 0.05, "businessHourRatio": 0.15, "historicalActiveDays": 5, "dormantDaysBeforeSpike": 24},
            "deviceIds": ["DEV-MULE-103"],
            "ipAddresses": ["103.88.45.201"],
        },
    ]

    devices = [
        {"id": "DEV-MULE-99", "label": "Redmi Note 12 (IMEI-SIM-99)", "os": "Android 13", "firstSeenDaysAgo": 45, "linkedAccountIds": ["ACC-MULE-A", "ACC-MULE-A2", "ACC-MULE-B"], "note": "Shared across 3 distinct holders."},
        {"id": "DEV-MULE-102", "label": "Realme C55 (IMEI-SIM-102)", "os": "Android 14", "firstSeenDaysAgo": 20, "linkedAccountIds": ["ACC-MULE-B", "ACC-MULE-C1"], "note": "Used for rapid onward splits."},
        {"id": "DEV-MULE-103", "label": "Emulator / Rooted Android-103", "os": "Android 12 (Mock GPS)", "firstSeenDaysAgo": 12, "linkedAccountIds": ["ACC-MULE-C2", "ACC-MULE-D1", "ACC-MULE-E1"], "note": "Shared across aggregator and fake-job mule."},
        {"id": "DEV-KIRANA-01", "label": "Samsung Galaxy A14 (POS)", "os": "Android 14", "firstSeenDaysAgo": 610, "linkedAccountIds": ["ACC-KIRANA-01"], "note": "Dedicated merchant phone."},
        {"id": "DEV-CHIT-01", "label": "Vivo V27 (Priya Personal)", "os": "Android 14", "firstSeenDaysAgo": 520, "linkedAccountIds": ["ACC-CHIT-01"], "note": "Single-owner Pune device."},
        {"id": "DEV-HOSTEL-SHARED", "label": "OnePlus Nord (Hostel Tablet)", "os": "Android 13", "firstSeenDaysAgo": 310, "linkedAccountIds": ["ACC-HOSTEL-01"], "note": "Shared campus Wi-Fi/VPN."},
    ]

    transactions = [
        {"id": "TX-1001", "from": "ACC-VICTIM-01", "to": "ACC-MULE-A", "amount": 50000, "timestamp": "2026-12-15T10:12:00+05:30", "channel": "UPI-P2P", "note": "Task deposit batch #44", "isComplaintLinked": True, "complaintId": "NCRP-2026-88412"},
        {"id": "TX-1002", "from": "ACC-MULE-A", "to": "ACC-MULE-B", "amount": 35000, "timestamp": "2026-12-15T10:18:00+05:30", "channel": "IMPS", "note": "Stock advance", "isComplaintLinked": True, "complaintId": "NCRP-2026-88412"},
        {"id": "TX-1003", "from": "ACC-MULE-A", "to": "ACC-MULE-A2", "amount": 14000, "timestamp": "2026-12-15T10:20:00+05:30", "channel": "UPI-P2P", "note": "Transfer", "isComplaintLinked": True, "complaintId": "NCRP-2026-88412"},
        {"id": "TX-1004", "from": "ACC-MULE-A2", "to": "ACC-MULE-B", "amount": 15000, "timestamp": "2026-12-15T10:25:00+05:30", "channel": "UPI-P2P", "note": "Supply payment", "isComplaintLinked": True, "complaintId": "NCRP-2026-88412"},
        {"id": "TX-1005", "from": "PEER-MULE-P1", "to": "ACC-MULE-B", "amount": 1200, "timestamp": "2026-12-14T11:10:00+05:30", "channel": "UPI-Merchant", "note": "Order #11", "isComplaintLinked": False},
        {"id": "TX-1006", "from": "PEER-MULE-P2", "to": "ACC-MULE-B", "amount": 850, "timestamp": "2026-12-14T14:20:00+05:30", "channel": "UPI-Merchant", "note": "Order #12", "isComplaintLinked": False},
        {"id": "TX-1007", "from": "ACC-MULE-B", "to": "ACC-MULE-C1", "amount": 28000, "timestamp": "2026-12-15T10:34:00+05:30", "channel": "IMPS", "note": "Settlement A", "isComplaintLinked": False},
        {"id": "TX-1008", "from": "ACC-MULE-B", "to": "ACC-MULE-C2", "amount": 22000, "timestamp": "2026-12-15T10:37:00+05:30", "channel": "IMPS", "note": "Settlement B", "isComplaintLinked": False},
        {"id": "TX-1009", "from": "ACC-MULE-B", "to": "ACC-MERCH-INNOCENT", "amount": 10000, "timestamp": "2026-12-15T11:05:00+05:30", "channel": "UPI-Merchant", "note": "Phone purchase INV-MET-904", "isComplaintLinked": False, "corroborationId": "CORR-METRO-INV"},
        {"id": "TX-1010", "from": "ACC-MULE-C1", "to": "ACC-MULE-C2", "amount": 10000, "timestamp": "2026-12-15T10:42:00+05:30", "channel": "UPI-P2P", "note": "Split 1", "isComplaintLinked": False},
        {"id": "TX-1011", "from": "ACC-MULE-C1", "to": "ACC-MULE-D1", "amount": 8000, "timestamp": "2026-12-15T10:45:00+05:30", "channel": "UPI-P2P", "note": "Pool forward", "isComplaintLinked": False},
        {"id": "TX-1012", "from": "ACC-MULE-C2", "to": "ACC-MULE-D1", "amount": 16000, "timestamp": "2026-12-15T10:50:00+05:30", "channel": "IMPS", "note": "Hub transfer", "isComplaintLinked": False},
        {"id": "TX-1013", "from": "ACC-MULE-D1", "to": "ACC-MULE-C1", "amount": 3000, "timestamp": "2026-12-15T10:53:00+05:30", "channel": "UPI-P2P", "note": "Commission cycle", "isComplaintLinked": False},
        {"id": "TX-1014", "from": "ACC-MULE-D1", "to": "EXT-BANK-GAP", "amount": 32000, "timestamp": "2026-12-15T11:02:00+05:30", "channel": "NEFT", "note": "Off-dataset bank settlement", "isComplaintLinked": False, "crossBankGap": True},
        {"id": "TX-1101", "from": "STRANGER-JOB-1", "to": "ACC-MULE-E1", "amount": 4500, "timestamp": "2026-12-15T01:15:00+05:30", "channel": "UPI-P2P", "note": "Registration fee", "isComplaintLinked": True, "complaintId": "NCRP-2026-88490"},
        {"id": "TX-1102", "from": "STRANGER-JOB-2", "to": "ACC-MULE-E1", "amount": 4500, "timestamp": "2026-12-15T01:22:00+05:30", "channel": "UPI-P2P", "note": "KYC fee", "isComplaintLinked": False},
        {"id": "TX-1103", "from": "STRANGER-JOB-3", "to": "ACC-MULE-E1", "amount": 4500, "timestamp": "2026-12-15T01:29:00+05:30", "channel": "UPI-P2P", "note": "Training deposit", "isComplaintLinked": False},
        {"id": "TX-1104", "from": "ACC-MULE-E1", "to": "ACC-MULE-D1", "amount": 12500, "timestamp": "2026-12-15T01:36:00+05:30", "channel": "UPI-P2P", "note": "Desk sweep", "isComplaintLinked": False},
    ]

    for idx in range(1, 11):
        transactions.append({
            "id": f"TX-CHIT-IN-{idx}", "from": f"CHIT-MEMBER-{idx}", "to": "ACC-CHIT-01", "amount": 5000,
            "timestamp": f"2026-12-15T10:{10 + idx * 2:02d}:00+05:30", "channel": "UPI-P2P",
            "note": f"Dec committee instalment #{idx}", "isComplaintLinked": False, "corroborationId": "CORR-CHIT-ROSTER",
        })
    transactions.append({"id": "TX-CHIT-OUT-1", "from": "ACC-CHIT-01", "to": "CHIT-MEMBER-4", "amount": 48000, "timestamp": "2026-12-15T10:40:00+05:30", "channel": "IMPS", "note": "Dec pot payout", "isComplaintLinked": False, "corroborationId": "CORR-CHIT-ROSTER"})

    kirana_in = [(1, 420, "09:15", "CUST-LOCAL-1"), (2, 680, "09:42", "CUST-LOCAL-2"), (3, 310, "10:18", "CUST-LOCAL-3"), (4, 890, "11:05", "CUST-LOCAL-4"), (5, 540, "11:48", "CUST-LOCAL-1"), (6, 760, "12:30", "CUST-LOCAL-5"), (7, 490, "16:15", "CUST-LOCAL-2"), (8, 610, "17:40", "CUST-LOCAL-6")]
    for cid, amt, tm, payer in kirana_in:
        transactions.append({"id": f"TX-KIRANA-IN-{cid}", "from": payer, "to": "ACC-KIRANA-01", "amount": amt, "timestamp": f"2026-12-15T{tm}:00+05:30", "channel": "UPI-Merchant", "note": "Grocery bill", "isComplaintLinked": False, "corroborationId": "CORR-KIRANA-GST"})
    transactions.append({"id": "TX-KIRANA-OUT-1", "from": "ACC-KIRANA-01", "to": "WHOLESALE-METRO-DIST", "amount": 3200, "timestamp": "2026-12-15T18:10:00+05:30", "channel": "UPI-Merchant", "note": "Restock", "isComplaintLinked": False, "corroborationId": "CORR-KIRANA-GST"})

    transactions.extend([
        {"id": "TX-METRO-IN-1", "from": "CUST-DELHI-81", "to": "ACC-MERCH-INNOCENT", "amount": 24500, "timestamp": "2026-12-15T11:30:00+05:30", "channel": "UPI-Merchant", "note": "TV POS bill #901", "isComplaintLinked": False, "corroborationId": "CORR-METRO-INV"},
        {"id": "TX-METRO-IN-2", "from": "CUST-DELHI-82", "to": "ACC-MERCH-INNOCENT", "amount": 18000, "timestamp": "2026-12-15T13:15:00+05:30", "channel": "UPI-Merchant", "note": "Appliance bill #902", "isComplaintLinked": False, "corroborationId": "CORR-METRO-INV"},
        {"id": "TX-KAV-IN-1", "from": "CORP-CLIENT-ACME", "to": "ACC-FREELANCE-01", "amount": 45000, "timestamp": "2026-12-15T12:00:00+05:30", "channel": "NEFT", "note": "UX sprint milestone #3", "isComplaintLinked": False, "corroborationId": "CORR-KAVITA-INV"},
        {"id": "TX-KAV-IN-2", "from": "UNKNOWN-SENDER-77", "to": "ACC-FREELANCE-01", "amount": 32000, "timestamp": "2026-12-15T23:42:00+05:30", "channel": "UPI-P2P", "note": "Urgent transfer", "isComplaintLinked": False},
        {"id": "TX-KAV-OUT-1", "from": "ACC-FREELANCE-01", "to": "NEW-PAYEE-991", "amount": 31000, "timestamp": "2026-12-15T23:49:00+05:30", "channel": "IMPS", "note": "Immediate pass-through", "isComplaintLinked": False},
    ])

    for t in range(1, 7):
        transactions.append({"id": f"TX-RENT-IN-{t}", "from": f"PG-TENANT-{t}", "to": "ACC-RENT-01", "amount": 8000, "timestamp": f"2026-12-15T09:{t * 7:02d}:00+05:30", "channel": "UPI-P2P", "note": f"Dec room rent #{t}", "isComplaintLinked": False, "corroborationId": "CORR-RENT-LEDGER"})
    transactions.extend([
        {"id": "TX-RENT-IN-STRANGER", "from": "STRANGER-X-404", "to": "ACC-RENT-01", "amount": 18000, "timestamp": "2026-12-15T22:18:00+05:30", "channel": "IMPS", "note": "Misc credit", "isComplaintLinked": False},
        {"id": "TX-RENT-OUT-1", "from": "ACC-RENT-01", "to": "PG-LANDLORD-MAINT", "amount": 44000, "timestamp": "2026-12-15T14:00:00+05:30", "channel": "NEFT", "note": "Lease + mess", "isComplaintLinked": False, "corroborationId": "CORR-RENT-LEDGER"},
        {"id": "TX-PAY-IN-1", "from": "ARJUN-CORP-TREASURY", "to": "ACC-PAYOUT-01", "amount": 96000, "timestamp": "2026-12-15T10:00:00+05:30", "channel": "NEFT", "note": "Weekly rider payroll", "isComplaintLinked": False, "corroborationId": "CORR-PAYROLL-REG"},
    ])
    for r in range(1, 7):
        transactions.append({"id": f"TX-PAY-OUT-{r}", "from": "ACC-PAYOUT-01", "to": f"RIDER-STAFF-{r}", "amount": 16000, "timestamp": f"2026-12-15T10:{20 + r * 3:02d}:00+05:30", "channel": "IMPS", "note": f"Weekly wage #{r}", "isComplaintLinked": False, "corroborationId": "CORR-PAYROLL-REG"})
    for m in range(1, 6):
        transactions.append({"id": f"TX-HOSTEL-IN-{m}", "from": f"ROOMMATE-{m}", "to": "ACC-HOSTEL-01", "amount": 900, "timestamp": f"2026-12-15T19:{10 + m * 4:02d}:00+05:30", "channel": "UPI-P2P", "note": "Mess split", "isComplaintLinked": False, "corroborationId": "CORR-HOSTEL-GROUP"})
    transactions.append({"id": "TX-HOSTEL-OUT-1", "from": "ACC-HOSTEL-01", "to": "CAMPUS-CANTEEN-VENDOR", "amount": 3800, "timestamp": "2026-12-15T20:05:00+05:30", "channel": "UPI-Merchant", "note": "Mess bill", "isComplaintLinked": False, "corroborationId": "CORR-HOSTEL-GROUP"})

    corroborations = [
        {"id": "CORR-CHIT-ROSTER", "accountId": "ACC-CHIT-01", "kind": "chit_member_list", "title": "Signed Chit-Fund Member Roster (10 Members)", "description": "Registered monthly committee list confirming CHIT-MEMBER-4 payout.", "supportedAmount": 50000, "currentlyVerified": False, "contradictsClaim": False, "provenance": "Submitted document queue", "timestamp": "2026-12-15T11:00:00+05:30"},
        {"id": "CORR-KIRANA-GST", "accountId": "ACC-KIRANA-01", "kind": "gst_invoice", "title": "GST & POS Merchant Settlement Ledger", "description": "Verified GSTIN retail bills matching customer receipts.", "supportedAmount": 4700, "currentlyVerified": True, "contradictsClaim": False, "provenance": "Verified Merchant Registry (SIM)", "timestamp": "2026-12-15T09:00:00+05:30"},
        {"id": "CORR-METRO-INV", "accountId": "ACC-MERCH-INNOCENT", "kind": "gst_invoice", "title": "Tax Invoice #INV-MET-904 + Serial IMEI Delivery Proof", "description": "Signed retail invoice proving ACC-MULE-B purchased a physical smartphone.", "supportedAmount": 52500, "currentlyVerified": True, "contradictsClaim": False, "provenance": "Store POS & GST e-Invoice API (SIM)", "timestamp": "2026-12-15T11:06:00+05:30"},
        {"id": "CORR-KAVITA-INV", "accountId": "ACC-FREELANCE-01", "kind": "marketplace_settlement", "title": "Client Design Contract & Milestone Invoice (#UX-03)", "description": "Covers Rs 45,000 NEFT; does NOT cover Rs 32,000 overnight UPI credit.", "supportedAmount": 45000, "currentlyVerified": True, "contradictsClaim": False, "provenance": "Freelancer Portal Log (SIM)", "timestamp": "2026-12-15T12:05:00+05:30"},
        {"id": "CORR-KAVITA-NIGHT", "accountId": "ACC-FREELANCE-01", "kind": "marketplace_settlement", "title": "Counter-Evidence: Subcontract Proof for Rs 32,000", "description": "Optional client invoice if Rs 32,000 was a rush subcontract.", "supportedAmount": 32000, "currentlyVerified": False, "contradictsClaim": False, "provenance": "Pending account-holder clarification", "timestamp": "2026-12-15T23:55:00+05:30"},
        {"id": "CORR-RENT-LEDGER", "accountId": "ACC-RENT-01", "kind": "rent_ledger", "title": "PG Tenant Registry (6 Tenants)", "description": "Supports Rs 48,000 from 6 verified tenants; leaves Rs 18,000 unexplained.", "supportedAmount": 48000, "currentlyVerified": True, "contradictsClaim": False, "provenance": "Municipal PG Register (SIM)", "timestamp": "2026-12-15T08:00:00+05:30"},
        {"id": "CORR-RENT-STRANGER", "accountId": "ACC-RENT-01", "kind": "rent_ledger", "title": "Security Deposit Receipt for New Tenant (Rs 18,000)", "description": "Optional corroboration if STRANGER-X-404 is an incoming tenant.", "supportedAmount": 18000, "currentlyVerified": False, "contradictsClaim": False, "provenance": "Pending landlord upload", "timestamp": "2026-12-15T22:30:00+05:30"},
        {"id": "CORR-PAYROLL-REG", "accountId": "ACC-PAYOUT-01", "kind": "payroll_register", "title": "Verified Corporate Rider Payroll Roster (6 Employees)", "description": "Matches Rs 96,000 corporate settlement and weekly wage payouts.", "supportedAmount": 96000, "currentlyVerified": True, "contradictsClaim": False, "provenance": "Employer Payroll Registry (SIM)", "timestamp": "2026-12-15T10:01:00+05:30"},
        {"id": "CORR-HOSTEL-GROUP", "accountId": "ACC-HOSTEL-01", "kind": "family_kyc_link", "title": "Hostel Wing Roommate Roster & Mess Bill", "description": "Confirms 5 repeat student contributors and canteen payout.", "supportedAmount": 4500, "currentlyVerified": True, "contradictsClaim": False, "provenance": "College Hostel Ledger (SIM)", "timestamp": "2026-12-15T19:00:00+05:30"},
        {"id": "CORR-MULE-B-FAKEINV", "accountId": "ACC-MULE-B", "kind": "gst_invoice", "title": "Claimed Merchant Wholesale Invoices (Missing / Unverified)", "description": "GST filing missing and Rs 50,000 inflow links to NCRP complaint.", "supportedAmount": 2050, "currentlyVerified": False, "contradictsClaim": True, "provenance": "NCRP Complaint + GST Check", "timestamp": "2026-12-15T10:30:00+05:30"},
        {"id": "CORR-MULE-A-COMPLAINT", "accountId": "ACC-MULE-A", "kind": "victim_ncrp_complaint", "title": "Confirmed NCRP Complaint #NCRP-2026-88412 (Rs 50,000)", "description": "Direct victim complaint naming TX-1001 as coerced payment.", "supportedAmount": 0, "currentlyVerified": True, "contradictsClaim": True, "provenance": "NCRP Portal Mock Feed", "timestamp": "2026-12-15T11:15:00+05:30"},
    ]

    sessions = [
        {"id": "SES-101", "accountId": "ACC-MULE-A", "txId": "TX-1002", "ip": "103.88.45.201", "ipGeoCity": "Delhi NCR (Carrier NAT)", "isVpnOrProxy": False, "deviceId": "DEV-MULE-99", "gpsCity": "Jaipur", "sourceInstitution": "AXIS-SIM", "timestamp": "2026-12-15T10:18:00+05:30", "provenanceNote": "Available only via sending institution session log."},
        {"id": "SES-102", "accountId": "ACC-MULE-B", "txId": "TX-1007", "ip": "185.220.101.44", "ipGeoCity": "Proxy / Exit Node (Mumbai)", "isVpnOrProxy": True, "deviceId": "DEV-MULE-99", "gpsCity": None, "sourceInstitution": "HDFC-SIM", "timestamp": "2026-12-15T10:34:00+05:30", "provenanceNote": "GPS unavailable; commercial VPN/proxy exit node."},
        {"id": "SES-103", "accountId": "ACC-MULE-C1", "txId": "TX-1010", "ip": "185.220.101.44", "ipGeoCity": "Proxy / Exit Node (Mumbai)", "isVpnOrProxy": True, "deviceId": "DEV-MULE-102", "gpsCity": "Noida", "sourceInstitution": "AXIS-SIM", "timestamp": "2026-12-15T10:42:00+05:30", "provenanceNote": "Same proxy IP seen across ACC-MULE-B and ACC-MULE-C1."},
        {"id": "SES-104", "accountId": "ACC-HOSTEL-01", "txId": "TX-HOSTEL-OUT-1", "ip": "185.220.101.44", "ipGeoCity": "Campus / Shared VPN Endpoint", "isVpnOrProxy": True, "deviceId": "DEV-HOSTEL-SHARED", "gpsCity": "Pune", "sourceInstitution": "HDFC-SIM", "timestamp": "2026-12-15T20:05:00+05:30", "provenanceNote": "Shared campus VPN coincides with mule proxy IP — demonstrates IP alone cannot accuse."},
        {"id": "SES-105", "accountId": "ACC-CHIT-01", "txId": "TX-CHIT-OUT-1", "ip": "106.210.44.81", "ipGeoCity": "Pune", "isVpnOrProxy": False, "deviceId": "DEV-CHIT-01", "gpsCity": "Pune", "sourceInstitution": "SBI-SIM", "timestamp": "2026-12-15T10:40:00+05:30", "provenanceNote": "Consistent Pune home ISP & GPS."},
    ]

    return {
        "id": "demo-16",
        "name": "Core Demo Graph (16 Accounts)",
        "description": "Curated Indian UPI-style narrative graph.",
        "accounts": accounts,
        "transactions": transactions,
        "devices": devices,
        "corroborations": corroborations,
        "sessions": sessions,
        "isTimeSplit": False,
        "splitTimestamp": None,
    }


def generate_scale_scenario_pack(seed: int = 202702) -> dict[str, Any]:
    """Deterministic 180-account time-split scenario benchmark."""
    rng = _Mulberry32(seed)
    accounts: list[dict[str, Any]] = []
    transactions: list[dict[str, Any]] = []
    devices: list[dict[str, Any]] = []
    corroborations: list[dict[str, Any]] = []
    sessions: list[dict[str, Any]] = []
    tx_seq = 1

    def iso_at(day_offset: int, hour: int, minute: int) -> str:
        return f"2026-12-{1 + day_offset:02d}T{hour:02d}:{minute:02d}:00+05:30"

    accounts.append({
        "id": "SIM-EXT-GAP", "handle": "offdataset.exit@extbank", "displayName": "External Bank Exit [Off-Dataset Boundary]",
        "bank": "OFF-DATASET-EXT", "inDataset": False, "accountAgeDays": 0, "openingBalance": 0, "currentBalance": 0,
        "registeredCity": "Unknown", "claimedRole": "Unknown", "groundTruth": "mule", "scenarioTag": "Cross-Bank Data Gap",
        "summaryContext": "Dataset visibility boundary.", "baseline": {"avgDailyInflow": 0, "avgTicketSize": 0, "repeatPayerRatio": 0, "businessHourRatio": 0, "historicalActiveDays": 0, "dormantDaysBeforeSpike": 0},
        "deviceIds": [], "ipAddresses": [],
    })

    for r in range(9):
        day = 2 + r if r < 5 else 10 + (r - 5)
        dev_id = f"SIM-DEV-RING-{r + 1}"
        ring_members: list[str] = []
        for m in range(5):
            aid = f"SIM-RING-{r + 1}-M{m + 1}"
            ring_members.append(aid)
            camo = m == 2
            camo_est = camo and r % 2 == 0
            accounts.append({
                "id": aid, "handle": f"ring{r + 1}.node{m + 1}@okaxis",
                "displayName": f"Ring-{r + 1} {'Traders (Camouflage)' if camo else f'Node-{m + 1}'}",
                "bank": BANKS[(r + m) % len(BANKS)], "inDataset": True,
                "accountAgeDays": (180 + int(rng.random() * 120)) if camo_est else (40 + int(rng.random() * 80)),
                "openingBalance": 1000 + int(rng.random() * 4000),
                "currentBalance": 1500 + int(rng.random() * 8000), "registeredCity": CITIES[(r + m) % len(CITIES)],
                "claimedRole": "Small Merchant" if camo else "Unknown", "groundTruth": "mule",
                "scenarioTag": "Generated Scenario: Multi-Hop Mule Ring",
                "summaryContext": f"Part of 5-node mule ring #{r + 1} on Day {day}.",
                "baseline": {
                    "avgDailyInflow": 1400 if camo else 220,
                    "avgTicketSize": 500,
                    "repeatPayerRatio": (0.62 + rng.random() * 0.14) if camo_est else (0.42 if camo else 0.1 + rng.random() * 0.12),
                    "businessHourRatio": (0.8 + rng.random() * 0.1) if camo_est else (0.72 if camo else 0.25),
                    "historicalActiveDays": (120 + int(rng.random() * 90)) if camo_est else (18 if camo else 7),
                    "dormantDaysBeforeSpike": int(rng.random() * 10) if camo_est else (26 + int(rng.random() * 60)),
                },
                "deviceIds": [dev_id], "ipAddresses": [f"185.220.10{r}.{20 + m}"],
            })
        devices.append({"id": dev_id, "label": f"Shared Ring Phone #{r + 1}", "os": "Android 13", "firstSeenDaysAgo": 25, "linkedAccountIds": ring_members, "note": f"Shared across Ring #{r + 1}."})
        victim_amt = 30000 + int(rng.random() * 35000)
        split1 = round(victim_amt * 0.6)
        split2 = victim_amt - split1 - 1000
        edges = [
            (f"SIM-VICTIM-{r + 1}", ring_members[0], victim_amt, 10, 5, "UPI-P2P", True, False),
            (ring_members[0], ring_members[1], split1, 10, 11, "IMPS", True, False),
            (ring_members[0], ring_members[2], split2, 10, 14, "UPI-P2P", False, False),
            (ring_members[1], ring_members[2], round(split1 * 0.85), 10, 20, "IMPS", False, False),
            (ring_members[2], ring_members[3], round(victim_amt * 0.72), 10, 26, "IMPS", False, False),
            (ring_members[3], ring_members[4], round(victim_amt * 0.68), 10, 32, "UPI-P2P", False, False),
            (ring_members[4], ring_members[1], 2500, 10, 36, "UPI-P2P", False, False),
            (ring_members[4], "SIM-EXT-GAP", round(victim_amt * 0.6), 10, 42, "NEFT", False, True),
        ]
        for frm, to, amt, hr, mn, ch, cmp, gap in edges:
            transactions.append({"id": f"SIM-TX-{tx_seq}", "from": frm, "to": to, "amount": amt, "timestamp": iso_at(day, hr, mn), "channel": ch, "note": "Ring transfer", "isComplaintLinked": cmp, "complaintId": f"NCRP-SIM-{100 + r}" if cmp else None, "crossBankGap": gap})
            tx_seq += 1

        sessions.append({
            "id": f"SIM-SES-{r + 1}",
            "accountId": ring_members[2],
            "txId": transactions[-4]["id"],
            "ip": f"185.220.10{r}.22",
            "ipGeoCity": "Proxy / Exit Node",
            "isVpnOrProxy": True,
            "deviceId": dev_id,
            "gpsCity": None,
            "sourceInstitution": f"{BANKS[(r + 2) % len(BANKS)]} (Sender Session)",
            "timestamp": iso_at(day, 10, 26),
            "provenanceNote": "Proxy IP shared across ring accounts; GPS unavailable.",
        })

    for i in range(15):
        day = 1 + i if i < 8 else 10 + ((i - 8) % 5)
        aid = f"SIM-CAMO-{i + 1}"
        mimics_est = i % 3 == 0
        accounts.append({
            "id": aid, "handle": f"camo.biz{i + 1}@oksbi", "displayName": f"QuickMart Camouflage #{i + 1}",
            "bank": BANKS[i % len(BANKS)], "inDataset": True,
            "accountAgeDays": (180 + int(rng.random() * 140)) if mimics_est else (45 + int(rng.random() * 60)),
            "openingBalance": 4000, "currentBalance": 3200 + int(rng.random() * 4000), "registeredCity": CITIES[i % len(CITIES)],
            "claimedRole": "Small Merchant", "groundTruth": "mule", "scenarioTag": "Generated Scenario: Camouflage Mule",
            "summaryContext": "Short-history merchant camouflage receiving midnight stranger fan-in.",
            "baseline": {
                "avgDailyInflow": 2200 if mimics_est else 900,
                "avgTicketSize": 1200,
                "repeatPayerRatio": (0.68 + rng.random() * 0.14) if mimics_est else (0.22 + rng.random() * 0.15),
                "businessHourRatio": (0.78 + rng.random() * 0.1) if mimics_est else 0.35,
                "historicalActiveDays": (140 + int(rng.random() * 120)) if mimics_est else 14,
                "dormantDaysBeforeSpike": 0 if mimics_est else 30,
            },
            "deviceIds": [f"SIM-DEV-CAMO-{i + 1}"], "ipAddresses": [f"103.88.12.{30 + i}"],
        })
        for k in range(4):
            cmp = k == 0 and i % 2 == 0
            transactions.append({"id": f"SIM-TX-{tx_seq}", "from": f"STRANGER-{i}-{k}", "to": aid, "amount": 3500 + k * 500, "timestamp": iso_at(day, 1 + (k % 2), 10 + k * 6), "channel": "UPI-P2P", "note": "KYC deposit", "isComplaintLinked": cmp, "complaintId": f"NCRP-CAMO-{i}" if cmp else None})
            tx_seq += 1
        transactions.append({"id": f"SIM-TX-{tx_seq}", "from": aid, "to": f"EXT-MULE-SWEEP-{i + 1}", "amount": 16500, "timestamp": iso_at(day, 2, 12), "channel": "IMPS", "note": "Rapid sweep", "isComplaintLinked": False})
        tx_seq += 1

    for i in range(15):
        day = 2 + (i % 7) if i < 8 else 10 + ((i - 8) % 5)
        aid = f"SIM-MIXED-{i + 1}"
        cid = f"SIM-CORR-MIX-{i + 1}"
        role = "Marketplace / Freelancer" if i % 2 == 0 else "Rent / PG Collector"
        accounts.append({
            "id": aid, "handle": f"studio.mix{i + 1}@okicici", "displayName": f"Freelance / PG Mixed #{i + 1}",
            "bank": BANKS[i % len(BANKS)], "inDataset": True, "accountAgeDays": 420 + int(rng.random() * 300),
            "openingBalance": 12000, "currentBalance": 18000, "registeredCity": CITIES[i % len(CITIES)],
            "claimedRole": role, "groundTruth": "mixed_hijacked", "scenarioTag": "Generated Scenario: Mixed Funds",
            "summaryContext": "Long-standing account with verified base income + overnight pass-through.",
            "baseline": {"avgDailyInflow": 2200, "avgTicketSize": 8000, "repeatPayerRatio": 0.82, "businessHourRatio": 0.85, "historicalActiveDays": 320, "dormantDaysBeforeSpike": 0},
            "deviceIds": [f"SIM-DEV-MIX-{i + 1}"], "ipAddresses": [f"49.36.50.{10 + i}"],
        })
        corroborations.append({"id": cid, "accountId": aid, "kind": "marketplace_settlement" if i % 2 == 0 else "rent_ledger", "title": f"Verified Base Ledger #{i + 1}", "description": "Covers base income; excludes overnight transfer.", "supportedAmount": 30000, "currentlyVerified": True, "contradictsClaim": False, "provenance": "Verified Registry (SIM)", "timestamp": iso_at(day, 10, 0)})
        transactions.append({"id": f"SIM-TX-{tx_seq}", "from": f"CLIENT-LEGIT-{i + 1}", "to": aid, "amount": 30000, "timestamp": iso_at(day, 11, 30), "channel": "NEFT", "note": "Verified settlement", "isComplaintLinked": False, "corroborationId": cid})
        tx_seq += 1
        transactions.append({"id": f"SIM-TX-{tx_seq}", "from": f"UNKNOWN-SRC-{i + 1}", "to": aid, "amount": 26000, "timestamp": iso_at(day, 23, 40), "channel": "UPI-P2P", "note": "Overnight credit", "isComplaintLinked": False})
        tx_seq += 1
        transactions.append({"id": f"SIM-TX-{tx_seq}", "from": aid, "to": f"NEW-DEST-{i + 1}", "amount": 25000, "timestamp": iso_at(day, 23, 47), "channel": "IMPS", "note": "Onward transfer", "isComplaintLinked": False})
        tx_seq += 1

    honest_templates = [
        ("Small Merchant", "gst_invoice", "Kirana Store"),
        ("Chit-Fund Organiser", "chit_member_list", "Mahila Chit Committee"),
        ("Rent / PG Collector", "rent_ledger", "Hostel & PG Rent"),
        ("Salary / Vendor Payout", "payroll_register", "Rider Payroll"),
        ("Family / Hostel Pooling", "family_kyc_link", "Wing Mess Pool"),
        ("Marketplace / Freelancer", "marketplace_settlement", "Design & Craft Studio"),
    ]
    for i in range(104):
        role, kind, prefix = honest_templates[i % len(honest_templates)]
        day = 1 + (i % 8) if i < 55 else 10 + ((i - 55) % 5)
        aid = f"SIM-LEGIT-{i + 1}"
        cid = f"SIM-CORR-LEG-{i + 1}"
        pending = i % 15 == 0
        short_hist = i % 4 == 0
        bursty_dormant = i % 5 == 0
        shares_dev = (i % 12 == 0) or (i % 12 == 1)
        low_repeat = i % 7 == 0
        dev_id = f"SIM-DEV-LEG-SHARED-{i // 12}" if shares_dev else f"SIM-DEV-LEG-{i + 1}"
        if shares_dev and i % 12 == 1:
            devices.append({
                "id": dev_id,
                "label": f"Shared Family / Shop Tablet #{(i // 12) + 1}",
                "os": "Android 14",
                "firstSeenDaysAgo": 280,
                "linkedAccountIds": [f"SIM-LEGIT-{i}", aid],
                "note": "Legitimate household / shop tablet shared between two honest accounts.",
            })
        accounts.append({
            "id": aid, "handle": f"honest{i + 1}@okhdfcbank", "displayName": f"{prefix} #{i + 1}",
            "bank": BANKS[i % len(BANKS)], "inDataset": True,
            "accountAgeDays": (45 + int(rng.random() * 40)) if short_hist else (360 + int(rng.random() * 900)),
            "openingBalance": 10000 + int(rng.random() * 35000), "currentBalance": 12000 + int(rng.random() * 25000),
            "registeredCity": CITIES[i % len(CITIES)], "claimedRole": role, "groundTruth": "legit",
            "scenarioTag": f"Generated Scenario: Honest {role}",
            "summaryContext": f"Legitimate {role} look-alike.",
            "baseline": {
                "avgDailyInflow": 3500,
                "avgTicketSize": 2000,
                "repeatPayerRatio": (0.35 + rng.random() * 0.18) if low_repeat else (0.84 + rng.random() * 0.12),
                "businessHourRatio": (0.42 + rng.random() * 0.18) if bursty_dormant else (0.8 + rng.random() * 0.15),
                "historicalActiveDays": (30 + int(rng.random() * 50)) if short_hist else (320 + int(rng.random() * 500)),
                "dormantDaysBeforeSpike": (24 + int(rng.random() * 14)) if bursty_dormant else 0,
            },
            "deviceIds": [dev_id], "ipAddresses": [f"106.210.88.{1 + (i % 200)}"],
        })
        corroborations.append({"id": cid, "accountId": aid, "kind": kind, "title": f"Verified {role} Record #{i + 1}", "description": f"Supports all flows for {prefix} #{i + 1}.", "supportedAmount": 24000, "currentlyVerified": not pending, "contradictsClaim": False, "provenance": "Verified Registry (SIM)", "timestamp": iso_at(day, 9, 30)})
        for k in range(5):
            transactions.append({"id": f"SIM-TX-{tx_seq}", "from": f"REPEAT-PEER-{i}-{k}", "to": aid, "amount": 4800, "timestamp": iso_at(day, 10, 5 + k * 4), "channel": "UPI-Merchant" if role == "Small Merchant" else "UPI-P2P", "note": f"{role} receipt #{k + 1}", "isComplaintLinked": False, "corroborationId": cid})
            tx_seq += 1
        transactions.append({"id": f"SIM-TX-{tx_seq}", "from": aid, "to": f"SUPPLIER-OR-POT-{i + 1}", "amount": 22000, "timestamp": iso_at(day, 10, 32), "channel": "IMPS", "note": "Scheduled disbursement", "isComplaintLinked": False, "corroborationId": cid})
        tx_seq += 1

    return {
        "id": "scale-180-split",
        "name": "180-Account Time-Split Benchmark (Train Days 1-9 / Test Days 10-15)",
        "description": "Seeded Indian UPI-style simulation across rings, camouflage mules, mixed funds, and honest look-alikes.",
        "accounts": accounts,
        "transactions": transactions,
        "devices": devices,
        "corroborations": corroborations,
        "sessions": sessions,
        "isTimeSplit": True,
        "splitTimestamp": iso_at(9, 0, 0),
    }


def _compute_upload_time_split(txs: list[dict[str, Any]]) -> tuple[bool, str | None]:
    if len(txs) < 10:
        return False, None
    sorted_tx = sorted(txs, key=lambda t: datetime.fromisoformat(t["timestamp"]).timestamp())
    split_idx = int(len(sorted_tx) * 0.6)
    return True, sorted_tx[split_idx]["timestamp"]


def load_organizer_payload(raw_text: str, filename: str = "upload") -> dict[str, Any]:
    """Loads organizer JSON or CSV transfers into a DatasetPack dict."""
    stripped = raw_text.strip()
    if stripped.startswith("{") or stripped.startswith("["):
        data = json.loads(stripped)
        txs = data if isinstance(data, list) else data.get("transactions", data.get("edges", []))
        accounts = [] if isinstance(data, list) else data.get("accounts", [])
        devices = [] if isinstance(data, list) else data.get("devices", [])
        corrs = [] if isinstance(data, list) else data.get("corroborations", [])
        sessions = [] if isinstance(data, list) else data.get("sessions", [])
        if not accounts:
            accounts = _synthesize_accounts(txs)
        is_split, split_ts = _compute_upload_time_split(txs)
        return {
            "id": f"upload-{filename}",
            "name": f"Uploaded Graph: {filename}",
            "description": f"Loaded {len(accounts)} accounts and {len(txs)} transfers.",
            "accounts": accounts,
            "transactions": txs,
            "devices": devices,
            "corroborations": corrs,
            "sessions": sessions,
            "isTimeSplit": is_split,
            "splitTimestamp": split_ts,
        }

    reader = csv.DictReader(io.StringIO(stripped))
    txs: list[dict[str, Any]] = []
    dev_map: dict[str, set[str]] = {}
    for idx, row in enumerate(reader):
        norm = {k.strip().lower().replace(" ", "_"): (v or "").strip() for k, v in row.items() if k}
        frm = norm.get("from") or norm.get("sender") or norm.get("source") or norm.get("src") or norm.get("from_account") or f"SRC-{idx}"
        to = norm.get("to") or norm.get("receiver") or norm.get("target") or norm.get("dst") or norm.get("to_account") or f"DST-{idx}"
        amt = float(norm.get("amount") or norm.get("amt") or norm.get("value") or norm.get("inr") or 0)
        ts = norm.get("timestamp") or norm.get("time") or norm.get("date") or norm.get("datetime") or f"2026-12-{1 + (idx % 15):02d}T{9 + (idx % 12):02d}:15:00+05:30"
        cmp = (norm.get("is_complaint") or norm.get("iscomplaintlinked") or norm.get("complaint") or norm.get("is_fraud") or norm.get("fraud") or "").lower() in {"1", "true", "yes"}
        gap = (norm.get("cross_bank_gap") or norm.get("crossbankgap") or norm.get("external") or "").lower() in {"1", "true"}
        dev = norm.get("device_id") or norm.get("device") or ""
        if dev:
            dev_map.setdefault(dev, set()).add(frm)
        txs.append({
            "id": norm.get("id") or norm.get("tx_id") or norm.get("txid") or f"CSV-TX-{idx + 1}",
            "from": frm,
            "to": to,
            "amount": amt,
            "timestamp": ts,
            "channel": norm.get("channel") or "UPI-P2P",
            "note": norm.get("note") or norm.get("memo") or norm.get("remark") or "Uploaded transfer",
            "isComplaintLinked": cmp,
            "complaintId": f"CSV-CMP-{idx + 1}" if cmp else None,
            "crossBankGap": gap,
        })
    if not txs:
        raise ValueError("No transfer rows found in uploaded CSV/JSON.")
    devices = [{"id": d, "label": f"Uploaded {d}", "os": "Android", "firstSeenDaysAgo": 30, "linkedAccountIds": sorted(accts), "note": "From CSV"} for d, accts in dev_map.items()]
    accounts = _synthesize_accounts(txs, dev_map)
    is_split, split_ts = _compute_upload_time_split(txs)
    return {
        "id": f"csv-{filename}",
        "name": f"Uploaded CSV: {filename}",
        "description": f"Parsed {len(accounts)} accounts and {len(txs)} transfers.",
        "accounts": accounts,
        "transactions": txs,
        "devices": devices,
        "corroborations": [],
        "sessions": [],
        "isTimeSplit": is_split,
        "splitTimestamp": split_ts,
    }


def _synthesize_accounts(txs: list[dict[str, Any]], dev_map: dict[str, set[str]] | None = None) -> list[dict[str, Any]]:
    ids = sorted({t["from"] for t in txs} | {t["to"] for t in txs})
    out: list[dict[str, Any]] = []
    for aid in ids:
        inc = [t for t in txs if t["to"] == aid]
        out_tx = [t for t in txs if t["from"] == aid]
        has_cmp = any(t.get("isComplaintLinked") for t in inc)
        unique_senders = len({t["from"] for t in inc})
        repeat_ratio = max(0.1, 1.0 - unique_senders / len(inc)) if inc else 0.5
        devs = [d for d, s in (dev_map or {}).items() if aid in s]
        is_ext = "ext" in aid.lower()
        out.append({
            "id": aid, "handle": f"{aid.lower()}@okaxis", "displayName": aid,
            "bank": "OFF-DATASET-EXT" if is_ext else "ORG-SIM", "inDataset": not is_ext,
            "accountAgeDays": 60 if has_cmp else 320, "openingBalance": 5000,
            "currentBalance": max(1000, int(sum(t["amount"] for t in inc) - sum(t["amount"] for t in out_tx) + 5000)),
            "registeredCity": "Synthetic", "claimedRole": "Small Merchant" if any(t.get("channel") == "UPI-Merchant" for t in inc) else "Unknown",
            "groundTruth": "unknown", "scenarioTag": "Uploaded Organizer Account",
            "summaryContext": f"Auto-profiled from {len(inc)} incoming and {len(out_tx)} outgoing transfers.",
            "baseline": {"avgDailyInflow": 1200, "avgTicketSize": 1000, "repeatPayerRatio": repeat_ratio, "businessHourRatio": 0.7, "historicalActiveDays": 12 if has_cmp else 180, "dormantDaysBeforeSpike": 30 if has_cmp else 0},
            "deviceIds": devs, "ipAddresses": [],
        })
    return out
