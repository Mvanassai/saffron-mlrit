"""Tests for Context-Aware PII, Relationship-Aware PII, Risk Score, Break-Glass, Schema Drift, and Simulator."""

from __future__ import annotations

import json
import shutil
import sqlite3
from pathlib import Path

from fastapi.testclient import TestClient

from saffron_masking.api.server import create_app

SQLITE_DB = "sql/sqlite/saffron_bank.db"


def _make_client(tmp_path: Path) -> tuple[TestClient, Path, Path]:
    policy_path = tmp_path / "policy.json"
    audit_path = tmp_path / "audit.jsonl"
    app = create_app(
        default_policy_path=str(policy_path),
        default_audit_path=str(audit_path),
        users_csv_path="data/users.csv",
    )
    return TestClient(app), policy_path, audit_path


def _login(client: TestClient, username: str) -> str:
    resp = client.post("/auth/login", json={"username": username, "password": "saffron123"})
    assert resp.status_code == 200
    return resp.json()["token"]


def test_context_relationship_and_risk_score(tmp_path: Path) -> None:
    """Features 1, 2, 3: Context-aware filtering, relationship propagation, and Privacy Risk Score."""
    client, policy_path, _ = _make_client(tmp_path)
    admin_tok = _login(client, "admin_anita")

    scan = client.post(
        "/scan",
        json={"db_target": SQLITE_DB, "output_path": str(policy_path)},
        headers={"Authorization": f"Bearer {admin_tok}"},
    )
    assert scan.status_code == 200
    policy = json.loads(policy_path.read_text(encoding="utf-8"))

    # 1. Context-aware: transactions.rrn (12 digits) must NOT be falsely tagged as AADHAAR
    rrn_col = policy["tables"]["transactions"]["columns"]["rrn"]
    assert rrn_col["pii_type"] != "AADHAAR"
    aadhaar_col = policy["tables"]["kyc_records"]["columns"]["aadhaar_no"]
    assert aadhaar_col["pii_type"] == "AADHAAR"
    assert aadhaar_col["context_verified"] is True

    # 2. Relationship-aware: cross-table relationships & linked sensitive tables
    assert policy["summary"]["relationship_count"] >= 8
    assert "kyc_records" in policy["tables"]["customers"]["related_sensitive_tables"]
    assert "customers" in policy["tables"]["accounts"]["related_sensitive_tables"]

    # 3. Privacy Risk Score: 0-100 score + tier on every table
    assert 0 < policy["summary"]["overall_risk_score"] <= 100
    assert len(policy["summary"]["high_risk_tables"]) >= 1
    for tmeta in policy["tables"].values():
        assert 0.0 <= tmeta["privacy_risk_score"] <= 100.0
        assert tmeta["risk_tier"] in ("CRITICAL", "HIGH", "MEDIUM", "LOW")


def test_break_glass_access_lifecycle(tmp_path: Path) -> None:
    """Feature 4: Scoped Break-Glass (customer_id + columns) with Approve, Reject, Expiry, Revoke & Postgres."""
    client, policy_path, _ = _make_client(tmp_path)
    admin_tok = _login(client, "admin_anita")
    support_tok = _login(client, "support_ravi")
    analyst_tok = _login(client, "analyst_kavya")

    client.post(
        "/scan",
        json={"db_target": SQLITE_DB, "output_path": str(policy_path)},
        headers={"Authorization": f"Bearer {admin_tok}"},
    )

    # Fetch two real customer_ids via Admin
    cids_resp = client.post(
        "/query",
        json={"sql": "SELECT customer_id FROM customers ORDER BY customer_id LIMIT 2", "role": "Admin", "db_target": SQLITE_DB, "policy_path": str(policy_path)},
        headers={"Authorization": f"Bearer {admin_tok}"},
    )
    cid_a = cids_resp.json()["rows"][0]["customer_id"]
    cid_b = cids_resp.json()["rows"][1]["customer_id"]

    sql = "SELECT customer_id, mob_no, emailid FROM customers ORDER BY customer_id LIMIT 2"
    # Before Break-Glass: Support gets partial masking on both mob_no and emailid
    r_before = client.post(
        "/query",
        json={"sql": sql, "role": "Support", "db_target": SQLITE_DB, "policy_path": str(policy_path)},
        headers={"Authorization": f"Bearer {support_tok}"},
    )
    assert r_before.status_code == 200
    assert "*" in r_before.json()["rows"][0]["mob_no"] or "X" in r_before.json()["rows"][0]["mob_no"]
    assert r_before.json()["break_glass_active"] is False

    # Support requests Break-Glass ONLY for cid_a and ONLY for column ['mob_no']
    req_r = client.post(
        "/break-glass/request",
        json={
            "customer_id": cid_a,
            "table_name": "customers",
            "columns": ["mob_no"],
            "reason": "Fraud incident INC-402 verification",
            "duration_minutes": 15,
        },
        headers={"Authorization": f"Bearer {support_tok}"},
    )
    assert req_r.status_code == 200
    grant_id = req_r.json()["grant"]["grant_id"]
    assert req_r.json()["grant"]["status"] == "PENDING"

    # Analyst requests Break-Glass and Admin rejects it
    rej_req = client.post(
        "/break-glass/request",
        json={
            "customer_id": cid_b,
            "table_name": "customers",
            "columns": ["emailid"],
            "reason": "Routine check without ticket",
            "duration_minutes": 30,
        },
        headers={"Authorization": f"Bearer {analyst_tok}"},
    )
    assert rej_req.status_code == 200
    rej_id = rej_req.json()["grant"]["grant_id"]

    # Non-Admin cannot approve or reject
    assert client.post(f"/break-glass/{grant_id}/approve", headers={"Authorization": f"Bearer {support_tok}"}).status_code == 403
    assert client.post(f"/break-glass/{rej_id}/reject", headers={"Authorization": f"Bearer {analyst_tok}"}).status_code == 403

    # Admin rejects Analyst's request
    rej_r = client.post(
        f"/break-glass/{rej_id}/reject",
        json={"rejection_reason": "No incident ticket provided"},
        headers={"Authorization": f"Bearer {admin_tok}"},
    )
    assert rej_r.status_code == 200
    assert rej_r.json()["grant"]["status"] == "REJECTED"

    # Admin approves Support's request
    app_r = client.post(
        f"/break-glass/{grant_id}/approve",
        headers={"Authorization": f"Bearer {admin_tok}"},
    )
    assert app_r.status_code == 200
    assert app_r.json()["grant"]["status"] == "APPROVED"

    # During active Break-Glass:
    # 1. Support sees unmasked mob_no for cid_a, but emailid on cid_a remains masked, and cid_b remains masked!
    r_during = client.post(
        "/query",
        json={"sql": sql, "role": "Support", "db_target": SQLITE_DB, "policy_path": str(policy_path)},
        headers={"Authorization": f"Bearer {support_tok}"},
    )
    assert r_during.status_code == 200
    body_during = r_during.json()
    assert body_during["break_glass_active"] is True
    assert body_during["break_glass_columns"] == ["mob_no"]
    row_a = body_during["rows"][0]
    row_b = body_during["rows"][1]
    assert "*" not in row_a["mob_no"] and "X" not in row_a["mob_no"]
    assert "***" in row_a["emailid"]
    assert "*" in row_b["mob_no"] or "X" in row_b["mob_no"]

    # 2. Analyst (not the requester) still sees hashed data
    r_analyst = client.post(
        "/query",
        json={"sql": sql, "role": "Analyst", "db_target": SQLITE_DB, "policy_path": str(policy_path)},
        headers={"Authorization": f"Bearer {analyst_tok}"},
    )
    assert str(r_analyst.json()["rows"][0]["mob_no"]).startswith("HASH_")

    # 3. Verify PostgreSQL also honors the scoped Break-Glass grant
    pg_dsn = "postgresql://postgres:Vanassai%40125@127.0.0.1:5432/saffron_bank"
    pg_policy = tmp_path / "pg_bg_policy.json"
    if client.post("/scan", json={"db_target": pg_dsn, "output_path": str(pg_policy), "sample_size": 20}, headers={"Authorization": f"Bearer {admin_tok}"}).status_code == 200:
        r_pg = client.post(
            "/query",
            json={"sql": f"SELECT customer_id, mob_no, emailid FROM customers WHERE customer_id = '{cid_a}'", "role": "Support", "db_target": pg_dsn, "policy_path": str(pg_policy)},
            headers={"Authorization": f"Bearer {support_tok}"},
        )
        assert r_pg.status_code == 200
        assert r_pg.json()["break_glass_active"] is True
        assert "*" not in r_pg.json()["rows"][0]["mob_no"]
        assert "***" in r_pg.json()["rows"][0]["emailid"]

    # Revoke and verify masking resumes immediately
    rev_r = client.post(
        f"/break-glass/{grant_id}/revoke",
        headers={"Authorization": f"Bearer {admin_tok}"},
    )
    assert rev_r.status_code == 200
    assert rev_r.json()["grant"]["status"] == "REVOKED"
    r_after = client.post(
        "/query",
        json={"sql": sql, "role": "Support", "db_target": SQLITE_DB, "policy_path": str(policy_path)},
        headers={"Authorization": f"Bearer {support_tok}"},
    )
    assert r_after.status_code == 200
    assert r_after.json()["break_glass_active"] is False
    assert "*" in r_after.json()["rows"][0]["mob_no"] or "X" in r_after.json()["rows"][0]["mob_no"]

    # Test automatic expiration restores normal masking and logs BREAK_GLASS_EXPIRED
    exp_req = client.post(
        "/break-glass/request",
        json={"customer_id": cid_a, "table_name": "customers", "columns": ["mob_no"], "reason": "Expiry test INC-403", "duration_minutes": 15},
        headers={"Authorization": f"Bearer {support_tok}"},
    )
    exp_id = exp_req.json()["grant"]["grant_id"]
    client.post(f"/break-glass/{exp_id}/approve", headers={"Authorization": f"Bearer {admin_tok}"})
    # Force expires_at into the past in saffron_governance.db
    gov_db = tmp_path / "saffron_governance.db"
    with sqlite3.connect(gov_db) as gconn:
        gconn.execute("UPDATE break_glass_requests SET expires_at = '2020-01-01T00:00:00+00:00' WHERE grant_id = ?", (exp_id,))
        gconn.commit()
    r_exp = client.post(
        "/query",
        json={"sql": sql, "role": "Support", "db_target": SQLITE_DB, "policy_path": str(policy_path)},
        headers={"Authorization": f"Bearer {support_tok}"},
    )
    assert r_exp.json()["break_glass_active"] is False

    audit = client.get("/audit?limit=40").json()
    actions = {e["action"] for e in audit["entries"]}
    assert {
        "BREAK_GLASS_REQUEST",
        "BREAK_GLASS_APPROVE",
        "BREAK_GLASS_REJECT",
        "BREAK_GLASS_QUERY",
        "BREAK_GLASS_REVOKE",
        "BREAK_GLASS_EXPIRED",
    }.issubset(actions)


def test_schema_drift_and_policy_simulator(tmp_path: Path) -> None:
    """Features 5 & 6: Schema Drift Detection on newly added sensitive column + Masking Policy Simulator."""
    db_copy = tmp_path / "drift_test.db"
    shutil.copyfile(SQLITE_DB, db_copy)

    client, policy_path, _ = _make_client(tmp_path)
    admin_tok = _login(client, "admin_anita")

    # Initial baseline scan
    scan1 = client.post(
        "/scan",
        json={"db_target": str(db_copy), "output_path": str(policy_path), "sample_size": 20},
        headers={"Authorization": f"Bearer {admin_tok}"},
    )
    assert scan1.status_code == 200
    assert scan1.json()["schema_drift"]["baseline"] is True

    # Simulate policy change before applying (must NOT modify policy.json)
    before_policy_text = policy_path.read_text(encoding="utf-8")
    sim_r = client.post(
        "/policy/simulate",
        json={
            "table": "customers",
            "column": "mob_no",
            "role": "Support",
            "strategy": "redact",
            "db_target": str(db_copy),
            "policy_path": str(policy_path),
            "limit": 3,
        },
        headers={"Authorization": f"Bearer {admin_tok}"},
    )
    assert sim_r.status_code == 200
    sim_body = sim_r.json()
    assert sim_body["current_strategy"] == "partial"
    assert sim_body["simulated_strategy"] == "redact"
    assert len(sim_body["samples"]) == 3
    assert sim_body["samples"][0]["simulated_masked"] == "[REDACTED]"
    assert policy_path.read_text(encoding="utf-8") == before_policy_text

    # Introduce a new sensitive column into the DB copy and rescan
    conn = sqlite3.connect(db_copy)
    conn.execute("ALTER TABLE branches ADD COLUMN emergency_email TEXT DEFAULT 'ops@saffronbank.example'")
    conn.commit()
    conn.close()

    scan2 = client.post(
        "/scan",
        json={"db_target": str(db_copy), "output_path": str(policy_path), "sample_size": 20},
        headers={"Authorization": f"Bearer {admin_tok}"},
    )
    assert scan2.status_code == 200
    drift = scan2.json()["schema_drift"]
    assert drift["has_drift"] is True
    assert drift["new_sensitive_columns_count"] >= 1
    assert any(c["column"] == "emergency_email" and c["is_sensitive"] for c in drift["added_columns"])
