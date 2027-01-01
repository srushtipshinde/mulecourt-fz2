import http.client
import json
import sys
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import server
from eval.paysim import evaluate_paysim_csv, format_markdown_report, load_paysim_pack
from mulecourt_engine.bench import analyze_pack, compute_bench_verdict, export_graphml
from mulecourt_engine.dataset import (
    generate_scale_scenario_pack,
    get_core_demo_pack,
    load_organizer_payload,
)
from mulecourt_engine.defence import evaluate_defence
from mulecourt_engine.prosecutor import evaluate_prosecutor, train_risk_classifier
from mulecourt_engine.tracer import run_recursive_trace, trace_account_range


class TestMuleCourtPythonBackend(unittest.TestCase):
    def test_core_demo_pack_textbook_metrics(self) -> None:
        pack = get_core_demo_pack()
        res = analyze_pack(pack)
        by_id = {a["account"]["id"]: a for a in res["analyses"]}

        mule_b = by_id["ACC-MULE-B"]
        self.assertEqual(mule_b["traceRange"]["certainRangeOnward"], [40000, 50000])
        self.assertEqual(mule_b["traceRange"]["certainRangeInAccount"], [0, 10000])
        self.assertEqual(mule_b["traceRange"]["suggestedLien"], 7143)
        self.assertEqual(mule_b["verdict"], "Urgent review")

        kirana = by_id["ACC-KIRANA-01"]
        self.assertEqual(kirana["verdict"], "Clear")
        self.assertEqual(kirana["defence"]["unexplainedShare"], 0.0)

        metro = by_id["ACC-MERCH-INNOCENT"]
        self.assertEqual(metro["verdict"], "Clear")

        kavita = by_id["ACC-FREELANCE-01"]
        self.assertEqual(kavita["defence"]["outcome"], "Partially supported")
        self.assertEqual(kavita["verdict"], "Review")

        chit = by_id["ACC-CHIT-01"]
        self.assertEqual(chit["verdict"], "Review")
        self.assertEqual(chit["oneQuestion"]["ifTrueVerdict"], "Clear")

        self.assertGreater(res["freezePlan"]["precisionFundsNotHeld"], 0)
        self.assertTrue(res["freezePlan"]["hasEvaluationLabels"])
        self.assertIsNotNone(res["freezePlan"]["legacyInnocentLocked"])
        for item in res["freezePlan"]["items"]:
            self.assertEqual(item["fundsNotHeld"], max(0, item["fullFreezeLockup"] - item["precisionLien"]))
            self.assertLessEqual(item["precisionLien"], item["currentBalance"])
            acc_res = by_id[item["accountId"]]
            if acc_res["traceRange"]:
                self.assertLessEqual(item["precisionLien"], acc_res["traceRange"]["victimFundsIn"])
            else:
                self.assertEqual(item["precisionLien"], 0)
        self.assertIn("<graphml", export_graphml(res["analyses"], pack["transactions"]))

    def test_scale_180_time_split_reduces_false_alerts(self) -> None:
        for seed in (202702, 202799):
            pack = generate_scale_scenario_pack(seed)
            res = analyze_pack(pack)
            report = res["benchmarkReport"]
            self.assertGreater(report["trainCount"], 50)
            self.assertGreater(report["testCount"], 50)
            rules_m = report["metrics"][0]
            mc_m = report["metrics"][2]
            self.assertLess(mc_m["falseAlertRate"], rules_m["falseAlertRate"])
            self.assertGreaterEqual(mc_m["recall"], 0.85)

    def test_csv_upload_parser(self) -> None:
        csv_text = "\n".join([
            "id,from,to,amount,timestamp,channel,is_complaint,device_id",
            "T1,VICTIM-1,MULE-1,40000,2026-12-15T10:00:00+05:30,UPI-P2P,true,DEV-1",
            "T2,MULE-1,EXT-GAP,38000,2026-12-15T10:08:00+05:30,IMPS,false,DEV-1",
        ])
        pack = load_organizer_payload(csv_text, "test.csv")
        res = analyze_pack(pack)
        self.assertEqual(len(pack["transactions"]), 2)
        self.assertTrue(any(a["account"]["id"] == "MULE-1" for a in res["analyses"]))

    def test_shuffling_ground_truth_does_not_change_decisions_traces_or_liens(self) -> None:
        pack = get_core_demo_pack()
        # Add an onward transfer from ACC-MERCH-INNOCENT so innocent_recipient label leak would show up.
        txs = [
            *pack["transactions"],
            {
                "id": "TX-METRO-OUT-LEAKCHECK",
                "from": "ACC-MERCH-INNOCENT",
                "to": "ACC-MULE-D1",
                "amount": 5000,
                "timestamp": "2026-12-15T11:45:00+05:30",
                "channel": "IMPS",
                "note": "Synthetic onward hop for label-leak test",
                "isComplaintLinked": False,
            },
        ]
        # Train before shuffling groundTruth (supervised training legitimately reads labels).
        model = train_risk_classifier(pack["accounts"], txs, pack["devices"], pack["sessions"])

        def run_with_accounts(accounts):
            out = {}
            for acc in accounts:
                pros = evaluate_prosecutor(acc, txs, pack["devices"], pack["sessions"], model)
                defn = evaluate_defence(acc, txs, pack["corroborations"], pack["devices"])
                tr = trace_account_range(acc, accounts, txs)
                rec = run_recursive_trace(acc["id"], accounts, txs, pack["devices"])
                verdict, _ = compute_bench_verdict(pros, defn)
                out[acc["id"]] = (
                    verdict,
                    pros["riskScore"],
                    defn["unexplainedShare"],
                    tr["suggestedLien"] if tr else 0,
                    tr["certainRangeOnward"] if tr else None,
                    [(h["txId"], h["fromId"], h["toId"], h["amount"]) for h in rec["hops"]],
                )
            return out

        baseline = run_with_accounts(pack["accounts"])
        rotated_labels = [a["groundTruth"] for a in pack["accounts"]]
        rotated_labels = rotated_labels[1:] + rotated_labels[:1]
        shuffled_accounts = [
            {**a, "groundTruth": rotated_labels[i]} for i, a in enumerate(pack["accounts"])
        ]
        after = run_with_accounts(shuffled_accounts)
        self.assertEqual(baseline, after)

    def test_unlabelled_one_purchase_csv_is_not_labelled_mule(self) -> None:
        csv_text = "\n".join([
            "id,from,to,amount,timestamp,channel,is_complaint,device_id",
            "T1,BUYER-1,SHOP-1,500,2026-12-15T12:00:00+05:30,UPI-Merchant,false,DEV-BUYER-1",
        ])
        pack = load_organizer_payload(csv_text, "one-purchase.csv")
        for acc in pack["accounts"]:
            self.assertEqual(acc["groundTruth"], "unknown")
        model = train_risk_classifier(pack["accounts"], pack["transactions"], pack["devices"], pack["sessions"])
        self.assertFalse(model["trainedOnSplit"])
        self.assertEqual(model["trainSamples"], 0)
        res = analyze_pack(pack)
        report = res["benchmarkReport"]
        self.assertEqual(report["labeledCount"], 0)
        self.assertFalse(res["freezePlan"]["hasEvaluationLabels"])
        self.assertIsNone(res["freezePlan"]["legacyInnocentLocked"])
        for m in report["metrics"]:
            self.assertIsNone(m["precision"])
            self.assertIsNone(m["recall"])
            self.assertIsNone(m["falseAlertRate"])

    def test_failed_upload_leaves_server_state_intact(self) -> None:
        original_state = server.STATE
        server.STATE = server.AppState()
        httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.MuleCourtHandler)
        port = httpd.server_address[1]
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        thread.start()
        try:
            def post_json(path: str, payload: dict) -> tuple[int, dict]:
                conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
                try:
                    conn.request(
                        "POST",
                        path,
                        body=json.dumps(payload).encode("utf-8"),
                        headers={"Content-Type": "application/json"},
                    )
                    resp = conn.getresponse()
                    raw = resp.read().decode("utf-8")
                    return resp.status, json.loads(raw)
                finally:
                    conn.close()

            def get_json(path: str) -> tuple[int, dict]:
                conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
                try:
                    conn.request("GET", path)
                    resp = conn.getresponse()
                    raw = resp.read().decode("utf-8")
                    return resp.status, json.loads(raw)
                finally:
                    conn.close()

            # Malformed account JSON (missing baseline & balances) must return 400
            bad_pack = {
                "accounts": [{"id": "BAD-1"}],
                "transactions": [{"id": "TX-1", "from": "BAD-1", "to": "BAD-2", "amount": 100, "timestamp": "2026-12-15T10:00:00+05:30"}],
            }
            code, body = post_json("/api/upload", {"filename": "bad.json", "content": json.dumps(bad_pack)})
            self.assertEqual(code, 400)
            self.assertIn("error", body)

            # Old pack must still be active and fully working across health, analyze, and appeal toggle
            h_code, health = get_json("/api/health")
            self.assertEqual(h_code, 200)
            self.assertEqual(health["pack"], "demo-16")

            a_code, analyzed = get_json("/api/analyze")
            self.assertEqual(a_code, 200)
            self.assertEqual(analyzed["pack"]["id"], "demo-16")

            t_code, toggled = post_json("/api/appeal/toggle", {"corroborationId": "CORR-CHIT-ROSTER"})
            self.assertEqual(t_code, 200)
            chit = next(a for a in toggled["analyses"] if a["account"]["id"] == "ACC-CHIT-01")
            self.assertEqual(chit["verdict"], "Clear")
        finally:
            httpd.shutdown()
            httpd.server_close()
            server.STATE = original_state

    def test_request_validation_returns_400_and_404_json(self) -> None:
        original_state = server.STATE
        server.STATE = server.AppState()
        httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.MuleCourtHandler)
        port = httpd.server_address[1]
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        thread.start()
        try:
            def raw_post(path: str, body: bytes, headers: dict[str, str]) -> tuple[int, dict]:
                conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
                try:
                    conn.putrequest("POST", path)
                    for k, v in headers.items():
                        conn.putheader(k, v)
                    conn.endheaders()
                    if body:
                        conn.send(body)
                    resp = conn.getresponse()
                    return resp.status, json.loads(resp.read().decode("utf-8"))
                finally:
                    conn.close()

            # Invalid JSON -> 400
            code, body = raw_post("/api/pack", b"{not-json", {"Content-Type": "application/json", "Content-Length": "9"})
            self.assertEqual(code, 400)
            self.assertIn("error", body)

            # Non-object JSON body -> 400
            arr = b"[1,2,3]"
            code, body = raw_post("/api/pack", arr, {"Content-Type": "application/json", "Content-Length": str(len(arr))})
            self.assertEqual(code, 400)
            self.assertIn("error", body)

            # Bad Content-Length -> 400
            code, body = raw_post("/api/pack", b"", {"Content-Type": "application/json", "Content-Length": "abc"})
            self.assertEqual(code, 400)
            self.assertIn("error", body)

            code, body = raw_post("/api/pack", b"", {"Content-Type": "application/json", "Content-Length": "-5"})
            self.assertEqual(code, 400)
            self.assertIn("error", body)

            # Unknown packId -> 404
            bad_pack = json.dumps({"packId": "does-not-exist"}).encode("utf-8")
            code, body = raw_post("/api/pack", bad_pack, {"Content-Type": "application/json", "Content-Length": str(len(bad_pack))})
            self.assertEqual(code, 404)
            self.assertIn("error", body)

            # Unknown corroborationId -> 404
            bad_corr = json.dumps({"corroborationId": "CORR-MISSING"}).encode("utf-8")
            code, body = raw_post("/api/appeal/toggle", bad_corr, {"Content-Type": "application/json", "Content-Length": str(len(bad_corr))})
            self.assertEqual(code, 404)
            self.assertIn("error", body)

            # Empty corroborationId -> 400
            empty_corr = json.dumps({"corroborationId": ""}).encode("utf-8")
            code, body = raw_post("/api/appeal/toggle", empty_corr, {"Content-Type": "application/json", "Content-Length": str(len(empty_corr))})
            self.assertEqual(code, 400)
            self.assertIn("error", body)

            # Over 5 MB Content-Length -> 413
            code, body = raw_post("/api/upload", b"", {"Content-Type": "application/json", "Content-Length": str(5 * 1024 * 1024 + 1)})
            self.assertEqual(code, 413)
            self.assertIn("error", body)

            # Empty upload content -> 400
            empty_up = json.dumps({"filename": "x.csv", "content": ""}).encode("utf-8")
            code, body = raw_post("/api/upload", empty_up, {"Content-Type": "application/json", "Content-Length": str(len(empty_up))})
            self.assertEqual(code, 400)
            self.assertIn("error", body)

            # Server remains responsive
            conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
            try:
                conn.request("GET", "/api/health")
                resp = conn.getresponse()
                self.assertEqual(resp.status, 200)
                self.assertEqual(json.loads(resp.read().decode("utf-8"))["status"], "ok")
            finally:
                conn.close()
        finally:
            httpd.shutdown()
            httpd.server_close()
            server.STATE = original_state

    def test_paysim_adapter_maps_without_label_leak(self) -> None:
        rows = [
            "step,type,amount,nameOrig,nameDest,isFraud",
            "1,PAYMENT,250,C1,M1,0",
            "2,TRANSFER,15000,C2,M2,1",
            "3,CASH_OUT,15000,M2,C3,1",
            "4,PAYMENT,300,C4,M4,0",
            "5,PAYMENT,420,C5,M5,0",
            "10,PAYMENT,210,C6,M6,0",
            "11,TRANSFER,22000,C7,M7,1",
            "12,CASH_OUT,22000,M7,C8,1",
            "13,PAYMENT,190,C9,M9,0",
            "14,PAYMENT,500,C10,M10,0",
        ]
        with tempfile.NamedTemporaryFile("w", suffix=".csv", delete=False, encoding="utf-8") as tmp:
            tmp.write("\n".join(rows))
            tmp_path = Path(tmp.name)
        try:
            pack = load_paysim_pack(tmp_path, sample_size=100, seed=42, split_fraction=0.5)
            self.assertEqual(pack["devices"], [])
            self.assertEqual(pack["corroborations"], [])
            self.assertEqual(pack["sessions"], [])
            self.assertTrue(all(not t["isComplaintLinked"] for t in pack["transactions"]))
            by_id = {a["id"]: a for a in pack["accounts"]}
            self.assertEqual(by_id["M2"]["groundTruth"], "mule")
            self.assertEqual(by_id["C1"]["groundTruth"], "legit")
            summary = evaluate_paysim_csv(tmp_path, sample_size=100, seed=42, split_fraction=0.5)
            ref = analyze_pack(pack)["benchmarkReport"]
            self.assertEqual(summary["benchmarkReport"]["metrics"], ref["metrics"])
            self.assertEqual(summary["benchmarkReport"]["trainCount"], ref["trainCount"])
            self.assertEqual(summary["benchmarkReport"]["labeledCount"], ref["labeledCount"])
            md = format_markdown_report(summary)
            self.assertIn("Account label derivation rule", md)
            self.assertIn("cannot be evaluated on PaySim", md)
        finally:
            tmp_path.unlink(missing_ok=True)

    def test_scale_pack_matches_shared_parity_snapshot_and_upload_split(self) -> None:
        snap_path = Path(__file__).resolve().parent / "fixtures" / "scale_parity_snapshot.json"
        snap = json.loads(snap_path.read_text(encoding="utf-8"))
        pack = generate_scale_scenario_pack(snap["seed"])
        res = analyze_pack(pack)

        actual_accounts = {
            a["account"]["id"]: {
                "verdict": a["verdict"],
                "riskScore": a["prosecutor"]["riskScore"],
                "mlScore": a["prosecutor"]["mlScore"],
                "unexplainedShare": round(a["defence"]["unexplainedShare"], 6),
            }
            for a in res["analyses"]
        }
        self.assertEqual(actual_accounts, snap["accounts"])
        fp = res["freezePlan"]
        self.assertEqual(
            {
                "legacyFullFreezeTotalLocked": fp["legacyFullFreezeTotalLocked"],
                "legacyInnocentLocked": fp["legacyInnocentLocked"],
                "precisionTotalLien": fp["precisionTotalLien"],
                "precisionFundsNotHeld": fp["precisionFundsNotHeld"],
            },
            snap["freezePlan"],
        )
        self.assertEqual(
            [
                {"stageName": m["stageName"], "tp": m["tp"], "fp": m["fp"], "fn": m["fn"], "tn": m["tn"]}
                for m in res["benchmarkReport"]["metrics"]
            ],
            snap["confusion"],
        )

        # Upload parser parity: >=10 transfers triggers 60/40 time split; cross_bank_gap comes from column.
        rows = ["id,from,to,amount,timestamp,channel,cross_bank_gap"]
        for i in range(10):
            rows.append(f"T{i},A{i},B{i},100,2026-12-{1+i:02d}T10:00:00+05:30,UPI-P2P,{'true' if i == 9 else 'false'}")
        up = load_organizer_payload("\n".join(rows), "split.csv")
        self.assertTrue(up["isTimeSplit"])
        self.assertEqual(up["splitTimestamp"], "2026-12-07T10:00:00+05:30")
        self.assertTrue(up["transactions"][9]["crossBankGap"])
        self.assertFalse(up["transactions"][0]["crossBankGap"])

    def test_sqlite_persistence_survives_store_restart_and_exports(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            db_path = Path(tmpdir) / "test.db"
            original_state = server.STATE
            original_store = server.STORE
            server.STORE = server.SQLiteStore(db_path)
            server.STATE = server.AppState()
            httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.MuleCourtHandler)
            port = httpd.server_address[1]
            thread = threading.Thread(target=httpd.serve_forever, daemon=True)
            thread.start()
            try:
                def call(method: str, path: str, payload: dict | None = None) -> tuple[int, dict]:
                    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
                    try:
                        body = json.dumps(payload).encode("utf-8") if payload is not None else None
                        headers = {"Content-Type": "application/json"} if body is not None else {}
                        conn.request(method, path, body=body, headers=headers)
                        resp = conn.getresponse()
                        return resp.status, json.loads(resp.read().decode("utf-8"))
                    finally:
                        conn.close()

                code, _ = call("POST", "/api/decisions", {
                    "accountId": "ACC-CHIT-01",
                    "disposition": "Approve Clear",
                    "analystNote": "Roster verified",
                    "reviewerName": "Analyst-Test",
                })
                self.assertEqual(code, 200)
                code, _ = call("POST", "/api/appeal/toggle", {"corroborationId": "CORR-CHIT-ROSTER"})
                self.assertEqual(code, 200)

                # Simulate server restart by opening a fresh SQLiteStore on the same file
                restarted = server.SQLiteStore(db_path)
                exported = restarted.export_all()
                self.assertEqual(len(exported["decisions"]), 1)
                self.assertEqual(exported["decisions"][0]["accountId"], "ACC-CHIT-01")
                self.assertEqual(exported["decisions"][0]["disposition"], "Approve Clear")
                self.assertGreaterEqual(len(exported["auditLog"]), 1)
                self.assertEqual(exported["auditLog"][0]["corroborationId"], "CORR-CHIT-ROSTER")

                exp_code, exp_body = call("GET", "/api/export/records")
                self.assertEqual(exp_code, 200)
                self.assertEqual(len(exp_body["decisions"]), 1)
            finally:
                httpd.shutdown()
                httpd.server_close()
                server.STATE = original_state
                server.STORE = original_store


if __name__ == "__main__":
    unittest.main()
