# PRIVASHIELD — Saffron Bank Smart Data Masking & PII Protection System

An automated, database-agnostic **Smart Data Masking, PII Governance & Break-Glass Access Platform** built for **Problem Statement B1 (Smart Data Masking System for PII Protection)**.

PRIVASHIELD connects to **SQLite**, **PostgreSQL**, or **MySQL**, automatically scans schema metadata, row samples, JSON payloads, and Hinglish/emoji free-text fields to classify sensitive PII, and dynamically masks query results at execution time based on the authenticated user's role—without ever modifying underlying bank records.

---

## Live Links

| Component | URL | Notes |
|---|---|---|
| **Frontend Web App (Vercel)** | https://saffron-mlrit.vercel.app | Angular SPA (Landing, Admin, Support, Analyst, Customer portals) |
| **Backend API (Render)** | https://saffron-mlrit-1.onrender.com | FastAPI REST service (`GET /`, `GET /health`) |
| **Interactive API Docs (Swagger)** | https://saffron-mlrit-1.onrender.com/docs | OpenAPI 3.0 interactive documentation |
| **GitHub Repository** | https://github.com/Mvanassai/saffron-mlrit | Full source code & automated test suite |

---

## System Architecture

```text
+-----------------------------------------------------------------------+
|                Angular + TypeScript SPA (Vercel / :4200)              |
|  Landing Page | Admin Portal | Support Portal | Analyst | Customer    |
+-----------------------------------+-----------------------------------+
                                    | HTTPS + Bearer HMAC-SHA256 Token
                                    v
+-----------------------------------------------------------------------+
|                FastAPI Security & Masking Layer (Render / :8001)      |
|                                                                       |
|  1. Auth & RBAC Guard     (PBKDF2 + HMAC-SHA256 tokens, roleGuard)    |
|  2. AST SQL Guard         (sqlglot: SELECT-only, anti-injection,      |
|                            blocks system catalogs & DML/DDL/PRAGMA)   |
|  3. Dynamic Masking       (raw, partial, salted SHA-256 hash, redact, |
|                            range_band, scrub_partial, scrub_redact)   |
|  4. Break-Glass Engine    (saffron_governance.db: customer + column   |
|                            scoped temporary access, auto-expiry)      |
|  5. PII Scanner & Drift   (Context-aware, Relationship-aware,         |
|                            Privacy Risk Score 0-100, Schema Drift)    |
|  6. Audit Logger          (Append-only JSONL without raw PII leaks)   |
+-----------------------------------+-----------------------------------+
                                    | Unified DatabaseAdapter (Read-Only)
          +-------------------------+-------------------------+
          v                         v                         v
   SQLite (Default)          PostgreSQL 16               MySQL 8.0
 sql/sqlite/saffron_bank.db  127.0.0.1:55432          127.0.0.1:53306
```

---

## Core & Governance Capabilities

### 1. Automated Context-Aware & Relationship-Aware PII Scanner
- **Stratified + Sparse Non-Null Sampling** (`FULL_CODE/saffron_masking/scanner/profiler.py`): Profiles all 9 Saffron Bank tables (129,260 total rows) including sparse columns such as `loan_applications.col_7`.
- **Multi-Signal Detection** (`FULL_CODE/saffron_masking/scanner/detector.py`): Combines column-alias rules, regex patterns, **Luhn card validation**, nested **JSON key/value flattening** (`kyc_records.kyc_meta`), and **free-text PII scanning** (`support_tickets.ticket_text`, `transactions.narration`, `loan_applications.remarks`).
- **Context-Aware Filtering**: Suppresses false positives on non-PII domain codes/identifiers (e.g., `transactions.rrn`, `ref_no`, `pincode`, `branch_code`) while boosting confidence (`context_verified: true`) when headers and sampled values agree.
- **Relationship-Aware Detection**: Maps foreign/join keys across `branches`, `customers`, `kyc_records`, `international_customers`, `accounts`, `cards`, `transactions`, `support_tickets`, and `loan_applications`, propagating `related_sensitive_tables` metadata.

### 2. PII Classification, Privacy Risk Score & Schema Drift Detection
- **Sensitivity Classification**: Assigns `PII_HIGH`, `PII_MEDIUM`, `FINANCIAL_CONFIDENTIAL`, `FREE_TEXT_PII`, `JSON_PII`, and `PUBLIC` tags with confidence scores (`0.50–1.00`) in `FULL_CODE/policy.json`.
- **Privacy Risk Score (`0–100`)**: Calculates per-table and overall database risk scores and tiers (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`) weighted by sensitivity tags, row volume, and cross-table exposure.
- **Schema Drift Detection**: Automatically compares each new scan against the previous `policy.json` snapshot to highlight newly added tables, newly introduced sensitive columns, removed columns, and classification changes.

### 3. Dynamic Role-Based Masking Engine & Policy Simulator
- **Zero-Mutation Runtime Masking** (`FULL_CODE/saffron_masking/engine/masker.py`):
  - **Admin**: Full unmasked visibility (`raw`) for compliance and audits.
  - **Support**: Edge-preserving partial masking (`4111-XXXX-XXXX-1111`, `+91-XXXXXX1099`), balance range bands, and partially scrubbed Hinglish/JSON notes.
  - **Analyst**: Deterministic salted SHA-256 pseudonyms (`HASH_...` preserving cross-table `JOIN` capability), `[REDACTED]` on government IDs & balances, credit score bands, and fully scrubbed free text.
- **Masking Policy Simulator** (`POST /policy/simulate`): Allows Admins to preview `raw` vs. `current_masked` vs. `simulated_masked` values on live database rows before updating `policy.json`.

### 4. Scoped Break-Glass Emergency Access
- **Database-Backed Workflow** (`FULL_CODE/saffron_masking/engine/break_glass.py`, `saffron_governance.db`):
  - Support and Analyst users can click **Request Break-Glass Access** to submit a justified request scoped to a **Customer ID**, **Database Table**, **Specific Columns**, and **Duration** (`15`, `30`, or `60` minutes), saved with `PENDING` status.
  - Admins view all requests under **Break-Glass Access Approvals** and can **Approve**, **Reject**, or **Revoke** immediately.
  - Approved grants temporarily unmask **only** the approved columns for the requesting user and approved customer record—keeping all other fields and customers masked—and **automatically expire** when the duration ends.

### 5. Query Security, Strict RBAC & Audit Logging
- **Strict Bearer Token RBAC** (`FULL_CODE/saffron_masking/engine/auth.py`, `server.py`): PBKDF2-HMAC-SHA256 password hashing and HMAC-SHA256 signed session tokens enforced server-side on `/query`, `/scan`, `/policy/override`, `/policy/simulate`, and `/break-glass/*`. Role tampering in request bodies and tokenless requests are rejected (`401`/`403`).
- **AST SQL Guard** (`FULL_CODE/saffron_masking/engine/sql_guard.py`): Parses SQL with `sqlglot`, enforces `SELECT`-only queries, blocks DML/DDL/`PRAGMA`/stacked queries and system catalog tables (`sqlite_master`, `pg_catalog`, `information_schema`, `mysql`, `performance_schema`), expands `SELECT *`, and preserves masking through aliases and expressions.
- **Append-Only Audit Logging** (`FULL_CODE/saffron_masking/engine/audit.py`): Records `LOGIN`, `SCAN`, `POLICY_OVERRIDE`, `QUERY`, `BLOCKED`, `UNAUTHORIZED`, and all `BREAK_GLASS_*` lifecycle events (`REQUEST`, `APPROVE`, `REJECT`, `QUERY`, `EXPIRED`, `REVOKE`) in `audit_log.jsonl` without storing raw PII.

### 6. Interactive Dashboards & Analyst Statistical Visuals
- **Admin Portal** (`/admin`): Live PII scanner, policy override matrix, Privacy Risk Scores, Schema Drift Monitor, Masking Policy Simulator, Break-Glass Approvals, Raw SQL Console, and Compliance Audit Trail.
- **Support Portal** (`/support`): Partially masked query workbench, Break-Glass Request form & **My Break-Glass Requests** status table, and verified customer contact updates.
- **Analyst Portal** (`/analyst`): Privacy-preserving SQL workbench with live **Bar Charts**, **Pie/Donut Charts**, and summary statistics (`Min`, `Max`, `Mean`, `Median`, `Sum`, mode, null ratio) for any queried column, plus Break-Glass requests.
- **Customer Portal** (`/customer`): Customer onboarding, account creation, KYC, cards, and transaction views synced across SQLite and CSVs.

---

## Repository Structure

```text
.
├── README.md                              # Project documentation, live links, and run guide
├── .gitignore                             # Ignore rules for .venv, node_modules, dist, logs, and caches
└── FULL_CODE/
    ├── requirements.txt                   # Python backend & test dependencies
    ├── docker-compose.yml                 # Local PostgreSQL 16 (55432) & MySQL 8.0 (53306)
    ├── policy.json                        # Generated PII classification & masking catalog
    ├── data/
    │   ├── users.csv                      # 9 sample staff accounts (Admin, Support, Analyst)
    │   ├── auth_users.csv                 # Registered portal credentials (PBKDF2 hashes)
    │   └── csv/                           # 9 synthetic Saffron Bank CSV tables (129,260 rows)
    ├── sql/
    │   └── sqlite/saffron_bank.db         # Ready-to-use SQLite database (9 tables)
    ├── load/                              # Database seeding & loader scripts
    ├── saffron_masking/
    │   ├── api/server.py                  # FastAPI application & endpoints
    │   ├── config/default_rules.py        # PII patterns, aliases, sensitivity tags, role matrix
    │   ├── engine/                        # adapters.py, auth.py, audit.py, break_glass.py,
    │   │                                  # masker.py, onboarding.py, sql_guard.py
    │   ├── scanner/                       # profiler.py, detector.py
    │   └── tests/                         # 30 automated pytest verification tests
    └── frontend/                          # Angular + TypeScript application (vercel.json included)
```

---

## API Endpoints Summary

| Method & Path | Access | Description |
|---|---|---|
| `GET /`, `GET /health` | Public | Service status and health check |
| `POST /auth/login`, `POST /auth/register` | Public | Authenticate or register and issue HMAC-SHA256 Bearer token |
| `POST /scan` | Admin | Run context/relationship-aware PII scan, risk score & schema drift |
| `GET /policy`, `GET /schema-drift` | Authenticated / Public | View `policy.json` catalog and latest schema drift report |
| `POST /policy/override` | Admin | Update per-role masking strategy for any column |
| `POST /policy/simulate` | Admin | Preview raw vs. current vs. simulated masking on live rows |
| `POST /query` | Staff Bearer Token | Validate SQL via AST guard, execute read-only, apply role masking & scoped Break-Glass |
| `GET /break-glass`, `POST /break-glass/request` | Staff Bearer Token | List own/all Break-Glass grants or submit a scoped request |
| `POST /break-glass/{id}/approve`, `reject`, `revoke` | Admin Bearer Token | Approve, reject, or immediately revoke a Break-Glass grant |
| `GET /audit` | Dashboard | Retrieve append-only JSONL security & Break-Glass audit entries |

---

## Local Setup & Verification

### 1. Backend (FastAPI on `http://127.0.0.1:8001`)
```powershell
cd FULL_CODE
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn saffron_masking.api.server:app --host 127.0.0.1 --port 8001
```

### 2. Frontend (Angular on `http://127.0.0.1:4200`)
```powershell
cd FULL_CODE\frontend
npm install
npm start -- --host 127.0.0.1 --port 4200
```

### 3. Optional Docker Databases (PostgreSQL 16 & MySQL 8.0)
```powershell
cd FULL_CODE
docker compose up -d
```
- **PostgreSQL**: `postgresql://saffron:saffron_local_only@127.0.0.1:55432/saffron_bank`
- **MySQL**: `mysql://saffron:saffron_local_only@127.0.0.1:53306/saffron_bank`

### 4. Automated Test Suite (30 Tests)
```powershell
cd FULL_CODE
pytest -v
```
Covers all 10 practical evaluation criteria (`test_10_practical_suite.py`), advanced governance & Break-Glass lifecycle across SQLite & PostgreSQL (`test_advanced_governance.py`), immutability (`test_immutability.py`), SQL guard & masking (`test_masking_and_sql.py`), scanner (`test_scanner.py`), and onboarding (`test_auth_and_onboarding.py`).

---

## Demo Staff Credentials (Password: `saffron123`)

| Role | Username | Portal Route |
|---|---|---|
| **Admin** | `admin_anita` | `/admin/login` |
| **Support** | `support_ravi` | `/support/login` |
| **Analyst** | `analyst_kavya` | `/analyst/login` |
