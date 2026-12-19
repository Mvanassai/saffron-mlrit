"""SQLite-backed Break-Glass emergency access manager with column/customer scoping, approval, rejection, revocation, and expiry."""

from __future__ import annotations

import json
import secrets
import sqlite3
import threading
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional


class BreakGlassManager:
    """Manages temporary, justified Break-Glass access grants in a dedicated SQLite governance DB."""

    def __init__(self, db_path: str | Path = "saffron_governance.db") -> None:
        self.db_path = Path(db_path)
        self._lock = threading.Lock()
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(str(self.db_path), check_same_thread=False)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS break_glass_requests (
                    grant_id TEXT PRIMARY KEY,
                    username TEXT NOT NULL,
                    role TEXT NOT NULL,
                    customer_id TEXT NOT NULL,
                    table_name TEXT NOT NULL,
                    columns_json TEXT NOT NULL,
                    reason TEXT NOT NULL,
                    duration_minutes INTEGER NOT NULL,
                    status TEXT NOT NULL,
                    requested_at TEXT NOT NULL,
                    approved_by TEXT,
                    approved_at TEXT,
                    expires_at TEXT,
                    rejected_by TEXT,
                    rejected_at TEXT,
                    rejection_reason TEXT,
                    revoked_by TEXT,
                    revoked_at TEXT
                )
                """
            )
            conn.commit()

    @staticmethod
    def _row_to_dict(row: sqlite3.Row) -> Dict[str, Any]:
        d = dict(row)
        try:
            d["columns"] = json.loads(d.pop("columns_json", "[]"))
        except Exception:
            d["columns"] = []
        return d

    def _expire_due_grants(self, conn: sqlite3.Connection, now: datetime) -> List[Dict[str, Any]]:
        rows = conn.execute(
            "SELECT * FROM break_glass_requests WHERE status = 'APPROVED' AND expires_at IS NOT NULL"
        ).fetchall()
        expired: List[Dict[str, Any]] = []
        for r in rows:
            exp = datetime.fromisoformat(r["expires_at"])
            if exp <= now:
                conn.execute(
                    "UPDATE break_glass_requests SET status = 'EXPIRED' WHERE grant_id = ?",
                    (r["grant_id"],),
                )
                item = self._row_to_dict(r)
                item["status"] = "EXPIRED"
                expired.append(item)
        if expired:
            conn.commit()
        return expired

    def expire_stale_grants(self) -> List[Dict[str, Any]]:
        """Expire any approved grants whose duration has elapsed and return them."""
        now = datetime.now(timezone.utc)
        with self._lock, self._connect() as conn:
            return self._expire_due_grants(conn, now)

    def request_grant(
        self,
        *,
        username: str,
        role: str,
        customer_id: str,
        table_name: str,
        columns: List[str],
        reason: str,
        duration_minutes: int = 15,
    ) -> Dict[str, Any]:
        cid = (customer_id or "").strip()
        if not cid:
            raise ValueError("Customer ID is required.")
        tbl = (table_name or "").strip()
        if not tbl or tbl == "*":
            raise ValueError("A specific database table must be selected.")
        clean_cols = [c.strip() for c in (columns or []) if c and c.strip()]
        if not clean_cols:
            raise ValueError("At least one sensitive column must be specified.")
        if not reason or len(reason.strip()) < 5:
            raise ValueError("Justification reason must be at least 5 characters.")
        if duration_minutes not in (15, 30, 60):
            raise ValueError("Duration must be 15, 30, or 60 minutes.")

        grant_id = f"BG-{secrets.token_hex(4).upper()}"
        now_iso = datetime.now(timezone.utc).isoformat()
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO break_glass_requests (
                    grant_id, username, role, customer_id, table_name, columns_json,
                    reason, duration_minutes, status, requested_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)
                """,
                (
                    grant_id,
                    username,
                    role,
                    cid,
                    tbl,
                    json.dumps(clean_cols),
                    reason.strip(),
                    int(duration_minutes),
                    now_iso,
                ),
            )
            conn.commit()
            row = conn.execute(
                "SELECT * FROM break_glass_requests WHERE grant_id = ?", (grant_id,)
            ).fetchone()
        return self._row_to_dict(row)

    def approve_grant(self, grant_id: str, approver_username: str) -> Dict[str, Any]:
        now = datetime.now(timezone.utc)
        with self._lock, self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM break_glass_requests WHERE grant_id = ?", (grant_id,)
            ).fetchone()
            if not row:
                raise KeyError(f"Break-glass grant '{grant_id}' not found.")
            if row["status"] != "PENDING":
                raise ValueError(f"Grant {grant_id} is {row['status']}, not PENDING.")
            exp_iso = (now + timedelta(minutes=int(row["duration_minutes"]))).isoformat()
            conn.execute(
                """
                UPDATE break_glass_requests
                SET status = 'APPROVED', approved_by = ?, approved_at = ?, expires_at = ?
                WHERE grant_id = ?
                """,
                (approver_username, now.isoformat(), exp_iso, grant_id),
            )
            conn.commit()
            updated = conn.execute(
                "SELECT * FROM break_glass_requests WHERE grant_id = ?", (grant_id,)
            ).fetchone()
        return self._row_to_dict(updated)

    def reject_grant(
        self, grant_id: str, actor_username: str, rejection_reason: Optional[str] = None
    ) -> Dict[str, Any]:
        now = datetime.now(timezone.utc)
        with self._lock, self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM break_glass_requests WHERE grant_id = ?", (grant_id,)
            ).fetchone()
            if not row:
                raise KeyError(f"Break-glass grant '{grant_id}' not found.")
            if row["status"] != "PENDING":
                raise ValueError(f"Grant {grant_id} is {row['status']}, not PENDING.")
            conn.execute(
                """
                UPDATE break_glass_requests
                SET status = 'REJECTED', rejected_by = ?, rejected_at = ?, rejection_reason = ?
                WHERE grant_id = ?
                """,
                (actor_username, now.isoformat(), (rejection_reason or "").strip() or None, grant_id),
            )
            conn.commit()
            updated = conn.execute(
                "SELECT * FROM break_glass_requests WHERE grant_id = ?", (grant_id,)
            ).fetchone()
        return self._row_to_dict(updated)

    def revoke_grant(self, grant_id: str, actor_username: str) -> Dict[str, Any]:
        now = datetime.now(timezone.utc)
        with self._lock, self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM break_glass_requests WHERE grant_id = ?", (grant_id,)
            ).fetchone()
            if not row:
                raise KeyError(f"Break-glass grant '{grant_id}' not found.")
            if row["status"] not in ("PENDING", "APPROVED"):
                raise ValueError(f"Grant {grant_id} is already {row['status']}.")
            conn.execute(
                """
                UPDATE break_glass_requests
                SET status = 'REVOKED', revoked_by = ?, revoked_at = ?
                WHERE grant_id = ?
                """,
                (actor_username, now.isoformat(), grant_id),
            )
            conn.commit()
            updated = conn.execute(
                "SELECT * FROM break_glass_requests WHERE grant_id = ?", (grant_id,)
            ).fetchone()
        return self._row_to_dict(updated)

    def get_active_grants(
        self, username: str, tables_accessed: List[str]
    ) -> tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
        """Return (active_matching_grants, newly_expired_grants) for `username` and `tables_accessed`."""
        now = datetime.now(timezone.utc)
        tables_low = {t.lower() for t in tables_accessed}
        with self._lock, self._connect() as conn:
            expired = self._expire_due_grants(conn, now)
            rows = conn.execute(
                "SELECT * FROM break_glass_requests WHERE LOWER(username) = LOWER(?) AND status = 'APPROVED'",
                (username,),
            ).fetchall()
        active: List[Dict[str, Any]] = []
        for r in rows:
            item = self._row_to_dict(r)
            if item["table_name"].lower() in tables_low:
                active.append(item)
        return active, expired

    def list_grants(self, username: Optional[str] = None) -> tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
        """Return (grants, newly_expired_grants)."""
        now = datetime.now(timezone.utc)
        with self._lock, self._connect() as conn:
            expired = self._expire_due_grants(conn, now)
            if username:
                rows = conn.execute(
                    "SELECT * FROM break_glass_requests WHERE LOWER(username) = LOWER(?) ORDER BY requested_at DESC",
                    (username,),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM break_glass_requests ORDER BY requested_at DESC"
                ).fetchall()
        return [self._row_to_dict(r) for r in rows], expired
