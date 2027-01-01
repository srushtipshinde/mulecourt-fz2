"""Zero-dependency Python 3.14 HTTP JSON API + Production Static Server for MuleCourt FZ-2.

Serves:
  - /api/* endpoints for MuleCourt Prosecutor, Defence (U), Tri-Accounting, Appeal Replay & Exports
  - Built frontend SPA from ../frontend/dist (or ./static) for single-port production deployment
"""
from __future__ import annotations

import json
import mimetypes
import os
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

BASE_DIR = Path(__file__).resolve().parent
STATIC_CANDIDATES = [
    BASE_DIR / "static",
    BASE_DIR.parent / "frontend" / "dist",
]


def resolve_static_dir() -> Path | None:
    for p in STATIC_CANDIDATES:
        if p.is_dir() and (p / "index.html").is_file():
            return p
    return None


class AppState:
    def __init__(self) -> None:
        self.pack: dict[str, Any] = get_core_demo_pack()
        self.result: dict[str, Any] = analyze_pack(self.pack)

    def set_pack(self, pack: dict[str, Any]) -> dict[str, Any]:
        self.pack = pack
        self.result = analyze_pack(self.pack)
        return self.payload()

    def toggle_corroboration(self, corr_id: str) -> dict[str, Any]:
        for c in self.pack["corroborations"]:
            if c["id"] == corr_id:
                c["currentlyVerified"] = not c["currentlyVerified"]
        self.result = analyze_pack(self.pack)
        return self.payload()

    def payload(self) -> dict[str, Any]:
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
            **self.result,
        }


STATE = AppState()


class MuleCourtHandler(BaseHTTPRequestHandler):
    def _send_cors_headers(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def _send_json(self, code: int, data: Any) -> None:
        body = json.dumps(data).encode("utf-8")
        self.send_response(code)
        self._send_cors_headers()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _serve_static(self, req_path: str) -> bool:
        static_dir = resolve_static_dir()
        if not static_dir:
            return False
        rel = req_path.lstrip("/") or "index.html"
        target = (static_dir / rel).resolve()
        # Prevent path traversal outside static_dir
        if not str(target).startswith(str(static_dir.resolve())) or not target.is_file():
            target = static_dir / "index.html"
        mime, _ = mimetypes.guess_type(str(target))
        if target.suffix == ".js":
            mime = "application/javascript; charset=utf-8"
        elif target.suffix == ".css":
            mime = "text/css; charset=utf-8"
        elif target.suffix == ".html":
            mime = "text/html; charset=utf-8"
        data = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", mime or "application/octet-stream")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)
        return True

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self._send_cors_headers()
        self.end_headers()

    def do_GET(self) -> None:
        path = urlparse(self.path).path
        if path == "/api/health":
            self._send_json(200, {"status": "ok", "pack": STATE.pack["id"], "staticReady": resolve_static_dir() is not None})
        elif path == "/api/analyze":
            self._send_json(200, STATE.payload())
        elif path == "/api/freeze-plan":
            self._send_json(200, STATE.result["freezePlan"])
        elif path == "/api/benchmarks":
            self._send_json(200, STATE.result["benchmarkReport"])
        elif path.startswith("/api/case/"):
            aid = path.split("/api/case/", 1)[1]
            match = next((a for a in STATE.result["analyses"] if a["account"]["id"] == aid), None)
            if not match:
                self._send_json(404, {"error": f"Account {aid} not found"})
            else:
                self._send_json(200, match)
        elif path == "/api/export/graphml":
            xml = export_graphml(STATE.result["analyses"], STATE.pack["transactions"]).encode("utf-8")
            self.send_response(200)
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
        path = urlparse(self.path).path
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length).decode("utf-8") if length > 0 else "{}"
        body = json.loads(raw)

        if path == "/api/pack":
            pid = body.get("packId", "demo-16")
            pack = generate_scale_scenario_pack() if pid == "scale-180-split" else get_core_demo_pack()
            self._send_json(200, STATE.set_pack(pack))
        elif path == "/api/appeal/toggle":
            cid = body.get("corroborationId", "")
            self._send_json(200, STATE.toggle_corroboration(cid))
        elif path == "/api/upload":
            try:
                pack = load_organizer_payload(body.get("content", ""), body.get("filename", "upload.csv"))
                self._send_json(200, STATE.set_pack(pack))
            except Exception as exc:
                self._send_json(400, {"error": str(exc)})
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
