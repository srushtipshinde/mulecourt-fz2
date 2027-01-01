"""Zero-dependency Python 3.14 HTTP JSON API + Production Static Server for MuleCourt FZ-2.

NOTE (C08): Prototype state is shared in memory across all visitors and there is NO authentication.
Do not expose this server with real personal or banking data.

Serves:
  - /api/* endpoints for MuleCourt Prosecutor, Defence (U), Tri-Accounting, Appeal Replay & Exports
  - Built frontend SPA from ../frontend/dist (or ./static) for single-port production deployment
"""
from __future__ import annotations

import copy
import hmac
import json
import logging
import math
import mimetypes
import os
import re
import threading
import time
from collections import deque
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from mulecourt_engine.bench import analyze_pack, export_graphml
from mulecourt_engine.dataset import (
    generate_scale_scenario_pack,
    get_core_demo_pack,
    load_organizer_payload,
)
from mulecourt_engine.storage import SQLiteStore

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = Path(os.environ.get("MULECOURT_DB_PATH", str(BASE_DIR / "data" / "mulecourt.db")))
STATIC_CANDIDATES = [
    BASE_DIR / "static",
    BASE_DIR.parent / "frontend" / "dist",
]


def resolve_static_dir() -> Path | None:
    for p in STATIC_CANDIDATES:
        if p.is_dir() and (p / "index.html").is_file():
            return p
    return None


MAX_BODY_BYTES = 5 * 1024 * 1024  # 5 MB request body limit
VALID_PACK_IDS = {"demo-16", "scale-180-split"}
DEFAULT_CORS_ORIGINS = "http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:8000,http://localhost:8000"


def get_allowed_cors_origins() -> list[str]:
    raw = os.environ.get("MULECOURT_CORS_ORIGINS", DEFAULT_CORS_ORIGINS)
    return [o.strip() for o in raw.split(",") if o.strip()]


class RateLimiter:
    """Thread-safe sliding 60-second per-IP rate limiter for /api/* routes."""

    def __init__(self, limit_per_min: int | None = None) -> None:
        self._limit_override = limit_per_min
        self._lock = threading.Lock()
        self._hits: dict[str, deque[float]] = {}

    def limit(self) -> int:
        if self._limit_override is not None:
            return self._limit_override
        raw = os.environ.get("MULECOURT_RATE_LIMIT_PER_MIN", "120").strip()
        try:
            return max(0, int(raw))
        except ValueError:
            return 120

    def allow(self, client_ip: str) -> bool:
        lim = self.limit()
        if lim <= 0:
            return True
        now = time.monotonic()
        cutoff = now - 60.0
        with self._lock:
            q = self._hits.setdefault(client_ip, deque())
            while q and q[0] < cutoff:
                q.popleft()
            if len(q) >= lim:
                return False
            q.append(now)
            return True

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


RATE_LIMITER = RateLimiter()


def is_authorized(headers: Any) -> bool:
    """Optional token auth via MULECOURT_API_TOKEN (open when unset for demo/local use)."""
    expected = os.environ.get("MULECOURT_API_TOKEN", "")
    if not expected:
        return True
    auth_header = headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        token = auth_header[7:].strip()
        return hmac.compare_digest(token, expected)
    api_key = headers.get("X-API-Key", "")
    if api_key:
        return hmac.compare_digest(api_key, expected)
    return False


LOGGER = logging.getLogger("mulecourt.server")
if not LOGGER.handlers:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")


def _safe_log_path(path: str) -> str:
    if path.startswith("/api/case/"):
        return "/api/case/:id"
    return path

REQUIRED_BASELINE_FIELDS = (
    "avgDailyInflow",
    "repeatPayerRatio",
    "businessHourRatio",
    "historicalActiveDays",
    "dormantDaysBeforeSpike",
)


def _is_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def validate_pack(pack: dict[str, Any]) -> None:
    """Validate required pack, account, and transaction fields before analysis."""
    if not isinstance(pack, dict):
        raise ValueError("Dataset pack must be a JSON object.")
    for key in ("accounts", "transactions", "devices", "corroborations", "sessions"):
        if key not in pack or not isinstance(pack[key], list):
            raise ValueError(f"Dataset pack field '{key}' must be a list.")
    if not pack["accounts"]:
        raise ValueError("Dataset pack must contain at least one account.")
    if not pack["transactions"]:
        raise ValueError("Dataset pack must contain at least one transaction.")

    for i, acc in enumerate(pack["accounts"]):
        if not isinstance(acc, dict):
            raise ValueError(f"accounts[{i}] must be an object.")
        if not isinstance(acc.get("id"), str) or not acc["id"].strip():
            raise ValueError(f"accounts[{i}] missing non-empty string 'id'.")
        if not isinstance(acc.get("inDataset"), bool):
            raise ValueError(f"accounts[{i}] ('{acc['id']}') missing boolean 'inDataset'.")
        for num_key in ("openingBalance", "currentBalance"):
            if not _is_number(acc.get(num_key)):
                raise ValueError(f"accounts[{i}] ('{acc['id']}') missing numeric '{num_key}'.")
        baseline = acc.get("baseline")
        if not isinstance(baseline, dict):
            raise ValueError(f"accounts[{i}] ('{acc['id']}') missing object 'baseline'.")
        for b_key in REQUIRED_BASELINE_FIELDS:
            if not _is_number(baseline.get(b_key)):
                raise ValueError(f"accounts[{i}] ('{acc['id']}') missing numeric 'baseline.{b_key}'.")
        if not isinstance(acc.get("claimedRole"), str):
            raise ValueError(f"accounts[{i}] ('{acc['id']}') missing string 'claimedRole'.")
        if not isinstance(acc.get("displayName"), str):
            raise ValueError(f"accounts[{i}] ('{acc['id']}') missing string 'displayName'.")

    for i, tx in enumerate(pack["transactions"]):
        if not isinstance(tx, dict):
            raise ValueError(f"transactions[{i}] must be an object.")
        for str_key in ("id", "from", "to", "timestamp"):
            if not isinstance(tx.get(str_key), str) or not tx[str_key].strip():
                raise ValueError(f"transactions[{i}] missing non-empty string '{str_key}'.")
        if not _is_number(tx.get("amount")) or tx["amount"] < 0:
            raise ValueError(f"transactions[{i}] ('{tx['id']}') missing non-negative numeric 'amount'.")
        try:
            datetime.fromisoformat(tx["timestamp"])
        except ValueError as exc:
            raise ValueError(f"transactions[{i}] ('{tx['id']}') has invalid ISO timestamp '{tx['timestamp']}'.") from exc


class AppState:
    def __init__(self) -> None:
        self._lock = threading.RLock()
        self.pack: dict[str, Any] = get_core_demo_pack()
        self.result: dict[str, Any] = analyze_pack(self.pack)

    def set_pack(self, pack: dict[str, Any]) -> dict[str, Any]:
        validate_pack(pack)
        result = analyze_pack(pack)
        with self._lock:
            self.pack = pack
            self.result = result
            return self.payload()

    def toggle_corroboration(self, corr_id: str) -> dict[str, Any]:
        if not isinstance(corr_id, str) or not corr_id.strip():
            raise ValueError("Field 'corroborationId' must be a non-empty string.")
        with self._lock:
            candidate = copy.deepcopy(self.pack)
            found = False
            for c in candidate["corroborations"]:
                if c["id"] == corr_id:
                    acct_id = c["accountId"]
                    was_verified = bool(c["currentlyVerified"])
                    c["currentlyVerified"] = not was_verified
                    found = True
                    break
            if not found:
                raise KeyError(f"Corroboration '{corr_id}' not found.")
            before_case = next((a for a in self.result["analyses"] if a["account"]["id"] == acct_id), None)
            result = analyze_pack(candidate)
            after_case = next((a for a in result["analyses"] if a["account"]["id"] == acct_id), None)
            self.pack = candidate
            self.result = result
            if before_case and after_case:
                STORE.append_audit({
                    "id": f"AUD-{int(time.time() * 1000)}-{corr_id}",
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                    "accountId": acct_id,
                    "corroborationId": corr_id,
                    "action": "REVOKED" if was_verified else "VERIFIED",
                    "beforeU": before_case["defence"]["unexplainedShare"],
                    "afterU": after_case["defence"]["unexplainedShare"],
                    "beforeVerdict": before_case["verdict"],
                    "afterVerdict": after_case["verdict"],
                })
            return self.payload()

    def snapshot_health(self) -> dict[str, Any]:
        with self._lock:
            return {"status": "ok", "pack": self.pack["id"], "staticReady": resolve_static_dir() is not None}

    def snapshot_freeze_plan(self) -> dict[str, Any]:
        with self._lock:
            return copy.deepcopy(self.result["freezePlan"])

    def snapshot_benchmarks(self) -> dict[str, Any]:
        with self._lock:
            return copy.deepcopy(self.result["benchmarkReport"])

    def snapshot_case(self, aid: str) -> dict[str, Any] | None:
        with self._lock:
            match = next((a for a in self.result["analyses"] if a["account"]["id"] == aid), None)
            return copy.deepcopy(match) if match else None

    def export_xml(self) -> bytes:
        with self._lock:
            return export_graphml(self.result["analyses"], self.pack["transactions"]).encode("utf-8")

    def payload(self) -> dict[str, Any]:
        with self._lock:
            return {
                "pack": {
                    "id": self.pack["id"],
                    "name": self.pack["name"],
                    "description": self.pack["description"],
                    "isTimeSplit": self.pack.get("isTimeSplit", False),
                    "splitTimestamp": self.pack.get("splitTimestamp"),
                    "accountsCount": len(self.pack["accounts"]),
                    "transactionsCount": len(self.pack["transactions"]),
                },
                **copy.deepcopy(self.result),
            }


SESSION_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


class SessionStateManager:
    """TTL-evicting per-session AppState store keyed by optional X-Session-Id header."""

    def __init__(self, ttl_sec: float = 3600.0, max_sessions: int = 64) -> None:
        self._lock = threading.RLock()
        self._ttl_sec = ttl_sec
        self._max_sessions = max_sessions
        self._sessions: dict[str, tuple[AppState, float]] = {}

    def get(self, session_id: str | None) -> AppState:
        sid = session_id or "default"
        if sid == "default":
            return STATE
        now = time.monotonic()
        with self._lock:
            expired = [k for k, (_, ts) in self._sessions.items() if now - ts > self._ttl_sec]
            for k in expired:
                self._sessions.pop(k, None)
            if sid in self._sessions:
                st, _ = self._sessions[sid]
                self._sessions[sid] = (st, now)
                return st
            if len(self._sessions) >= self._max_sessions:
                oldest = min(self._sessions.items(), key=lambda item: item[1][1])[0]
                self._sessions.pop(oldest, None)
            st = AppState()
            self._sessions[sid] = (st, now)
            return st

    def reset(self) -> None:
        with self._lock:
            self._sessions.clear()


STATE = AppState()
SESSIONS = SessionStateManager()
STORE = SQLiteStore(DB_PATH)


class MuleCourtHandler(BaseHTTPRequestHandler):
    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        # Replaced by structured request logging without account IDs/data.
        return

    def _send_security_headers(self) -> None:
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")

    def _send_cors_headers(self) -> None:
        allowed = get_allowed_cors_origins()
        origin = self.headers.get("Origin", "")
        if "*" in allowed:
            self.send_header("Access-Control-Allow-Origin", "*")
        elif origin and origin in allowed:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization, X-API-Key, X-Session-Id")

    def _log_request(self, method: str, path: str, status: int, started_at: float) -> None:
        dur_ms = (time.perf_counter() - started_at) * 1000.0
        LOGGER.info("method=%s path=%s status=%d duration_ms=%.2f", method, _safe_log_path(path), status, dur_ms)

    def _send_json(self, code: int, data: Any, extra_headers: dict[str, str] | None = None) -> None:
        self._last_status = code
        body = json.dumps(data).encode("utf-8")
        self.send_response(code)
        self._send_security_headers()
        self._send_cors_headers()
        if extra_headers:
            for k, v in extra_headers.items():
                self.send_header(k, v)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _check_api_guards(self, path: str) -> bool:
        if not path.startswith("/api/") or path == "/api/health":
            return True
        if not is_authorized(self.headers):
            self._send_json(401, {"error": "Unauthorized: valid API token required."})
            return False
        client_ip = self.client_address[0] if self.client_address else "unknown"
        if not RATE_LIMITER.allow(client_ip):
            self._send_json(
                429,
                {"error": "Rate limit exceeded. Retry shortly."},
                extra_headers={"Retry-After": "60"},
            )
            return False
        return True

    def _serve_static(self, req_path: str) -> bool:
        static_dir = resolve_static_dir()
        if not static_dir:
            return False
        rel = req_path.lstrip("/") or "index.html"
        root = static_dir.resolve()
        target = (root / rel).resolve()
        # Prevent path traversal outside static_dir using Path.is_relative_to
        if not target.is_relative_to(root) or not target.is_file():
            target = root / "index.html"
        mime, _ = mimetypes.guess_type(str(target))
        if target.suffix == ".js":
            mime = "application/javascript; charset=utf-8"
        elif target.suffix == ".css":
            mime = "text/css; charset=utf-8"
        elif target.suffix == ".html":
            mime = "text/html; charset=utf-8"
        data = target.read_bytes()
        self._last_status = 200
        self.send_response(200)
        self._send_security_headers()
        self.send_header("Content-Type", mime or "application/octet-stream")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)
        return True

    def do_OPTIONS(self) -> None:
        started = time.perf_counter()
        path = urlparse(self.path).path
        self._last_status = 204
        self.send_response(204)
        self._send_security_headers()
        self._send_cors_headers()
        self.end_headers()
        self._log_request("OPTIONS", path, 204, started)

    def do_GET(self) -> None:
        started = time.perf_counter()
        path = urlparse(self.path).path
        self._last_status = 500
        try:
            if not self._check_api_guards(path):
                return
            self._handle_get(path)
        except Exception:
            LOGGER.error("Unhandled GET error on path=%s", _safe_log_path(path))
            self._send_json(500, {"error": "Internal server error."})
        finally:
            self._log_request("GET", path, self._last_status, started)

    def _resolve_session_state(self) -> AppState | None:
        raw_sid = self.headers.get("X-Session-Id", "").strip()
        if not raw_sid:
            return SESSIONS.get(None)
        if not SESSION_ID_RE.match(raw_sid):
            self._send_json(400, {"error": "Invalid X-Session-Id header (use 1-64 chars of A-Z, a-z, 0-9, _, -)."})
            return None
        return SESSIONS.get(raw_sid)

    def _handle_get(self, path: str) -> None:
        state = self._resolve_session_state() if path.startswith("/api/") else STATE
        if state is None:
            return
        if path == "/api/health":
            self._send_json(200, state.snapshot_health())
        elif path == "/api/analyze":
            self._send_json(200, state.payload())
        elif path == "/api/freeze-plan":
            self._send_json(200, state.snapshot_freeze_plan())
        elif path == "/api/benchmarks":
            self._send_json(200, state.snapshot_benchmarks())
        elif path == "/api/decisions":
            self._send_json(200, {"decisions": STORE.list_decisions()})
        elif path == "/api/audit-log":
            self._send_json(200, {"auditLog": STORE.list_audit_log()})
        elif path == "/api/audit-log/verify":
            self._send_json(200, STORE.verify_audit_chain())
        elif path == "/api/export/records":
            self._send_json(200, STORE.export_all())
        elif path.startswith("/api/case/"):
            aid = path.split("/api/case/", 1)[1]
            match = state.snapshot_case(aid)
            if not match:
                self._send_json(404, {"error": f"Account {aid} not found"})
            else:
                self._send_json(200, match)
        elif path == "/api/export/graphml":
            xml = state.export_xml()
            self._last_status = 200
            self.send_response(200)
            self._send_security_headers()
            self._send_cors_headers()
            self.send_header("Content-Type", "application/xml; charset=utf-8")
            self.send_header("Content-Length", str(len(xml)))
            self.end_headers()
            self.wfile.write(xml)
        elif not path.startswith("/api/"):
            if not self._serve_static(path):
                self._send_json(404, {"error": "Frontend dist/ not built yet. Run `npm run build` in frontend/ or open Vite dev server."})
        else:
            self._send_json(404, {"error": f"Unknown endpoint {path}"})

    def do_POST(self) -> None:
        started = time.perf_counter()
        path = urlparse(self.path).path
        self._last_status = 500
        try:
            if not self._check_api_guards(path):
                return
            self._handle_post(path)
        except Exception:
            LOGGER.error("Unhandled POST error on path=%s", _safe_log_path(path))
            self._send_json(500, {"error": "Internal server error."})
        finally:
            self._log_request("POST", path, self._last_status, started)

    def _handle_post(self, path: str) -> None:
        raw_len = self.headers.get("Content-Length")
        if raw_len is None or raw_len == "":
            length = 0
        else:
            try:
                length = int(raw_len)
            except ValueError:
                self._send_json(400, {"error": "Invalid Content-Length header."})
                return
            if length < 0:
                self._send_json(400, {"error": "Invalid Content-Length header."})
                return
            if length > MAX_BODY_BYTES:
                self._send_json(413, {"error": "Request body exceeds 5 MB limit."})
                return

        try:
            raw = self.rfile.read(length).decode("utf-8") if length > 0 else "{}"
        except UnicodeDecodeError:
            self._send_json(400, {"error": "Request body must be valid UTF-8."})
            return

        try:
            body = json.loads(raw)
        except json.JSONDecodeError:
            self._send_json(400, {"error": "Invalid JSON body."})
            return

        if not isinstance(body, dict):
            self._send_json(400, {"error": "Request body must be a JSON object."})
            return

        state = self._resolve_session_state()
        if state is None:
            return

        if path == "/api/pack":
            pid = body.get("packId", "demo-16")
            if not isinstance(pid, str) or not pid.strip():
                self._send_json(400, {"error": "Field 'packId' must be a non-empty string."})
                return
            if pid not in VALID_PACK_IDS:
                self._send_json(404, {"error": f"Unknown packId '{pid}'."})
                return
            pack = generate_scale_scenario_pack() if pid == "scale-180-split" else get_core_demo_pack()
            self._send_json(200, state.set_pack(pack))
        elif path == "/api/appeal/toggle":
            cid = body.get("corroborationId")
            try:
                self._send_json(200, state.toggle_corroboration(cid))
            except ValueError as exc:
                self._send_json(400, {"error": str(exc)})
            except KeyError as exc:
                self._send_json(404, {"error": str(exc).strip("'")})
        elif path == "/api/upload":
            content = body.get("content")
            filename = body.get("filename", "upload.csv")
            if not isinstance(content, str) or not content.strip():
                self._send_json(400, {"error": "Field 'content' must be a non-empty string."})
                return
            if not isinstance(filename, str):
                self._send_json(400, {"error": "Field 'filename' must be a string."})
                return
            try:
                pack = load_organizer_payload(content, filename)
                self._send_json(200, state.set_pack(pack))
            except Exception as exc:
                self._send_json(400, {"error": str(exc)})
        elif path == "/api/decisions":
            account_id = body.get("accountId")
            disposition = body.get("disposition")
            reviewer = body.get("reviewerName")
            if not isinstance(account_id, str) or not account_id.strip():
                self._send_json(400, {"error": "Field 'accountId' must be a non-empty string."})
                return
            if not isinstance(disposition, str) or not disposition.strip():
                self._send_json(400, {"error": "Field 'disposition' must be a non-empty string."})
                return
            if not isinstance(reviewer, str) or not reviewer.strip():
                self._send_json(400, {"error": "Field 'reviewerName' must be a non-empty string."})
                return
            saved = STORE.save_decision({
                "accountId": account_id.strip(),
                "disposition": disposition.strip(),
                "analystNote": body.get("analystNote", "") if isinstance(body.get("analystNote", ""), str) else "",
                "decidedAt": body.get("decidedAt") or datetime.now(timezone.utc).isoformat(),
                "reviewerName": reviewer.strip(),
            })
            self._send_json(200, {"decision": saved})
        else:
            self._send_json(404, {"error": f"Unknown endpoint {path}"})


def main() -> None:
    port = int(os.environ.get("PORT", "8000"))
    host = os.environ.get("HOST", "0.0.0.0" if "PORT" in os.environ else "127.0.0.1")
    srv = ThreadingHTTPServer((host, port), MuleCourtHandler)
    print(f"MuleCourt Full-Stack Server listening on http://{host}:{port}")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        srv.server_close()


if __name__ == "__main__":
    main()
