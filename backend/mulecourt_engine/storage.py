"""Stdlib SQLite persistence for investigator decisions and appeal audit log (C13)."""
from __future__ import annotations

import sqlite3
import threading
from contextlib import closing
from pathlib import Path
from typing import Any


class SQLiteStore:
    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path))
        conn.row_factory = sqlite3.Row
        return conn

    def _init_schema(self) -> None:
        with self._lock, closing(self._connect()) as conn, conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS decisions (
                    account_id TEXT PRIMARY KEY,
                    disposition TEXT NOT NULL,
                    analyst_note TEXT NOT NULL,
                    decided_at TEXT NOT NULL,
                    reviewer_name TEXT NOT NULL
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS audit_log (
                    id TEXT PRIMARY KEY,
                    timestamp TEXT NOT NULL,
                    account_id TEXT NOT NULL,
                    corroboration_id TEXT NOT NULL,
                    action TEXT NOT NULL,
                    before_u REAL NOT NULL,
                    after_u REAL NOT NULL,
                    before_verdict TEXT NOT NULL,
                    after_verdict TEXT NOT NULL
                )
                """
            )

    def save_decision(self, decision: dict[str, Any]) -> dict[str, Any]:
        row = {
            "accountId": str(decision["accountId"]),
            "disposition": str(decision["disposition"]),
            "analystNote": str(decision.get("analystNote", "")),
            "decidedAt": str(decision.get("decidedAt", "")),
            "reviewerName": str(decision.get("reviewerName", "Analyst")),
        }
        with self._lock, closing(self._connect()) as conn, conn:
            conn.execute(
                """
                INSERT INTO decisions (account_id, disposition, analyst_note, decided_at, reviewer_name)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(account_id) DO UPDATE SET
                    disposition = excluded.disposition,
                    analyst_note = excluded.analyst_note,
                    decided_at = excluded.decided_at,
                    reviewer_name = excluded.reviewer_name
                """,
                (
                    row["accountId"],
                    row["disposition"],
                    row["analystNote"],
                    row["decidedAt"],
                    row["reviewerName"],
                ),
            )
        return row

    def list_decisions(self) -> list[dict[str, Any]]:
        with self._lock, closing(self._connect()) as conn:
            rows = conn.execute(
                "SELECT account_id, disposition, analyst_note, decided_at, reviewer_name FROM decisions ORDER BY account_id"
            ).fetchall()
        return [
            {
                "accountId": r["account_id"],
                "disposition": r["disposition"],
                "analystNote": r["analyst_note"],
                "decidedAt": r["decided_at"],
                "reviewerName": r["reviewer_name"],
            }
            for r in rows
        ]

    def append_audit(self, entry: dict[str, Any]) -> dict[str, Any]:
        row = {
            "id": str(entry["id"]),
            "timestamp": str(entry["timestamp"]),
            "accountId": str(entry["accountId"]),
            "corroborationId": str(entry["corroborationId"]),
            "action": str(entry["action"]),
            "beforeU": float(entry["beforeU"]),
            "afterU": float(entry["afterU"]),
            "beforeVerdict": str(entry["beforeVerdict"]),
            "afterVerdict": str(entry["afterVerdict"]),
        }
        with self._lock, closing(self._connect()) as conn, conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO audit_log
                    (id, timestamp, account_id, corroboration_id, action, before_u, after_u, before_verdict, after_verdict)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    row["id"],
                    row["timestamp"],
                    row["accountId"],
                    row["corroborationId"],
                    row["action"],
                    row["beforeU"],
                    row["afterU"],
                    row["beforeVerdict"],
                    row["afterVerdict"],
                ),
            )
        return row

    def list_audit_log(self) -> list[dict[str, Any]]:
        with self._lock, closing(self._connect()) as conn:
            rows = conn.execute(
                """
                SELECT id, timestamp, account_id, corroboration_id, action, before_u, after_u, before_verdict, after_verdict
                FROM audit_log
                ORDER BY rowid DESC
                """
            ).fetchall()
        return [
            {
                "id": r["id"],
                "timestamp": r["timestamp"],
                "accountId": r["account_id"],
                "corroborationId": r["corroboration_id"],
                "action": r["action"],
                "beforeU": r["before_u"],
                "afterU": r["after_u"],
                "beforeVerdict": r["before_verdict"],
                "afterVerdict": r["after_verdict"],
            }
            for r in rows
        ]

    def export_all(self) -> dict[str, Any]:
        return {
            "decisions": self.list_decisions(),
            "auditLog": self.list_audit_log(),
        }
