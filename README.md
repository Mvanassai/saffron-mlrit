# Saffron Bank Ltd — Smart Data Masking & PII Protection System (PRIVASHIELD)

An automated, database-agnostic **Smart Data Masking & Governance Platform** built for **Problem Statement B1 (Smart Data Masking System for PII Protection)**. It connects to SQLite, PostgreSQL, or MySQL databases, automatically profiles and classifies PII across structured, free-text, and JSON columns, and enforces role-based dynamic data masking at query execution time—without modifying underlying bank records.

---

## Repository Structure

```text
.
├── README.md                 # Project overview, architecture, and run instructions
├── .gitignore                # Git ignore rules for venv, node_modules, caches, and runtime logs
└── FULL_CODE/                # Complete application source code, tests, schema, and dependencies
    ├── saffron_masking/      # Python FastAPI backend, PII scanner, SQL guard, masking & Break-Glass engines
    │   ├── api/              # FastAPI REST API (server.py)
    │   ├── config/           # Classification rules, regexes, and role policy matrix
    │   ├── engine/           # DB adapters, AST SQL guard, dynamic masker, auth, Break-Glass, audit logger
    │   ├── scanner/          # Stratified profiler, context/relationship-aware PII detector, risk & drift
    │   └── tests/            # 30 automated pytest verification tests
    ├── frontend/             # Angular + TypeScript web application (Landing, Admin, Support, Analyst, Customer)
    ├── data/                 # Sample staff users (users.csv) and synthetic CSV tables
    ├── sql/                  # Ready-to-use SQLite DB (sql/sqlite/saffron_bank.db) + Postgres/MySQL scripts
    ├── load/                 # SQLite loader script
    ├── docker-compose.yml    # Local PostgreSQL 16 (55432) & MySQL 8.0 (53306) setup
    ├── policy.json           # Generated PII classification & masking policy catalog
    └── requirements.txt      # Python dependencies
```

---

## Key Features Implemented

1. **Automated Context-Aware & Relationship-Aware PII Scanner**
   - Scans all 9 tables (129,260 rows) using stratified + sparse non-null column sampling, column-alias heuristics, regexes, Luhn card checks, JSON flattening, and Hinglish/emoji free-text scanning.
   - **Context-Aware Filtering** suppresses false positives on non-PII domain codes (e.g., `transactions.rrn`, `pincode`, `branch_code`).
   - **Relationship-Aware Detection** maps cross-table foreign/join keys (`customers`, `accounts`, `cards`, `kyc_records`, `international_customers`, `transactions`, `support_tickets`, `loan_applications`) and annotates linked sensitive entities.
2. **Privacy Risk Score & Schema Drift Detection**
   - Computes a `0–100` Privacy Risk Score and tier (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`) per table and overall database.
   - Automatically compares new scans against the previous `policy.json` snapshot to flag newly added sensitive columns and classification changes.
3. **Dynamic Role-Based Masking & AST SQL Guard**
   - `sqlglot` AST SQL guard enforces `SELECT`-only queries, blocks DDL/DML/`PRAGMA`/stacked SQL and system catalog tables (`sqlite_master`, `pg_catalog`, `information_schema`), expands `SELECT *`, and preserves masking across aliases.
   - Enforces per-role masking at runtime (`Admin`: raw, `Support`: partial masking & range bands, `Analyst`: deterministic salted SHA-256 `HASH_...`, `[REDACTED]`, scrubbed text/JSON).
4. **Scoped Break-Glass Emergency Access & Policy Simulator**
   - Support and Analyst users can request temporary, justified access scoped to a specific `customer_id`, `table_name`, `columns`, and duration (`15`, `30`, or `60` minutes), stored in `saffron_governance.db`.
   - Admin can **Approve**, **Reject**, or **Revoke** requests; approved grants unmask **only** the approved columns for the approved customer record and automatically expire when the duration ends.
   - **Masking Policy Simulator** (`POST /policy/simulate`) lets Admins preview raw vs. current vs. simulated masking on live rows before updating `policy.json`.
5. **Role-Based Authentication & Append-Only Audit Logging**
   - PBKDF2 password hashing + HMAC-SHA256 signed Bearer tokens (`POST /auth/login`, `POST /auth/register`) enforced server-side on `/query`, `/scan`, `/policy/override`, and `/break-glass/*`.
   - Append-only JSONL audit log (`audit_log.jsonl`) records logins, scans, policy overrides, queries, blocked attempts, and Break-Glass lifecycle events without leaking raw PII.
6. **Multi-Database Abstraction & Interactive Angular Dashboards**
   - Unified `DatabaseAdapter` supporting **SQLite**, **PostgreSQL**, and **MySQL**.
   - Angular standalone frontend with **Admin** (Scanner, Policy Overrides, Risk/Drift/Simulator/Break-Glass, Audit), **Support** (Masked Workbench, Break-Glass Requests, Verified Customer Profile Updates), **Analyst** (Hashed Workbench + Bar/Pie Column Analytics), and **Customer** portals.

---

## How to Run

### 1. Start the FastAPI Backend (`http://127.0.0.1:8001`)
```powershell
cd FULL_CODE
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn saffron_masking.api.server:app --host 127.0.0.1 --port 8001
```

### 2. Start the Angular Frontend (`http://127.0.0.1:4200`)
```powershell
cd FULL_CODE\frontend
npm install
npm start -- --host 127.0.0.1 --port 4200
```

### 3. (Optional) Start Docker PostgreSQL & MySQL
```powershell
cd FULL_CODE
docker compose up -d
```
- **PostgreSQL 16**: `postgresql://saffron:saffron_local_only@127.0.0.1:55432/saffron_bank`
- **MySQL 8.0**: `mysql://saffron:saffron_local_only@127.0.0.1:53306/saffron_bank`

### 4. Run Automated Tests (30 Tests)
```powershell
cd FULL_CODE
pytest -v
```

### Demo Staff Logins (Password: `saffron123`)
- **Admin**: `admin_anita` (`/admin/login`)
- **Support**: `support_ravi` (`/support/login`)
- **Analyst**: `analyst_kavya` (`/analyst/login`)
