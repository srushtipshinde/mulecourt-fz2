"""Comprehensive HTTP API tests for MuleCourt backend/server.py (C10)."""
from __future__ import annotations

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


class TestMuleCourtServerAPI(unittest.TestCase):
    def setUp(self) -> None:
        self._tmpdir = tempfile.TemporaryDirectory()
        self._orig_state = server.STATE
        self._orig_store = server.STORE
        server.STORE = server.SQLiteStore(Path(self._tmpdir.name) / "api_test.db")
        server.STATE = server.AppState()
        self._httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.MuleCourtHandler)
        self._port = self._httpd.server_address[1]
        self._thread = threading.Thread(target=self._httpd.serve_forever, daemon=True)
        self._thread.start()

    def tearDown(self) -> None:
        self._httpd.shutdown()
        self._httpd.server_close()
        server.STATE = self._orig_state
        server.STORE = self._orig_store
        self._tmpdir.cleanup()

    def _request(
        self,
        method: str,
        path: str,
        body: bytes | None = None,
        headers: dict[str, str] | None = None,
    ) -> tuple[int, dict[str, str], bytes]:
        conn = http.client.HTTPConnection("127.0.0.1", self._port, timeout=5)
        try:
            hdrs = dict(headers or {})
            conn.putrequest(method, path)
            for k, v in hdrs.items():
                conn.putheader(k, v)
            conn.endheaders()
            if body:
                conn.send(body)
            resp = conn.getresponse()
            data = resp.read()
            resp_hdrs = {k.lower(): v for k, v in resp.getheaders()}
            return resp.status, resp_hdrs, data
        finally:
            conn.close()

    def test_all_get_endpoints_and_security_headers(self) -> None:
        for path in (
            "/api/health",
            "/api/analyze",
            "/api/freeze-plan",
            "/api/benchmarks",
            "/api/case/ACC-MULE-B",
            "/api/decisions",
            "/api/audit-log",
            "/api/export/records",
        ):
            code, hdrs, data = self._request("GET", path)
            self.assertEqual(code, 200, path)
            self.assertEqual(hdrs.get("x-content-type-options"), "nosniff")
            self.assertEqual(hdrs.get("x-frame-options"), "DENY")
            self.assertEqual(hdrs.get("referrer-policy"), "no-referrer")
            json.loads(data.decode("utf-8"))

        code, hdrs, data = self._request("GET", "/api/export/graphml")
        self.assertEqual(code, 200)
        self.assertIn(b"<graphml", data)
        self.assertEqual(hdrs.get("x-content-type-options"), "nosniff")

        code, _, data = self._request("GET", "/api/case/NO-SUCH-ACCOUNT")
        self.assertEqual(code, 404)
        self.assertIn("error", json.loads(data.decode("utf-8")))

        code, _, data = self._request("GET", "/api/unknown-endpoint")
        self.assertEqual(code, 404)
        self.assertIn("error", json.loads(data.decode("utf-8")))

    def test_options_and_cors_allowlist(self) -> None:
        code, hdrs, _ = self._request(
            "OPTIONS",
            "/api/health",
            headers={"Origin": "http://127.0.0.1:5173"},
        )
        self.assertEqual(code, 204)
        self.assertEqual(hdrs.get("access-control-allow-origin"), "http://127.0.0.1:5173")

        code, hdrs, _ = self._request(
            "GET",
            "/api/health",
            headers={"Origin": "https://evil.example"},
        )
        self.assertEqual(code, 200)
        self.assertNotIn("access-control-allow-origin", hdrs)

    def test_pack_switch_appeal_toggle_decisions_and_upload(self) -> None:
        # Unknown packId -> 404
        raw = json.dumps({"packId": "invalid"}).encode("utf-8")
        code, _, _ = self._request("POST", "/api/pack", raw, {"Content-Type": "application/json", "Content-Length": str(len(raw))})
        self.assertEqual(code, 404)

        # Valid pack switch
        raw = json.dumps({"packId": "scale-180-split"}).encode("utf-8")
        code, _, data = self._request("POST", "/api/pack", raw, {"Content-Type": "application/json", "Content-Length": str(len(raw))})
        self.assertEqual(code, 200)
        self.assertEqual(json.loads(data.decode("utf-8"))["pack"]["id"], "scale-180-split")

        # Switch back to demo-16 and toggle corroboration
        raw = json.dumps({"packId": "demo-16"}).encode("utf-8")
        code, _, _ = self._request("POST", "/api/pack", raw, {"Content-Type": "application/json", "Content-Length": str(len(raw))})
        self.assertEqual(code, 200)

        raw = json.dumps({"corroborationId": "CORR-CHIT-ROSTER"}).encode("utf-8")
        code, _, data = self._request("POST", "/api/appeal/toggle", raw, {"Content-Type": "application/json", "Content-Length": str(len(raw))})
        self.assertEqual(code, 200)
        chit = next(a for a in json.loads(data.decode("utf-8"))["analyses"] if a["account"]["id"] == "ACC-CHIT-01")
        self.assertEqual(chit["verdict"], "Clear")

        # Persist decision
        raw = json.dumps({
            "accountId": "ACC-CHIT-01",
            "disposition": "Approve Clear",
            "analystNote": "Confirmed roster",
            "reviewerName": "CI-Bot",
        }).encode("utf-8")
        code, _, _ = self._request("POST", "/api/decisions", raw, {"Content-Type": "application/json", "Content-Length": str(len(raw))})
        self.assertEqual(code, 200)

        _, _, dec_raw = self._request("GET", "/api/decisions")
        self.assertEqual(len(json.loads(dec_raw.decode("utf-8"))["decisions"]), 1)

        _, _, aud_raw = self._request("GET", "/api/audit-log")
        self.assertGreaterEqual(len(json.loads(aud_raw.decode("utf-8"))["auditLog"]), 1)

        # Valid CSV upload
        csv_text = "id,from,to,amount,timestamp,channel,is_complaint\nU1,A1,B1,1000,2026-12-15T10:00:00+05:30,UPI-P2P,false"
        raw = json.dumps({"filename": "ok.csv", "content": csv_text}).encode("utf-8")
        code, _, data = self._request("POST", "/api/upload", raw, {"Content-Type": "application/json", "Content-Length": str(len(raw))})
        self.assertEqual(code, 200)
        self.assertEqual(json.loads(data.decode("utf-8"))["pack"]["accountsCount"], 2)

    def test_error_cases_c04_c05_c08_and_log_masking(self) -> None:
        # C04: failed upload leaves current pack intact
        bad_json = json.dumps({"accounts": [{"id": "X"}], "transactions": []})
        raw = json.dumps({"filename": "bad.json", "content": bad_json}).encode("utf-8")
        code, _, _ = self._request("POST", "/api/upload", raw, {"Content-Type": "application/json", "Content-Length": str(len(raw))})
        self.assertEqual(code, 400)
        _, _, h_raw = self._request("GET", "/api/health")
        self.assertEqual(json.loads(h_raw.decode("utf-8"))["pack"], "demo-16")

        # C05: invalid JSON, non-object JSON, bad Content-Length, unknown corrId
        for payload in (b"{bad", b"[1,2]"):
            code, _, _ = self._request("POST", "/api/pack", payload, {"Content-Type": "application/json", "Content-Length": str(len(payload))})
            self.assertEqual(code, 400)

        code, _, _ = self._request("POST", "/api/pack", b"", {"Content-Type": "application/json", "Content-Length": "nope"})
        self.assertEqual(code, 400)

        raw = json.dumps({"corroborationId": "MISSING"}).encode("utf-8")
        code, _, _ = self._request("POST", "/api/appeal/toggle", raw, {"Content-Type": "application/json", "Content-Length": str(len(raw))})
        self.assertEqual(code, 404)

        # C08: >5 MB returns 413
        code, _, _ = self._request("POST", b"/api/upload".decode("utf-8"), b"", {"Content-Type": "application/json", "Content-Length": str(5 * 1024 * 1024 + 1)})
        self.assertEqual(code, 413)

        # C14: account ID is masked in log path helper
        self.assertEqual(server._safe_log_path("/api/case/ACC-MULE-B"), "/api/case/:id")

    def test_optional_api_token_auth_and_rate_limiting(self) -> None:
        import os

        orig_token = os.environ.get("MULECOURT_API_TOKEN")
        orig_limit = os.environ.get("MULECOURT_RATE_LIMIT_PER_MIN")
        server.RATE_LIMITER.reset()
        try:
            os.environ["MULECOURT_API_TOKEN"] = "test-secret-token"
            os.environ["MULECOURT_RATE_LIMIT_PER_MIN"] = "2"

            # /api/health remains open
            code, _, _ = self._request("GET", "/api/health")
            self.assertEqual(code, 200)

            # Protected route without token -> 401
            code, _, _ = self._request("GET", "/api/freeze-plan")
            self.assertEqual(code, 401)

            # Bearer token works (2 requests allowed)
            auth = {"Authorization": "Bearer test-secret-token"}
            self.assertEqual(self._request("GET", "/api/freeze-plan", headers=auth)[0], 200)
            self.assertEqual(self._request("GET", "/api/benchmarks", headers={"X-API-Key": "test-secret-token"})[0], 200)

            # 3rd request within window -> 429 with Retry-After
            code, hdrs, _ = self._request("GET", "/api/benchmarks", headers=auth)
            self.assertEqual(code, 429)
            self.assertEqual(hdrs.get("retry-after"), "60")
        finally:
            server.RATE_LIMITER.reset()
            if orig_token is None:
                os.environ.pop("MULECOURT_API_TOKEN", None)
            else:
                os.environ["MULECOURT_API_TOKEN"] = orig_token
            if orig_limit is None:
                os.environ.pop("MULECOURT_RATE_LIMIT_PER_MIN", None)
            else:
                os.environ["MULECOURT_RATE_LIMIT_PER_MIN"] = orig_limit

    def test_tamper_evident_audit_chain_detects_edits(self) -> None:
        import sqlite3
        from contextlib import closing

        # Create two chained audit entries via appeal toggles
        raw = json.dumps({"corroborationId": "CORR-CHIT-ROSTER"}).encode("utf-8")
        hdrs = {"Content-Type": "application/json", "Content-Length": str(len(raw))}
        self.assertEqual(self._request("POST", "/api/appeal/toggle", raw, hdrs)[0], 200)
        self.assertEqual(self._request("POST", "/api/appeal/toggle", raw, hdrs)[0], 200)

        code, _, data = self._request("GET", "/api/audit-log/verify")
        self.assertEqual(code, 200)
        res = json.loads(data.decode("utf-8"))
        self.assertTrue(res["valid"])
        self.assertEqual(res["entriesChecked"], 2)
        self.assertIsNone(res["brokenAtId"])

        # Tamper directly with row 1 in SQLite and verify chain catches it
        with closing(sqlite3.connect(str(server.STORE.db_path))) as conn, conn:
            conn.execute("UPDATE audit_log SET after_verdict = 'TamperedVerdict' WHERE rowid = 1")

        code, _, data = self._request("GET", "/api/audit-log/verify")
        self.assertEqual(code, 200)
        tampered = json.loads(data.decode("utf-8"))
        self.assertFalse(tampered["valid"])
        self.assertIsNotNone(tampered["brokenAtId"])

    def test_session_id_isolates_visitor_state(self) -> None:
        server.SESSIONS.reset()
        # Invalid session header -> 400
        code, _, _ = self._request("GET", "/api/health", headers={"X-Session-Id": "bad session!"})
        self.assertEqual(code, 400)

        # Visitor alice switches to scale-180-split
        raw = json.dumps({"packId": "scale-180-split"}).encode("utf-8")
        code, _, _ = self._request(
            "POST",
            "/api/pack",
            raw,
            {"Content-Type": "application/json", "Content-Length": str(len(raw)), "X-Session-Id": "alice_1"},
        )
        self.assertEqual(code, 200)

        # Alice sees scale-180-split; Bob stays isolated on demo-16
        _, _, alice_h = self._request("GET", "/api/health", headers={"X-Session-Id": "alice_1"})
        _, _, bob_h = self._request("GET", "/api/health", headers={"X-Session-Id": "bob_2"})
        self.assertEqual(json.loads(alice_h.decode("utf-8"))["pack"], "scale-180-split")
        self.assertEqual(json.loads(bob_h.decode("utf-8"))["pack"], "demo-16")
        server.SESSIONS.reset()


if __name__ == "__main__":
    unittest.main()
