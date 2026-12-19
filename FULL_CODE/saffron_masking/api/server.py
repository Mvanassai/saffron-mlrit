"""FastAPI REST API for Saffron Bank Smart Data Masking System."""

from __future__ import annotations

import csv
import re
import sys
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

_PROJECT_ROOT = str(Path(__file__).resolve().parents[2])
if _PROJECT_ROOT not in sys.path:
    sys.path.insert(0, _PROJECT_ROOT)

from saffron_masking.config.default_rules import ROLES
from saffron_masking.engine.adapters import create_adapter, default_db_target
from saffron_masking.engine.audit import AuditLogger
from saffron_masking.engine.auth import AuthStore, issue_session_token, verify_session_token
from saffron_masking.engine.break_glass import BreakGlassManager
from saffron_masking.engine.masker import mask_rows, normalize_role, partial_mask_value
from saffron_masking.engine.onboarding import (
    AccountCreationInput,
    create_customer_account,
    get_customer_portfolio,
    list_branches,
    lookup_customer_for_support,
    update_customer_contact_details,
)
from saffron_masking.engine.sql_guard import SQLGuardError, validate_and_rewrite_sql
from saffron_masking.scanner.detector import load_policy, scan_and_build_policy


class ScanRequest(BaseModel):
    db_target: Optional[str] = Field(
        default=None,
        description="SQLite path or postgresql:///mysql:// DSN. Defaults to SAFFRON_DB_URL or sql/sqlite/saffron_bank.db.",
    )
    sample_size: int = Field(default=120, ge=10, le=2000)
    output_path: str = Field(default="policy.json")


class QueryRequest(BaseModel):
    sql: str = Field(..., description="Read-only SELECT query to execute.")
    role: str = Field(default="Analyst", description="User role: Admin, Support, or Analyst.")
    username: Optional[str] = Field(
        default=None,
        description="Optional username from data/users.csv; if provided, role can be resolved or validated.",
    )
    db_target: Optional[str] = Field(default=None)
    policy_path: str = Field(default="policy.json")
    limit: Optional[int] = Field(default=100, ge=1, le=5000)


class PolicyOverrideRequest(BaseModel):
    table: str
    column: str
    strategies: Dict[str, str]


class PolicySimulateRequest(BaseModel):
    table: str
    column: str
    role: str
    strategy: str
    db_target: Optional[str] = None
    policy_path: Optional[str] = None
    limit: int = Field(default=5, ge=1, le=20)


class BreakGlassRequestBody(BaseModel):
    customer_id: str = Field(..., min_length=1)
    table_name: str = Field(..., min_length=1)
    columns: List[str] = Field(..., min_length=1)
    reason: str = Field(..., min_length=5)
    duration_minutes: int = Field(default=15)


class BreakGlassRejectBody(BaseModel):
    rejection_reason: Optional[str] = None


class RegisterRequest(BaseModel):
    username: str
    display_name: str
    role: str = Field(default="Customer", description="Customer, Support, Admin, or Analyst")
    email: str
    password: str
    customer_id: str = ""


class LoginRequest(BaseModel):
    username: str
    password: str


class SupportCustomerUpdateRequest(BaseModel):
    customer_id: str
    identifier_used: str = ""
    verified_by: str = "support"
    verification_confirmed: bool = False
    mob_no: Optional[str] = None
    alt_mob: Optional[str] = None
    emailid: Optional[str] = None
    addr_line1: Optional[str] = None
    addr_line2: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    pincode: Optional[str] = None
    db_target: Optional[str] = None


class AccountCreateRequest(BaseModel):
    username: Optional[str] = None
    cust_nm: str
    dob_dt: str
    mob_no: str
    addr_line1: str
    city: str
    state: str
    pincode: str
    home_branch: str
    segment: str = "Retail"
    risk_cat: str = "LOW"
    gender: str = ""
    emailid: str = ""
    addr_line2: str = ""
    pita_nm: str = ""
    alt_mob: str = ""
    occupation: str = ""
    preferred_lang: str = "English"
    existing_customer_id: str = ""
    pan_no: str = ""
    aadhaar_no: str = ""
    ovd_type: str = "Aadhaar"
    kyc_mode: str = "In-Person"
    is_nri: bool = False
    ssn: str = ""
    us_addr: str = ""
    us_city: str = ""
    us_state: str = ""
    us_zip: str = ""
    us_phone: str = ""
    residency_status: str = "H-1B"
    fatca_flag: str = "Y"
    tax_form: str = "W-9"
    tin_country: str = "US"
    acct_type: str = "SAVINGS"
    curr_bal: float = 0.0
    nominee_nm: str = ""
    nominee_rel: str = ""
    od_limit_inr: Optional[float] = None
    extra_info: str = ""
    issue_debit_card: bool = True
    card_network: str = "VISA"
    db_target: Optional[str] = None


def load_demo_users(users_csv: str | Path = "data/users.csv") -> List[Dict[str, str]]:
    path = Path(users_csv)
    if not path.exists():
        return []
    with path.open("r", encoding="utf-8", newline="") as fh:
        return list(csv.DictReader(fh))


def create_app(
    default_policy_path: str = "policy.json",
    default_audit_path: str = "audit_log.jsonl",
    users_csv_path: str = "data/users.csv",
    auth_csv_path: str = "data/auth_users.csv",
    csv_dir: str = "data/csv",
) -> FastAPI:
    app = FastAPI(
        title="Saffron Bank — Smart Data Masking API",
        description="Automated PII scanner, AST SQL guard, role-based dynamic data masking engine, and customer onboarding.",
        version="1.0.0",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://localhost:4200",
            "http://127.0.0.1:4200",
        ],
        allow_origin_regex=r"https://.*\.vercel\.app",
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    audit_logger = AuditLogger(default_audit_path)
    auth_store = AuthStore(auth_csv_path=auth_csv_path, staff_csv_path=users_csv_path)
    break_glass_mgr = BreakGlassManager(
        str(Path(default_audit_path).with_name("saffron_governance.db"))
    )

    def _log_expired_grants(expired: List[Dict[str, Any]]) -> None:
        for g in expired:
            audit_logger.log_event(
                username=g["username"],
                role=g["role"],
                dialect="governance",
                raw_sql=f"BREAK_GLASS_EXPIRED {g['grant_id']} ({g['customer_id']})",
                rewritten_sql=None,
                tables_accessed=[g["table_name"]],
                masked_columns=g.get("columns", []),
                row_count=0,
                status="EXPIRED",
                action="BREAK_GLASS_EXPIRED",
                reason=f"Approved duration ({g['duration_minutes']}m) ended.",
            )

    def _get_or_build_policy(db_target: str, policy_path: str) -> Dict[str, Any]:
        p = Path(policy_path)
        if p.exists():
            return load_policy(p)
        with create_adapter(db_target, read_only=True) as adapter:
            return scan_and_build_policy(adapter, output_path=p)

    def _resolve_caller(
        authorization: Optional[str],
        req_username: Optional[str],
        req_role: str,
    ) -> tuple[str, str]:
        if not authorization or not authorization.strip():
            audit_logger.log_event(
                username=req_username or "anonymous",
                role=req_role or "Unknown",
                dialect="auth",
                raw_sql="",
                rewritten_sql=None,
                tables_accessed=[],
                masked_columns=[],
                row_count=0,
                status="UNAUTHORIZED",
                action="AUTH_TOKEN",
                reason="Missing Authorization Bearer token.",
            )
            raise HTTPException(
                status_code=401,
                detail="Authentication required. Provide Authorization: Bearer <token>.",
            )

        token = authorization.replace("Bearer ", "").strip()
        claims = verify_session_token(token)
        if not claims:
            audit_logger.log_event(
                username=req_username or "unknown",
                role=req_role or "Unknown",
                dialect="auth",
                raw_sql="",
                rewritten_sql=None,
                tables_accessed=[],
                masked_columns=[],
                row_count=0,
                status="UNAUTHORIZED",
                action="AUTH_TOKEN",
                reason="Invalid or tampered session token.",
            )
            raise HTTPException(status_code=401, detail="Invalid or expired session token.")
        return claims["username"], claims["role"]

    @app.get("/")
    def root() -> Dict[str, str]:
        return {"status": "ok", "service": "saffron-masking", "docs": "/docs", "health": "/health"}

    @app.get("/health")
    def health() -> Dict[str, str]:
        return {"status": "ok", "service": "saffron-masking"}

    @app.get("/users")
    def get_users() -> Dict[str, Any]:
        users = load_demo_users(users_csv_path)
        return {"roles": list(ROLES), "users": users}

    @app.post("/scan")
    def run_scan(
        req: ScanRequest,
        authorization: Optional[str] = Header(default=None),
    ) -> Dict[str, Any]:
        caller_user, caller_role = _resolve_caller(authorization, None, "Admin")
        if caller_role != "Admin":
            audit_logger.log_event(
                username=caller_user,
                role=caller_role,
                dialect="scanner",
                raw_sql="",
                rewritten_sql=None,
                tables_accessed=[],
                masked_columns=[],
                row_count=0,
                status="UNAUTHORIZED",
                action="SCAN",
                reason="Only Admin role can trigger PII database scans.",
            )
            raise HTTPException(
                status_code=403,
                detail="Admin role required to run PII database scans.",
            )

        target = req.db_target or default_db_target()
        started = time.perf_counter()
        try:
            with create_adapter(target, read_only=True) as adapter:
                policy = scan_and_build_policy(
                    adapter,
                    output_path=req.output_path,
                    sample_size=req.sample_size,
                )
            elapsed = (time.perf_counter() - started) * 1000
            audit_logger.log_event(
                username=caller_user,
                role=caller_role,
                dialect=policy.get("dialect", "sqlite"),
                raw_sql="SCAN DATABASE",
                rewritten_sql=None,
                tables_accessed=list(policy.get("tables", {}).keys()),
                masked_columns=[],
                row_count=policy.get("summary", {}).get("column_count", 0),
                status="SUCCESS",
                action="SCAN",
                execution_ms=elapsed,
            )
            return {
                "status": "scanned",
                "policy_path": req.output_path,
                "summary": policy["summary"],
                "dialect": policy["dialect"],
                "schema_drift": policy.get("schema_drift"),
            }
        except FileNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except Exception as exc:
            raise HTTPException(status_code=500, detail=str(exc)) from exc

    @app.get("/policy")
    def get_policy(
        policy_path: str = Query(default=default_policy_path),
        db_target: Optional[str] = Query(default=None),
    ) -> Dict[str, Any]:
        target = db_target or default_db_target()
        return _get_or_build_policy(target, policy_path)

    @app.post("/policy/override")
    def override_policy(
        req: PolicyOverrideRequest,
        policy_path: str = Query(default=default_policy_path),
        authorization: Optional[str] = Header(default=None),
    ) -> Dict[str, Any]:
        caller_user, caller_role = _resolve_caller(authorization, None, "Admin")
        if caller_role != "Admin":
            audit_logger.log_event(
                username=caller_user,
                role=caller_role,
                dialect="policy",
                raw_sql="",
                rewritten_sql=None,
                tables_accessed=[req.table],
                masked_columns=[req.column],
                row_count=0,
                status="UNAUTHORIZED",
                action="POLICY_OVERRIDE",
                reason="Only Admin role can modify masking policies.",
            )
            raise HTTPException(
                status_code=403,
                detail="Admin role required to modify masking policies.",
            )

        p = Path(policy_path)
        if not p.exists():
            raise HTTPException(status_code=404, detail="Policy not found. Run POST /scan first.")
        policy = load_policy(p)
        table_entry = policy.get("tables", {}).get(req.table)
        if not table_entry or req.column not in table_entry.get("columns", {}):
            raise HTTPException(
                status_code=404,
                detail=f"Column {req.table}.{req.column} not found in policy.",
            )
        col_entry = table_entry["columns"][req.column]
        col_entry["strategies"].update(req.strategies)
        import json

        p.write_text(json.dumps(policy, indent=2, ensure_ascii=False), encoding="utf-8")
        audit_logger.log_event(
            username=caller_user,
            role=caller_role,
            dialect=policy.get("dialect", "sqlite"),
            raw_sql=f"OVERRIDE {req.table}.{req.column}",
            rewritten_sql=None,
            tables_accessed=[req.table],
            masked_columns=[req.column],
            row_count=1,
            status="SUCCESS",
            action="POLICY_OVERRIDE",
        )
        return {"status": "updated", "column": col_entry}

    @app.post("/query")
    def execute_masked_query(
        req: QueryRequest,
        authorization: Optional[str] = Header(default=None),
    ) -> Dict[str, Any]:
        started = time.perf_counter()
        target = req.db_target or default_db_target()
        policy_file = req.policy_path or default_policy_path

        resolved_username, effective_role = _resolve_caller(
            authorization, req.username, req.role
        )

        try:
            norm_role = normalize_role(effective_role)
        except ValueError as exc:
            audit_logger.log_event(
                username=resolved_username,
                role=effective_role,
                dialect="auth",
                raw_sql="",
                rewritten_sql=None,
                tables_accessed=[],
                masked_columns=[],
                row_count=0,
                status="UNAUTHORIZED",
                action="QUERY",
                reason=str(exc),
            )
            raise HTTPException(status_code=403, detail=str(exc)) from exc

        policy = _get_or_build_policy(target, policy_file)
        dialect = policy.get("dialect", "sqlite")

        try:
            guarded = validate_and_rewrite_sql(req.sql, policy, dialect=dialect)
        except SQLGuardError as exc:
            elapsed = (time.perf_counter() - started) * 1000
            audit_logger.log_event(
                username=resolved_username,
                role=norm_role,
                dialect=dialect,
                raw_sql=req.sql,
                rewritten_sql=None,
                tables_accessed=[],
                masked_columns=[],
                row_count=0,
                status="BLOCKED",
                reason=str(exc),
                execution_ms=elapsed,
            )
            raise HTTPException(status_code=403, detail=str(exc)) from exc

        try:
            with create_adapter(target, read_only=True) as adapter:
                columns, raw_rows = adapter.execute_select(guarded.rewritten_sql)
        except Exception as exc:
            elapsed = (time.perf_counter() - started) * 1000
            audit_logger.log_event(
                username=resolved_username,
                role=norm_role,
                dialect=dialect,
                raw_sql=req.sql,
                rewritten_sql=guarded.rewritten_sql,
                tables_accessed=guarded.tables_accessed,
                masked_columns=[],
                row_count=0,
                status="ERROR",
                reason=str(exc),
                execution_ms=elapsed,
            )
            raise HTTPException(status_code=400, detail=f"Query execution error: {exc}") from exc

        if req.limit and len(raw_rows) > req.limit:
            raw_rows = raw_rows[: req.limit]

        # Always mask normally first according to the user's role policy
        masked = mask_rows(raw_rows, guarded.column_policies, role=norm_role)
        masked_cols = [
            col
            for col in columns
            if norm_role != "Admin"
            and guarded.column_policies.get(col, {}).get("strategies", {}).get(norm_role, "raw")
            != "raw"
        ]

        # Apply scoped Break-Glass unmasking ONLY for the requesting user, approved customer_id, and approved columns
        used_grants: List[Dict[str, Any]] = []
        unmasked_via_bg: set[str] = set()
        if norm_role != "Admin":
            active_grants, expired_grants = break_glass_mgr.get_active_grants(
                resolved_username, guarded.tables_accessed
            )
            _log_expired_grants(expired_grants)
            for grant in active_grants:
                target_cid = grant["customer_id"]
                allowed_cols_low = {c.lower() for c in grant.get("columns", [])}
                where_filtered_cid = bool(
                    re.search(
                        rf"\bcustomer_id\s*=\s*['\"]{re.escape(target_cid)}['\"]",
                        req.sql,
                        re.IGNORECASE,
                    )
                    and not re.search(r"\bOR\b", req.sql, re.IGNORECASE)
                )
                grant_used = False
                for idx, raw_r in enumerate(raw_rows):
                    row_cid = raw_r.get("customer_id") or raw_r.get("CUSTOMER_ID")
                    if (row_cid is not None and str(row_cid) == target_cid) or (
                        row_cid is None and where_filtered_cid
                    ):
                        for col in columns:
                            if col.lower() in allowed_cols_low:
                                masked[idx][col] = raw_r.get(col)
                                unmasked_via_bg.add(col)
                                grant_used = True
                if grant_used:
                    used_grants.append(grant)

        if unmasked_via_bg:
            masked_cols = [c for c in masked_cols if c not in unmasked_via_bg]

        elapsed = (time.perf_counter() - started) * 1000
        primary_grant = used_grants[0] if used_grants else None
        audit_logger.log_event(
            username=resolved_username,
            role=norm_role,
            dialect=dialect,
            raw_sql=req.sql,
            rewritten_sql=guarded.rewritten_sql,
            tables_accessed=guarded.tables_accessed,
            masked_columns=masked_cols,
            row_count=len(masked),
            status="ALLOWED",
            action="BREAK_GLASS_QUERY" if primary_grant else "QUERY",
            reason=(
                f"Break-Glass {primary_grant['grant_id']} ({primary_grant['customer_id']}, cols={sorted(unmasked_via_bg)}): {primary_grant['reason']}"
                if primary_grant
                else None
            ),
            execution_ms=elapsed,
        )

        return {
            "username": resolved_username,
            "role": norm_role,
            "dialect": dialect,
            "tables_accessed": guarded.tables_accessed,
            "rewritten_sql": guarded.rewritten_sql,
            "columns": columns,
            "masked_columns": masked_cols,
            "row_count": len(masked),
            "rows": masked,
            "break_glass_active": primary_grant is not None,
            "break_glass_grant_id": primary_grant["grant_id"] if primary_grant else None,
            "break_glass_columns": sorted(unmasked_via_bg),
        }

    @app.get("/schema-drift")
    def get_schema_drift(
        policy_path: str = Query(default=default_policy_path),
        db_target: Optional[str] = Query(default=None),
    ) -> Dict[str, Any]:
        target = db_target or default_db_target()
        policy = _get_or_build_policy(target, policy_path)
        return policy.get("schema_drift") or {
            "has_drift": False,
            "baseline": True,
            "added_tables": [],
            "removed_tables": [],
            "added_columns": [],
            "removed_columns": [],
            "classification_changes": [],
            "new_sensitive_columns_count": 0,
        }

    @app.post("/policy/simulate")
    def simulate_policy(
        req: PolicySimulateRequest,
        authorization: Optional[str] = Header(default=None),
    ) -> Dict[str, Any]:
        caller_user, caller_role = _resolve_caller(authorization, None, "Admin")
        if caller_role != "Admin":
            raise HTTPException(status_code=403, detail="Admin role required to simulate policies.")

        norm_target_role = normalize_role(req.role)
        target = req.db_target or default_db_target()
        policy_file = req.policy_path or default_policy_path
        policy = _get_or_build_policy(target, policy_file)
        table_entry = policy.get("tables", {}).get(req.table)
        if not table_entry or req.column not in table_entry.get("columns", {}):
            raise HTTPException(
                status_code=404,
                detail=f"Column {req.table}.{req.column} not found in policy.",
            )

        col_meta = dict(table_entry["columns"][req.column])
        current_strategy = col_meta.get("strategies", {}).get(norm_target_role, "raw")
        sim_strategies = dict(col_meta.get("strategies", {}))
        sim_strategies[norm_target_role] = req.strategy
        sim_col_meta = {**col_meta, "strategies": sim_strategies}

        with create_adapter(target, read_only=True) as adapter:
            q_tbl = adapter.quote_ident(req.table)
            q_col = adapter.quote_ident(req.column)
            _, rows = adapter.execute_select(
                f"SELECT {q_col} FROM {q_tbl} LIMIT {int(req.limit)}"
            )

        curr_masked_rows = mask_rows(rows, {req.column: col_meta}, role=norm_target_role)
        sim_masked_rows = mask_rows(rows, {req.column: sim_col_meta}, role=norm_target_role)
        samples = []
        for idx, row in enumerate(rows):
            samples.append({
                "raw": row.get(req.column),
                "current_masked": curr_masked_rows[idx].get(req.column),
                "simulated_masked": sim_masked_rows[idx].get(req.column),
            })

        return {
            "table": req.table,
            "column": req.column,
            "role": norm_target_role,
            "current_strategy": current_strategy,
            "simulated_strategy": req.strategy,
            "samples": samples,
        }

    @app.get("/break-glass")
    def list_break_glass(
        authorization: Optional[str] = Header(default=None),
    ) -> Dict[str, Any]:
        caller_user, caller_role = _resolve_caller(authorization, None, "Support")
        if caller_role == "Admin":
            grants, expired = break_glass_mgr.list_grants()
        else:
            grants, expired = break_glass_mgr.list_grants(username=caller_user)
        _log_expired_grants(expired)
        return {"count": len(grants), "grants": grants}

    @app.post("/break-glass/request")
    def request_break_glass(
        req: BreakGlassRequestBody,
        authorization: Optional[str] = Header(default=None),
    ) -> Dict[str, Any]:
        caller_user, caller_role = _resolve_caller(authorization, None, "Support")
        try:
            grant = break_glass_mgr.request_grant(
                username=caller_user,
                role=caller_role,
                customer_id=req.customer_id,
                table_name=req.table_name,
                columns=req.columns,
                reason=req.reason,
                duration_minutes=req.duration_minutes,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        audit_logger.log_event(
            username=caller_user,
            role=caller_role,
            dialect="governance",
            raw_sql=f"BREAK_GLASS_REQUEST {grant['grant_id']} ({grant['customer_id']} -> {grant['table_name']})",
            rewritten_sql=None,
            tables_accessed=[grant["table_name"]],
            masked_columns=grant["columns"],
            row_count=0,
            status="PENDING",
            action="BREAK_GLASS_REQUEST",
            reason=grant["reason"],
        )
        return {"status": "pending", "grant": grant}

    @app.post("/break-glass/{grant_id}/approve")
    def approve_break_glass(
        grant_id: str,
        authorization: Optional[str] = Header(default=None),
    ) -> Dict[str, Any]:
        caller_user, caller_role = _resolve_caller(authorization, None, "Admin")
        if caller_role != "Admin":
            audit_logger.log_event(
                username=caller_user,
                role=caller_role,
                dialect="governance",
                raw_sql=f"BREAK_GLASS_APPROVE {grant_id}",
                rewritten_sql=None,
                tables_accessed=[],
                masked_columns=[],
                row_count=0,
                status="UNAUTHORIZED",
                action="BREAK_GLASS_APPROVE",
                reason="Only Admin role can approve Break-Glass requests.",
            )
            raise HTTPException(status_code=403, detail="Admin role required to approve Break-Glass.")
        try:
            grant = break_glass_mgr.approve_grant(grant_id, caller_user)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        audit_logger.log_event(
            username=caller_user,
            role=caller_role,
            dialect="governance",
            raw_sql=f"BREAK_GLASS_APPROVE {grant_id} FOR {grant['username']} ({grant['customer_id']})",
            rewritten_sql=None,
            tables_accessed=[grant["table_name"]],
            masked_columns=grant["columns"],
            row_count=0,
            status="APPROVED",
            action="BREAK_GLASS_APPROVE",
            reason=grant["reason"],
        )
        return {"status": "approved", "grant": grant}

    @app.post("/break-glass/{grant_id}/reject")
    def reject_break_glass(
        grant_id: str,
        req: Optional[BreakGlassRejectBody] = None,
        authorization: Optional[str] = Header(default=None),
    ) -> Dict[str, Any]:
        caller_user, caller_role = _resolve_caller(authorization, None, "Admin")
        if caller_role != "Admin":
            audit_logger.log_event(
                username=caller_user,
                role=caller_role,
                dialect="governance",
                raw_sql=f"BREAK_GLASS_REJECT {grant_id}",
                rewritten_sql=None,
                tables_accessed=[],
                masked_columns=[],
                row_count=0,
                status="UNAUTHORIZED",
                action="BREAK_GLASS_REJECT",
                reason="Only Admin role can reject Break-Glass requests.",
            )
            raise HTTPException(status_code=403, detail="Admin role required to reject Break-Glass.")
        try:
            grant = break_glass_mgr.reject_grant(
                grant_id, caller_user, req.rejection_reason if req else None
            )
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        audit_logger.log_event(
            username=caller_user,
            role=caller_role,
            dialect="governance",
            raw_sql=f"BREAK_GLASS_REJECT {grant_id} FOR {grant['username']} ({grant['customer_id']})",
            rewritten_sql=None,
            tables_accessed=[grant["table_name"]],
            masked_columns=grant["columns"],
            row_count=0,
            status="REJECTED",
            action="BREAK_GLASS_REJECT",
            reason=(req.rejection_reason if req else None) or grant["reason"],
        )
        return {"status": "rejected", "grant": grant}

    @app.post("/break-glass/{grant_id}/revoke")
    def revoke_break_glass(
        grant_id: str,
        authorization: Optional[str] = Header(default=None),
    ) -> Dict[str, Any]:
        caller_user, caller_role = _resolve_caller(authorization, None, "Admin")
        if caller_role != "Admin":
            raise HTTPException(status_code=403, detail="Admin role required to revoke Break-Glass.")
        try:
            grant = break_glass_mgr.revoke_grant(grant_id, caller_user)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        audit_logger.log_event(
            username=caller_user,
            role=caller_role,
            dialect="governance",
            raw_sql=f"BREAK_GLASS_REVOKE {grant_id} ({grant['customer_id']})",
            rewritten_sql=None,
            tables_accessed=[grant["table_name"]],
            masked_columns=grant["columns"],
            row_count=0,
            status="REVOKED",
            action="BREAK_GLASS_REVOKE",
        )
        return {"status": "revoked", "grant": grant}

    @app.get("/audit")
    def get_audit(limit: int = Query(default=100, ge=1, le=1000)) -> Dict[str, Any]:
        entries = audit_logger.read_logs(limit=limit)
        return {"count": len(entries), "entries": entries}

    @app.post("/auth/register")
    def register_user_endpoint(req: RegisterRequest) -> Dict[str, Any]:
        try:
            user = auth_store.register_user(
                username=req.username,
                display_name=req.display_name,
                role=req.role,
                email=req.email,
                password=req.password,
                customer_id=req.customer_id,
            )
            token = issue_session_token(user)
            return {
                "status": "registered",
                "token": token,
                "user": {
                    "username": user.username,
                    "display_name": user.display_name,
                    "role": user.role,
                    "email": user.email,
                    "customer_id": user.customer_id,
                },
            }
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.post("/auth/login")
    def login_user_endpoint(req: LoginRequest) -> Dict[str, Any]:
        try:
            user = auth_store.authenticate(req.username, req.password)
            token = issue_session_token(user)
            audit_logger.log_event(
                username=user.username,
                role=user.role,
                dialect="auth",
                raw_sql="",
                rewritten_sql=None,
                tables_accessed=[],
                masked_columns=[],
                row_count=0,
                status="SUCCESS",
                action="LOGIN",
            )
            return {
                "status": "authenticated",
                "token": token,
                "user": {
                    "username": user.username,
                    "display_name": user.display_name,
                    "role": user.role,
                    "email": user.email,
                    "customer_id": user.customer_id,
                },
            }
        except ValueError as exc:
            audit_logger.log_event(
                username=req.username or "unknown",
                role="Unknown",
                dialect="auth",
                raw_sql="",
                rewritten_sql=None,
                tables_accessed=[],
                masked_columns=[],
                row_count=0,
                status="FAILED",
                action="LOGIN",
                reason=str(exc),
            )
            raise HTTPException(status_code=401, detail=str(exc)) from exc

    @app.get("/branches")
    def get_branches(db_target: Optional[str] = Query(default=None)) -> Dict[str, Any]:
        target = db_target or default_db_target()
        branches = list_branches(target)
        return {"count": len(branches), "branches": branches}

    @app.post("/customers/accounts")
    def create_account_endpoint(req: AccountCreateRequest) -> Dict[str, Any]:
        target = req.db_target or default_db_target()
        started = time.perf_counter()
        payload = req.model_dump(exclude={"username", "db_target"})
        try:
            result = create_customer_account(
                AccountCreationInput(**payload),
                db_target=target,
                csv_dir=csv_dir,
            )
            if req.username:
                try:
                    auth_store.link_customer_id(req.username, result["customer_id"])
                except ValueError:
                    pass
            elapsed = (time.perf_counter() - started) * 1000
            audit_logger.log_event(
                username=req.username or result["customer_id"],
                role="Customer",
                dialect="sqlite" if not target.startswith(("postgres", "mysql")) else target.split(":")[0],
                raw_sql="ONBOARDING_CREATE_ACCOUNT",
                rewritten_sql=None,
                tables_accessed=[
                    t
                    for t, present in (
                        ("customers", result["customer"] is not None),
                        ("kyc_records", True),
                        ("international_customers", result["is_nri"]),
                        ("accounts", True),
                        ("cards", result["card"] is not None),
                    )
                    if present
                ],
                masked_columns=[],
                row_count=1,
                status="ONBOARDED",
                execution_ms=elapsed,
            )
            return {"status": "created", **result}
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except Exception as exc:
            raise HTTPException(status_code=500, detail=str(exc)) from exc

    @app.get("/customers/{customer_id}/summary")
    def get_customer_summary(
        customer_id: str,
        db_target: Optional[str] = Query(default=None),
    ) -> Dict[str, Any]:
        target = db_target or default_db_target()
        return get_customer_portfolio(target, customer_id)

    @app.get("/support/customers/lookup")
    def support_lookup_customer(
        identifier: str = Query(..., description="Customer ID, Username, PAN, or Aadhaar"),
        db_target: Optional[str] = Query(default=None),
    ) -> Dict[str, Any]:
        target = db_target or default_db_target()
        try:
            res = lookup_customer_for_support(target, identifier, auth_csv_path=auth_csv_path)
            cust = res["customer"]
            kyc0 = res["kyc"][0] if res["kyc"] else {}
            return {
                "customer_id": res["customer_id"],
                "matched_by": res["matched_by"],
                "masked_profile": {
                    "customer_id": cust.get("customer_id"),
                    "cust_nm": partial_mask_value(cust.get("cust_nm"), "FULL_NAME"),
                    "mob_no": partial_mask_value(cust.get("mob_no"), "PHONE"),
                    "alt_mob": partial_mask_value(cust.get("alt_mob"), "PHONE"),
                    "emailid": partial_mask_value(cust.get("emailid"), "EMAIL"),
                    "addr_line1": partial_mask_value(cust.get("addr_line1"), "ADDRESS"),
                    "addr_line2": partial_mask_value(cust.get("addr_line2"), "ADDRESS"),
                    "city": cust.get("city"),
                    "state": cust.get("state"),
                    "pincode": partial_mask_value(cust.get("pincode"), "ADDRESS"),
                    "pan_no": partial_mask_value(kyc0.get("pan_no"), "PAN"),
                    "aadhaar_no": partial_mask_value(kyc0.get("aadhaar_no"), "AADHAAR"),
                    "kyc_status": kyc0.get("kyc_status", "PENDING"),
                },
            }
        except ValueError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

    @app.post("/support/customers/update")
    def support_update_customer(req: SupportCustomerUpdateRequest) -> Dict[str, Any]:
        if not req.verification_confirmed:
            raise HTTPException(
                status_code=400,
                detail="Customer identity verification must be confirmed before modifying details.",
            )
        target = req.db_target or default_db_target()
        started = time.perf_counter()
        try:
            res = update_customer_contact_details(
                customer_id=req.customer_id,
                db_target=target,
                csv_dir=csv_dir,
                mob_no=req.mob_no,
                alt_mob=req.alt_mob,
                emailid=req.emailid,
                addr_line1=req.addr_line1,
                addr_line2=req.addr_line2,
                city=req.city,
                state=req.state,
                pincode=req.pincode,
            )
            elapsed = (time.perf_counter() - started) * 1000
            audit_logger.log_event(
                username=req.verified_by,
                role="Support",
                dialect="sqlite" if not target.startswith(("postgres", "mysql")) else target.split(":")[0],
                raw_sql="SUPPORT_UPDATE_CUSTOMER",
                rewritten_sql=None,
                tables_accessed=["customers"],
                masked_columns=res["updated_fields"],
                row_count=1,
                status="UPDATED",
                reason=f"Verified via {req.identifier_used or req.customer_id}; fields={','.join(res['updated_fields'])}",
                execution_ms=elapsed,
            )
            return {"status": "updated", **res}
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except Exception as exc:
            raise HTTPException(status_code=500, detail=str(exc)) from exc

    return app


app = create_app()
