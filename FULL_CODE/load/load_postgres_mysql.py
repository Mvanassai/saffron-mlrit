"""Load all 9 Saffron Bank tables (129,260 rows) from SQLite into local PostgreSQL and MySQL."""

from __future__ import annotations

import sqlite3
from pathlib import Path
from typing import List, Tuple

import psycopg
import pymysql

SQLITE_DB = Path("sql/sqlite/saffron_bank.db")
PASSWORD = "Vanassai@125"
PG_ADMIN_DSN = "postgresql://postgres:Vanassai%40125@127.0.0.1:5432/postgres"
PG_DB_DSN = "postgresql://postgres:Vanassai%40125@127.0.0.1:5432/saffron_bank"

TABLES: List[str] = [
    "branches",
    "customers",
    "kyc_records",
    "international_customers",
    "accounts",
    "cards",
    "transactions",
    "support_tickets",
    "loan_applications",
]

PG_SCHEMA = """
DROP TABLE IF EXISTS transactions CASCADE;
DROP TABLE IF EXISTS cards CASCADE;
DROP TABLE IF EXISTS accounts CASCADE;
DROP TABLE IF EXISTS kyc_records CASCADE;
DROP TABLE IF EXISTS international_customers CASCADE;
DROP TABLE IF EXISTS support_tickets CASCADE;
DROP TABLE IF EXISTS loan_applications CASCADE;
DROP TABLE IF EXISTS customers CASCADE;
DROP TABLE IF EXISTS branches CASCADE;

CREATE TABLE branches (
    branch_code VARCHAR(6) NOT NULL PRIMARY KEY,
    ifsc VARCHAR(11) NOT NULL UNIQUE,
    branch_nm VARCHAR(80) NOT NULL,
    addr VARCHAR(160) NOT NULL,
    city VARCHAR(40) NOT NULL,
    state VARCHAR(40) NOT NULL,
    pincode VARCHAR(6) NOT NULL,
    branch_phone VARCHAR(20) NOT NULL,
    branch_email VARCHAR(80) NOT NULL,
    region VARCHAR(16) NOT NULL,
    opened_on DATE NOT NULL
);

CREATE TABLE customers (
    customer_id VARCHAR(16) NOT NULL PRIMARY KEY,
    cust_nm VARCHAR(80) NOT NULL,
    gender VARCHAR(8),
    dob_dt DATE NOT NULL,
    mob_no VARCHAR(20) NOT NULL,
    emailid VARCHAR(80),
    addr_line1 VARCHAR(120) NOT NULL,
    addr_line2 VARCHAR(120),
    city VARCHAR(40) NOT NULL,
    state VARCHAR(40) NOT NULL,
    pincode VARCHAR(6) NOT NULL,
    pita_nm VARCHAR(80),
    alt_mob VARCHAR(20),
    occupation VARCHAR(40),
    segment VARCHAR(20) NOT NULL,
    risk_cat VARCHAR(8) NOT NULL,
    home_branch VARCHAR(6) NOT NULL REFERENCES branches(branch_code),
    customer_since DATE NOT NULL,
    preferred_lang VARCHAR(12),
    last_login_ts TIMESTAMP
);

CREATE TABLE kyc_records (
    kyc_id VARCHAR(16) NOT NULL PRIMARY KEY,
    customer_id VARCHAR(16) NOT NULL REFERENCES customers(customer_id),
    pan_no VARCHAR(10),
    aadhaar_no VARCHAR(16),
    ovd_type VARCHAR(30),
    kyc_status VARCHAR(12) NOT NULL,
    kyc_mode VARCHAR(16) NOT NULL,
    verified_on DATE,
    verified_by VARCHAR(12),
    next_review_dt DATE,
    kyc_meta JSONB
);

CREATE TABLE international_customers (
    customer_id VARCHAR(16) NOT NULL PRIMARY KEY REFERENCES customers(customer_id),
    ssn VARCHAR(11) NOT NULL,
    us_addr VARCHAR(120) NOT NULL,
    us_city VARCHAR(40) NOT NULL,
    us_state VARCHAR(2) NOT NULL,
    us_zip VARCHAR(10) NOT NULL,
    us_phone VARCHAR(24),
    residency_status VARCHAR(20) NOT NULL,
    fatca_flag VARCHAR(1) NOT NULL,
    tax_form VARCHAR(8) NOT NULL,
    tin_country VARCHAR(2) NOT NULL,
    fatca_reported_on DATE
);

CREATE TABLE accounts (
    account_no VARCHAR(16) NOT NULL PRIMARY KEY,
    customer_id VARCHAR(16) NOT NULL REFERENCES customers(customer_id),
    branch_code VARCHAR(6) NOT NULL REFERENCES branches(branch_code),
    ifsc VARCHAR(11) NOT NULL,
    acct_type VARCHAR(12) NOT NULL,
    curr_bal NUMERIC(15,2) NOT NULL,
    open_dt DATE NOT NULL,
    acct_status VARCHAR(10) NOT NULL,
    nominee_nm VARCHAR(80),
    nominee_rel VARCHAR(20),
    od_limit_inr NUMERIC(15,2),
    int_rate_pct NUMERIC(5,2) NOT NULL,
    extra_info TEXT,
    last_txn_dt DATE
);

CREATE TABLE cards (
    "CARD_REF" VARCHAR(16) NOT NULL PRIMARY KEY,
    "CUSTOMER_ID" VARCHAR(16) NOT NULL REFERENCES customers(customer_id),
    "LINKED_ACCT" VARCHAR(16) REFERENCES accounts(account_no),
    "CARD_NO" VARCHAR(19) NOT NULL,
    "CARD_NETWORK" VARCHAR(12) NOT NULL,
    "CARD_TYPE" VARCHAR(8) NOT NULL,
    "CARD_VARIANT" VARCHAR(12) NOT NULL,
    "NAME_ON_CARD" VARCHAR(26) NOT NULL,
    "EXP_MM" INTEGER NOT NULL,
    "EXP_YYYY" INTEGER NOT NULL,
    "CREDIT_LIMIT" NUMERIC(15,2),
    "OUTSTANDING_AMT" NUMERIC(15,2),
    "CARD_STATUS" VARCHAR(12) NOT NULL,
    "ISSUED_ON" DATE NOT NULL
);

CREATE TABLE transactions (
    txn_id VARCHAR(16) NOT NULL PRIMARY KEY,
    account_no VARCHAR(16) NOT NULL REFERENCES accounts(account_no),
    txn_ts TIMESTAMP NOT NULL,
    amount_inr NUMERIC(15,2) NOT NULL,
    dr_cr VARCHAR(2) NOT NULL,
    channel VARCHAR(12) NOT NULL,
    counterparty VARCHAR(80),
    narration TEXT NOT NULL,
    ref_no VARCHAR(24),
    rrn VARCHAR(12),
    bal_after NUMERIC(15,2),
    txn_status VARCHAR(10) NOT NULL
);

CREATE TABLE support_tickets (
    ticket_id VARCHAR(16) NOT NULL PRIMARY KEY,
    customer_id VARCHAR(16) REFERENCES customers(customer_id),
    created_ts TIMESTAMP NOT NULL,
    channel VARCHAR(16) NOT NULL,
    category VARCHAR(32) NOT NULL,
    priority VARCHAR(8) NOT NULL,
    ticket_text TEXT NOT NULL,
    notes TEXT,
    status VARCHAR(12) NOT NULL,
    resolved_ts TIMESTAMP,
    assigned_to VARCHAR(20)
);

CREATE TABLE loan_applications (
    app_id VARCHAR(16) NOT NULL PRIMARY KEY,
    customer_id VARCHAR(16) NOT NULL REFERENCES customers(customer_id),
    loan_type VARCHAR(16) NOT NULL,
    applied_on DATE NOT NULL,
    amt_requested_inr NUMERIC(15,2) NOT NULL,
    tenure_mths INTEGER NOT NULL,
    declared_income_inr NUMERIC(15,2),
    employer_nm VARCHAR(60),
    emp_type VARCHAR(16) NOT NULL,
    credit_score INTEGER,
    decision VARCHAR(12) NOT NULL,
    sanctioned_amt_inr NUMERIC(15,2),
    roi_pct NUMERIC(5,2),
    col_7 VARCHAR(12),
    remarks TEXT
);
"""

MYSQL_SCHEMA_STMTS = [
    "SET FOREIGN_KEY_CHECKS = 0;",
    "DROP TABLE IF EXISTS transactions;",
    "DROP TABLE IF EXISTS cards;",
    "DROP TABLE IF EXISTS accounts;",
    "DROP TABLE IF EXISTS kyc_records;",
    "DROP TABLE IF EXISTS international_customers;",
    "DROP TABLE IF EXISTS support_tickets;",
    "DROP TABLE IF EXISTS loan_applications;",
    "DROP TABLE IF EXISTS customers;",
    "DROP TABLE IF EXISTS branches;",
    """CREATE TABLE branches (
        branch_code VARCHAR(6) NOT NULL PRIMARY KEY,
        ifsc VARCHAR(11) NOT NULL UNIQUE,
        branch_nm VARCHAR(80) NOT NULL,
        addr VARCHAR(160) NOT NULL,
        city VARCHAR(40) NOT NULL,
        state VARCHAR(40) NOT NULL,
        pincode VARCHAR(6) NOT NULL,
        branch_phone VARCHAR(20) NOT NULL,
        branch_email VARCHAR(80) NOT NULL,
        region VARCHAR(16) NOT NULL,
        opened_on DATE NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;""",
    """CREATE TABLE customers (
        customer_id VARCHAR(16) NOT NULL PRIMARY KEY,
        cust_nm VARCHAR(80) NOT NULL,
        gender VARCHAR(8),
        dob_dt DATE NOT NULL,
        mob_no VARCHAR(20) NOT NULL,
        emailid VARCHAR(80),
        addr_line1 VARCHAR(120) NOT NULL,
        addr_line2 VARCHAR(120),
        city VARCHAR(40) NOT NULL,
        state VARCHAR(40) NOT NULL,
        pincode VARCHAR(6) NOT NULL,
        pita_nm VARCHAR(80),
        alt_mob VARCHAR(20),
        occupation VARCHAR(40),
        segment VARCHAR(20) NOT NULL,
        risk_cat VARCHAR(8) NOT NULL,
        home_branch VARCHAR(6) NOT NULL,
        customer_since DATE NOT NULL,
        preferred_lang VARCHAR(12),
        last_login_ts DATETIME
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;""",
    """CREATE TABLE kyc_records (
        kyc_id VARCHAR(16) NOT NULL PRIMARY KEY,
        customer_id VARCHAR(16) NOT NULL,
        pan_no VARCHAR(10),
        aadhaar_no VARCHAR(16),
        ovd_type VARCHAR(30),
        kyc_status VARCHAR(12) NOT NULL,
        kyc_mode VARCHAR(16) NOT NULL,
        verified_on DATE,
        verified_by VARCHAR(12),
        next_review_dt DATE,
        kyc_meta JSON
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;""",
    """CREATE TABLE international_customers (
        customer_id VARCHAR(16) NOT NULL PRIMARY KEY,
        ssn VARCHAR(11) NOT NULL,
        us_addr VARCHAR(120) NOT NULL,
        us_city VARCHAR(40) NOT NULL,
        us_state VARCHAR(2) NOT NULL,
        us_zip VARCHAR(10) NOT NULL,
        us_phone VARCHAR(24),
        residency_status VARCHAR(20) NOT NULL,
        fatca_flag VARCHAR(1) NOT NULL,
        tax_form VARCHAR(8) NOT NULL,
        tin_country VARCHAR(2) NOT NULL,
        fatca_reported_on DATE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;""",
    """CREATE TABLE accounts (
        account_no VARCHAR(16) NOT NULL PRIMARY KEY,
        customer_id VARCHAR(16) NOT NULL,
        branch_code VARCHAR(6) NOT NULL,
        ifsc VARCHAR(11) NOT NULL,
        acct_type VARCHAR(12) NOT NULL,
        curr_bal DECIMAL(15,2) NOT NULL,
        open_dt DATE NOT NULL,
        acct_status VARCHAR(10) NOT NULL,
        nominee_nm VARCHAR(80),
        nominee_rel VARCHAR(20),
        od_limit_inr DECIMAL(15,2),
        int_rate_pct DECIMAL(5,2) NOT NULL,
        extra_info TEXT,
        last_txn_dt DATE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;""",
    """CREATE TABLE cards (
        CARD_REF VARCHAR(16) NOT NULL PRIMARY KEY,
        CUSTOMER_ID VARCHAR(16) NOT NULL,
        LINKED_ACCT VARCHAR(16),
        CARD_NO VARCHAR(19) NOT NULL,
        CARD_NETWORK VARCHAR(12) NOT NULL,
        CARD_TYPE VARCHAR(8) NOT NULL,
        CARD_VARIANT VARCHAR(12) NOT NULL,
        NAME_ON_CARD VARCHAR(26) NOT NULL,
        EXP_MM INT NOT NULL,
        EXP_YYYY INT NOT NULL,
        CREDIT_LIMIT DECIMAL(15,2),
        OUTSTANDING_AMT DECIMAL(15,2),
        CARD_STATUS VARCHAR(12) NOT NULL,
        ISSUED_ON DATE NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;""",
    """CREATE TABLE transactions (
        txn_id VARCHAR(16) NOT NULL PRIMARY KEY,
        account_no VARCHAR(16) NOT NULL,
        txn_ts DATETIME NOT NULL,
        amount_inr DECIMAL(15,2) NOT NULL,
        dr_cr VARCHAR(2) NOT NULL,
        channel VARCHAR(12) NOT NULL,
        counterparty VARCHAR(80),
        narration TEXT NOT NULL,
        ref_no VARCHAR(24),
        rrn VARCHAR(12),
        bal_after DECIMAL(15,2),
        txn_status VARCHAR(10) NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;""",
    """CREATE TABLE support_tickets (
        ticket_id VARCHAR(16) NOT NULL PRIMARY KEY,
        customer_id VARCHAR(16),
        created_ts DATETIME NOT NULL,
        channel VARCHAR(16) NOT NULL,
        category VARCHAR(32) NOT NULL,
        priority VARCHAR(8) NOT NULL,
        ticket_text TEXT NOT NULL,
        notes TEXT,
        status VARCHAR(12) NOT NULL,
        resolved_ts DATETIME,
        assigned_to VARCHAR(20)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;""",
    """CREATE TABLE loan_applications (
        app_id VARCHAR(16) NOT NULL PRIMARY KEY,
        customer_id VARCHAR(16) NOT NULL,
        loan_type VARCHAR(16) NOT NULL,
        applied_on DATE NOT NULL,
        amt_requested_inr DECIMAL(15,2) NOT NULL,
        tenure_mths INT NOT NULL,
        declared_income_inr DECIMAL(15,2),
        employer_nm VARCHAR(60),
        emp_type VARCHAR(16) NOT NULL,
        credit_score INT,
        decision VARCHAR(12) NOT NULL,
        sanctioned_amt_inr DECIMAL(15,2),
        roi_pct DECIMAL(5,2),
        col_7 VARCHAR(12),
        remarks TEXT
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;""",
    "SET FOREIGN_KEY_CHECKS = 1;",
]


def read_sqlite_table(scon: sqlite3.Connection, table: str) -> Tuple[List[str], List[Tuple]]:
    cur = scon.execute(f"SELECT * FROM {table}")
    cols = [d[0] for d in cur.description]
    rows = cur.fetchall()
    return cols, rows


def load_postgres(scon: sqlite3.Connection) -> None:
    with psycopg.connect(PG_ADMIN_DSN, autocommit=True) as admin_con:
        exists = admin_con.execute("SELECT 1 FROM pg_database WHERE datname = 'saffron_bank'").fetchone()
        if not exists:
            admin_con.execute("CREATE DATABASE saffron_bank;")

    with psycopg.connect(PG_DB_DSN) as pcon:
        with pcon.cursor() as cur:
            cur.execute(PG_SCHEMA)
            for table in TABLES:
                cols, rows = read_sqlite_table(scon, table)
                col_sql = ", ".join(f'"{c}"' if table == "cards" else c for c in cols)
                ph = ", ".join(["%s"] * len(cols))
                cur.executemany(f"INSERT INTO {table} ({col_sql}) VALUES ({ph})", rows)
                print(f"[Postgres] {table}: {len(rows)} rows")
        pcon.commit()


def load_mysql(scon: sqlite3.Connection) -> None:
    mcon = pymysql.connect(
        host="127.0.0.1",
        port=3306,
        user="root",
        password=PASSWORD,
        charset="utf8mb4",
    )
    try:
        with mcon.cursor() as cur:
            cur.execute("CREATE DATABASE IF NOT EXISTS saffron_bank CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;")
            cur.execute("USE saffron_bank;")
            for stmt in MYSQL_SCHEMA_STMTS:
                cur.execute(stmt)
            for table in TABLES:
                cols, rows = read_sqlite_table(scon, table)
                col_sql = ", ".join(f"`{c}`" for c in cols)
                ph = ", ".join(["%s"] * len(cols))
                sql = f"INSERT INTO `{table}` ({col_sql}) VALUES ({ph})"
                for i in range(0, len(rows), 5000):
                    cur.executemany(sql, rows[i : i + 5000])
                print(f"[MySQL] {table}: {len(rows)} rows")
        mcon.commit()
    finally:
        mcon.close()


if __name__ == "__main__":
    scon = sqlite3.connect(str(SQLITE_DB))
    try:
        load_postgres(scon)
        load_mysql(scon)
    finally:
        scon.close()
    print("Successfully loaded saffron_bank into PostgreSQL and MySQL!")
