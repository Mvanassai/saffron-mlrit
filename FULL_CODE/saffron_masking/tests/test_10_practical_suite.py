"""Comprehensive 10-case practical verification suite for Saffron Bank Smart Data Masking."""

from __future__ import annotations

import hashlib
import json
import sqlite3
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from saffron_masking.api.server import create_app
from saffron_masking.engine.adapters import PostgresAdapter, SQLiteAdapter, create_adapter

SQLITE_DB = "sql/sqlite/saffron_bank.db"
PG_DSN = "postgresql://postgres:Vanassai%40125@127.0.0.1:5432/saffron_bank"


def _make_client(tmp_path: Path) -> tuple[TestClient, Path, Path]:
    policy_path = tmp_path / "policy.json"
    audit_path = tmp_path / "audit.jsonl"
    app = create_app(
        default_policy_path=str(policy_path),
        default_audit_path=str(audit_path),
        users_csv_path="data/users.csv",
    )
    return TestClient(app), policy_path, audit_path


def _login(client: TestClient, username: str, password: str = "saffron123") -> str:
    resp = client.post("/auth/login", json={"username": username, "password": password})
    assert resp.status_code == 200, resp.text
    token = resp.json().get("token")
    assert token
    return token


def test_01_automatic_pii_detection(tmp_path: Path) -> None:
    """Test 1: Scanner automatically detects names, phones, emails, Aadhaar, PAN, accounts, cards, and financial fields."""
    client, policy_path, _ = _make_client(tmp_path)
    token = _login(client, "admin_anita")
    scan = client.post(
        "/scan",
        json={"db_target": SQLITE_DB, "output_path": str(policy_path)},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert scan.status_code == 200
    policy = json.loads(policy_path.read_text(encoding="utf-8"))
    tables = policy["tables"]

    assert tables["customers"]["columns"]["cust_nm"]["pii_type"] == "FULL_NAME"
    assert tables["customers"]["columns"]["mob_no"]["pii_type"] in ("PHONE_IN", "PHONE")
    assert tables["customers"]["columns"]["emailid"]["pii_type"] == "EMAIL"
    assert tables["kyc_records"]["columns"]["aadhaar_no"]["pii_type"] == "AADHAAR"
    assert tables["kyc_records"]["columns"]["pan_no"]["pii_type"] == "PAN"
    assert tables["accounts"]["columns"]["account_no"]["pii_type"] == "ACCOUNT_NUMBER"
    assert tables["cards"]["columns"]["CARD_NO"]["pii_type"] == "CARD_NUMBER"
    assert tables["accounts"]["columns"]["curr_bal"]["pii_type"] == "BALANCE"


def test_02_pii_classification(tmp_path: Path) -> None:
    """Test 2: Classification engine assigns meaningful sensitivity tags and confidence levels."""
    client, policy_path, _ = _make_client(tmp_path)
    token = _login(client, "admin_anita")
    client.post(
        "/scan",
        json={"db_target": SQLITE_DB, "output_path": str(policy_path)},
        headers={"Authorization": f"Bearer {token}"},
    )
    policy = json.loads(policy_path.read_text(encoding="utf-8"))
    t = policy["tables"]

    assert t["kyc_records"]["columns"]["aadhaar_no"]["sensitivity_tag"] == "PII_HIGH"
    assert t["kyc_records"]["columns"]["pan_no"]["sensitivity_tag"] == "PII_HIGH"
    assert t["customers"]["columns"]["mob_no"]["sensitivity_tag"] in ("PII_MEDIUM", "PII_HIGH")
    assert t["customers"]["columns"]["emailid"]["sensitivity_tag"] in ("PII_MEDIUM", "PII_HIGH")
    assert t["accounts"]["columns"]["account_no"]["sensitivity_tag"] == "PII_HIGH"
    assert t["transactions"]["columns"]["amount_inr"]["sensitivity_tag"] == "FINANCIAL_CONFIDENTIAL"

    for col_meta in (
        t["kyc_records"]["columns"]["aadhaar_no"],
        t["kyc_records"]["columns"]["pan_no"],
        t["customers"]["columns"]["mob_no"],
        t["accounts"]["columns"]["account_no"],
    ):
        assert 0.5 <= col_meta["confidence"] <= 1.0


def test_03_free_text_and_json_pii_detection(tmp_path: Path) -> None:
    """Test 3: Scanner detects embedded PII inside support tickets, narrations, remarks, and KYC JSON."""
    client, policy_path, _ = _make_client(tmp_path)
    token = _login(client, "admin_anita")
    client.post(
        "/scan",
        json={"db_target": SQLITE_DB, "output_path": str(policy_path)},
        headers={"Authorization": f"Bearer {token}"},
    )
    policy = json.loads(policy_path.read_text(encoding="utf-8"))
    t = policy["tables"]

    assert t["support_tickets"]["columns"]["ticket_text"]["sensitivity_tag"] == "FREE_TEXT_PII"
    assert t["transactions"]["columns"]["narration"]["sensitivity_tag"] == "FREE_TEXT_PII"
    assert t["loan_applications"]["columns"]["remarks"]["sensitivity_tag"] == "FREE_TEXT_PII"
    assert t["kyc_records"]["columns"]["kyc_meta"]["sensitivity_tag"] == "JSON_PII"


def test_04_dynamic_masking_across_roles(tmp_path: Path) -> None:
    """Test 4: Same query produces Admin (full), Support (partial), and Analyst (hashed/redacted) outputs."""
    client, policy_path, _ = _make_client(tmp_path)
    admin_tok = _login(client, "admin_anita")
    support_tok = _login(client, "support_ravi")
    analyst_tok = _login(client, "analyst_kavya")

    client.post(
        "/scan",
        json={"db_target": SQLITE_DB, "output_path": str(policy_path)},
        headers={"Authorization": f"Bearer {admin_tok}"},
    )

    sql = "SELECT cust_nm, mob_no, emailid FROM customers ORDER BY customer_id LIMIT 3"
    r_admin = client.post("/query", json={"sql": sql, "role": "Admin", "db_target": SQLITE_DB, "policy_path": str(policy_path)}, headers={"Authorization": f"Bearer {admin_tok}"})
    r_sup = client.post("/query", json={"sql": sql, "role": "Support", "db_target": SQLITE_DB, "policy_path": str(policy_path)}, headers={"Authorization": f"Bearer {support_tok}"})
    r_ana = client.post("/query", json={"sql": sql, "role": "Analyst", "db_target": SQLITE_DB, "policy_path": str(policy_path)}, headers={"Authorization": f"Bearer {analyst_tok}"})

    assert r_admin.status_code == 200 and r_sup.status_code == 200 and r_ana.status_code == 200
    row_a = r_admin.json()["rows"][0]
    row_s = r_sup.json()["rows"][0]
    row_n = r_ana.json()["rows"][0]

    # Admin gets raw values
    assert row_a["mob_no"] != row_s["mob_no"]
    assert "@" in row_a["emailid"]
    # Support gets partial masking
    assert "*" in row_s["mob_no"] or "X" in row_s["mob_no"]
    assert "***" in row_s["emailid"]
    # Analyst gets pseudonymized/hashed values
    assert str(row_n["cust_nm"]).startswith("HASH_")
    assert str(row_n["mob_no"]).startswith("HASH_")
    assert str(row_n["emailid"]).startswith("HASH_")


def test_05_original_database_integrity(tmp_path: Path) -> None:
    """Test 5: Original database file hash and raw rows remain completely unchanged after masking."""
    before_sha = hashlib.sha256(Path(SQLITE_DB).read_bytes()).hexdigest()
    conn = sqlite3.connect(SQLITE_DB)
    before_row = conn.execute("SELECT cust_nm, mob_no, emailid FROM customers ORDER BY customer_id LIMIT 1").fetchone()
    conn.close()

    client, policy_path, _ = _make_client(tmp_path)
    admin_tok = _login(client, "admin_anita")
    support_tok = _login(client, "support_ravi")
    analyst_tok = _login(client, "analyst_kavya")
    client.post("/scan", json={"db_target": SQLITE_DB, "output_path": str(policy_path)}, headers={"Authorization": f"Bearer {admin_tok}"})

    for tok, role in ((admin_tok, "Admin"), (support_tok, "Support"), (analyst_tok, "Analyst")):
        resp = client.post(
            "/query",
            json={"sql": "SELECT cust_nm, mob_no, emailid FROM customers ORDER BY customer_id LIMIT 5", "role": role, "db_target": SQLITE_DB, "policy_path": str(policy_path)},
            headers={"Authorization": f"Bearer {tok}"},
        )
        assert resp.status_code == 200

    after_sha = hashlib.sha256(Path(SQLITE_DB).read_bytes()).hexdigest()
    conn = sqlite3.connect(SQLITE_DB)
    after_row = conn.execute("SELECT cust_nm, mob_no, emailid FROM customers ORDER BY customer_id LIMIT 1").fetchone()
    conn.close()

    assert before_sha == after_sha
    assert before_row == after_row


def test_06_role_based_authentication_and_no_escalation(tmp_path: Path) -> None:
    """Test 6: Users cannot escalate to Admin by tampering role in request body or forging tokens."""
    client, policy_path, _ = _make_client(tmp_path)
    admin_tok = _login(client, "admin_anita")
    support_tok = _login(client, "support_ravi")
    analyst_tok = _login(client, "analyst_kavya")

    client.post("/scan", json={"db_target": SQLITE_DB, "output_path": str(policy_path)}, headers={"Authorization": f"Bearer {admin_tok}"})

    # Support user tries to pass role="Admin" in JSON body with their Support token
    esc_sup = client.post(
        "/query",
        json={"sql": "SELECT mob_no FROM customers LIMIT 1", "role": "Admin", "username": "admin_anita", "db_target": SQLITE_DB, "policy_path": str(policy_path)},
        headers={"Authorization": f"Bearer {support_tok}"},
    )
    assert esc_sup.status_code == 200
    assert esc_sup.json()["role"] == "Support"
    assert "*" in esc_sup.json()["rows"][0]["mob_no"] or "X" in esc_sup.json()["rows"][0]["mob_no"]

    # Analyst tries to scan or override policy -> 403 Forbidden
    bad_scan = client.post("/scan", json={"db_target": SQLITE_DB, "output_path": str(policy_path)}, headers={"Authorization": f"Bearer {analyst_tok}"})
    assert bad_scan.status_code == 403

    bad_override = client.post(
        "/policy/override?policy_path=" + str(policy_path),
        json={"table": "customers", "column": "mob_no", "strategies": {"Analyst": "raw"}},
        headers={"Authorization": f"Bearer {analyst_tok}"},
    )
    assert bad_override.status_code == 403

    # Forged token -> 401 Unauthorized
    forged = client.post(
        "/query",
        json={"sql": "SELECT mob_no FROM customers LIMIT 1", "role": "Admin", "db_target": SQLITE_DB, "policy_path": str(policy_path)},
        headers={"Authorization": "Bearer forged.invalid.sig"},
    )
    assert forged.status_code == 401

    # Tokenless requests to /query, /scan, /policy/override -> 401 Unauthorized
    anon_esc = client.post(
        "/query",
        json={"sql": "SELECT mob_no FROM customers LIMIT 1", "role": "Admin", "username": "attacker_x", "db_target": SQLITE_DB, "policy_path": str(policy_path)},
    )
    assert anon_esc.status_code == 401
    assert client.post("/scan", json={"db_target": SQLITE_DB, "output_path": str(policy_path)}).status_code == 401
    assert client.post(
        "/policy/override?policy_path=" + str(policy_path),
        json={"table": "customers", "column": "mob_no", "strategies": {"Analyst": "raw"}},
    ).status_code == 401


def test_07_multiple_database_support_sqlite_and_postgres(tmp_path: Path) -> None:
    """Test 7: Both SQLite and PostgreSQL work through the common DatabaseAdapter abstraction."""
    with create_adapter(SQLITE_DB, read_only=True) as sq_ad:
        assert isinstance(sq_ad, SQLiteAdapter)
        sq_tables = sq_ad.list_tables()
        assert "customers" in sq_tables

    try:
        with create_adapter(PG_DSN, read_only=True) as pg_ad:
            assert isinstance(pg_ad, PostgresAdapter)
            pg_tables = pg_ad.list_tables()
            assert "customers" in pg_tables
    except Exception as exc:
        pytest.skip(f"PostgreSQL server not reachable on {PG_DSN}: {exc}")

    client, _, _ = _make_client(tmp_path)
    analyst_tok = _login(client, "analyst_kavya")
    admin_tok = _login(client, "admin_anita")

    pg_policy = tmp_path / "pg_policy.json"
    scan_pg = client.post(
        "/scan",
        json={"db_target": PG_DSN, "output_path": str(pg_policy), "sample_size": 30},
        headers={"Authorization": f"Bearer {admin_tok}"},
    )
    assert scan_pg.status_code == 200
    assert scan_pg.json()["dialect"] == "postgres"

    q_pg = client.post(
        "/query",
        json={"sql": "SELECT cust_nm, mob_no FROM customers LIMIT 2", "role": "Analyst", "db_target": PG_DSN, "policy_path": str(pg_policy)},
        headers={"Authorization": f"Bearer {analyst_tok}"},
    )
    assert q_pg.status_code == 200
    assert str(q_pg.json()["rows"][0]["mob_no"]).startswith("HASH_")


def test_08_query_security_and_bypass_prevention(tmp_path: Path) -> None:
    """Test 8: Reject SQL injection, DDL/DML, system tables, and prevent alias/expression bypasses."""
    client, policy_path, _ = _make_client(tmp_path)
    admin_tok = _login(client, "admin_anita")
    analyst_tok = _login(client, "analyst_kavya")
    client.post("/scan", json={"db_target": SQLITE_DB, "output_path": str(policy_path)}, headers={"Authorization": f"Bearer {admin_tok}"})

    for malicious_sql in (
        "SELECT * FROM customers; DROP TABLE customers;",
        "UPDATE customers SET mob_no = '9999999999'",
        "DELETE FROM accounts",
        "PRAGMA table_info(customers)",
        "SELECT sql FROM sqlite_master",
    ):
        resp = client.post(
            "/query",
            json={"sql": malicious_sql, "role": "Analyst", "db_target": SQLITE_DB, "policy_path": str(policy_path)},
            headers={"Authorization": f"Bearer {analyst_tok}"},
        )
        assert resp.status_code == 403, f"Expected 403 for {malicious_sql}, got {resp.status_code}"

    # Alias bypass attempt: SELECT mob_no AS m FROM customers
    alias_resp = client.post(
        "/query",
        json={"sql": "SELECT mob_no AS m FROM customers LIMIT 1", "role": "Analyst", "db_target": SQLITE_DB, "policy_path": str(policy_path)},
        headers={"Authorization": f"Bearer {analyst_tok}"},
    )
    assert alias_resp.status_code == 200
    assert str(alias_resp.json()["rows"][0]["m"]).startswith("HASH_")


def test_09_audit_logging(tmp_path: Path) -> None:
    """Test 9: Log logins, scans, masked queries, and unauthorized attempts without storing raw PII."""
    client, policy_path, audit_path = _make_client(tmp_path)
    admin_tok = _login(client, "admin_anita")
    _login(client, "support_ravi")
    analyst_tok = _login(client, "analyst_kavya")

    client.post("/scan", json={"db_target": SQLITE_DB, "output_path": str(policy_path)}, headers={"Authorization": f"Bearer {admin_tok}"})
    client.post(
        "/query",
        json={"sql": "SELECT cust_nm, mob_no FROM customers LIMIT 2", "role": "Analyst", "db_target": SQLITE_DB, "policy_path": str(policy_path)},
        headers={"Authorization": f"Bearer {analyst_tok}"},
    )
    client.post(
        "/query",
        json={"sql": "DROP TABLE customers", "role": "Analyst", "db_target": SQLITE_DB, "policy_path": str(policy_path)},
        headers={"Authorization": f"Bearer {analyst_tok}"},
    )

    audit = client.get("/audit?limit=20").json()
    actions = {e["action"] for e in audit["entries"]}
    statuses = {e["status"] for e in audit["entries"]}
    assert {"LOGIN", "SCAN", "QUERY"}.issubset(actions)
    assert {"SUCCESS", "ALLOWED", "BLOCKED"}.issubset(statuses)
    raw_log = audit_path.read_text(encoding="utf-8")
    assert "90000" not in raw_log


def test_10_end_to_end_workflow(tmp_path: Path) -> None:
    """Test 10: Complete workflow from Login -> Scan -> Classify -> Override -> Query -> Audit."""
    client, policy_path, _ = _make_client(tmp_path)
    admin_tok = _login(client, "admin_anita")
    support_tok = _login(client, "support_ravi")

    # Scan & classify
    scan_r = client.post("/scan", json={"db_target": SQLITE_DB, "output_path": str(policy_path)}, headers={"Authorization": f"Bearer {admin_tok}"})
    assert scan_r.status_code == 200
    assert scan_r.json()["summary"]["table_count"] == 9

    # Configure masking policy override
    ov_r = client.post(
        f"/policy/override?policy_path={policy_path}",
        json={"table": "customers", "column": "city", "strategies": {"Support": "redact"}},
        headers={"Authorization": f"Bearer {admin_tok}"},
    )
    assert ov_r.status_code == 200

    # Execute query as Support
    q_r = client.post(
        "/query",
        json={"sql": "SELECT cust_nm, city FROM customers LIMIT 2", "role": "Support", "db_target": SQLITE_DB, "policy_path": str(policy_path)},
        headers={"Authorization": f"Bearer {support_tok}"},
    )
    assert q_r.status_code == 200
    assert q_r.json()["rows"][0]["city"] == "[REDACTED]"

    # Audit trail recorded all steps
    audit_r = client.get("/audit?limit=10").json()
    assert audit_r["count"] >= 4
