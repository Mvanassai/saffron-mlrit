"""Rule, Regex, Luhn, JSON, and Free-Text PII detector producing policy.json."""

from __future__ import annotations

import json
import math
import re
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Set, Tuple

from saffron_masking.config.default_rules import (
    COLUMN_ALIASES,
    EXACT_VALUE_PATTERNS,
    PII_AADHAAR,
    PII_CARD,
    PII_EMAIL,
    PII_FREE_TEXT,
    PII_IFSC,
    PII_JSON,
    PII_PAN,
    PII_PHONE,
    PII_PHONE_IN,
    PII_PHONE_US,
    PII_SSN,
    PII_UPI,
    REGEX_PATTERNS,
    ROLE_POLICY_MATRIX,
    ROLES,
    STRUCTURAL_KEY_COLUMNS,
    TAG_FREE_TEXT_PII,
    TAG_JSON_PII,
    TAG_PII_HIGH,
    TAG_PII_MEDIUM,
    TAG_PUBLIC,
)
from saffron_masking.engine.adapters import DatabaseAdapter
from saffron_masking.scanner.profiler import ColumnProfile, TableProfile, profile_database


def is_luhn_valid(candidate: str) -> bool:
    """Return True if digit sequence (13..19 digits) satisfies the Luhn check."""
    digits_only = re.sub(r"[\s-]", "", candidate)
    if not digits_only.isdigit() or not (13 <= len(digits_only) <= 19):
        return False
    if len(set(digits_only)) == 1:
        return False
    total = 0
    for idx, ch in enumerate(reversed(digits_only)):
        d = int(ch)
        if idx % 2 == 1:
            d *= 2
            if d > 9:
                d -= 9
        total += d
    return total % 10 == 0


def _flatten_json_values(obj: Any) -> Iterable[Tuple[Optional[str], str]]:
    """Yield (key, string_value) pairs from nested JSON objects/arrays."""
    if isinstance(obj, dict):
        for k, v in obj.items():
            if isinstance(v, (dict, list)):
                yield from _flatten_json_values(v)
            elif v is not None:
                yield str(k), str(v)
    elif isinstance(obj, list):
        for item in obj:
            yield from _flatten_json_values(item)
    elif obj is not None:
        yield None, str(obj)


def scan_text_for_pii(text: str) -> Set[str]:
    """Detect embedded PII token types inside a free-text or JSON string."""
    found: Set[str] = set()
    if not text:
        return found

    for match in REGEX_PATTERNS[PII_CARD].finditer(text):
        if is_luhn_valid(match.group(0)):
            found.add(PII_CARD)
            break

    if REGEX_PATTERNS[PII_SSN].search(text):
        found.add(PII_SSN)
    if REGEX_PATTERNS[PII_PAN].search(text):
        found.add(PII_PAN)
    if REGEX_PATTERNS[PII_EMAIL].search(text):
        found.add(PII_EMAIL)
    if REGEX_PATTERNS[PII_UPI].search(text):
        found.add(PII_UPI)
    if REGEX_PATTERNS[PII_PHONE_IN].search(text) or REGEX_PATTERNS[PII_PHONE_US].search(text):
        found.add(PII_PHONE)
    if REGEX_PATTERNS[PII_IFSC].search(text):
        found.add(PII_IFSC)

    # Check 12-digit Aadhaar spans that are not part of a longer card number
    for match in REGEX_PATTERNS[PII_AADHAAR].finditer(text):
        span_digits = re.sub(r"[\s-]", "", match.group(0))
        if len(span_digits) == 12:
            found.add(PII_AADHAAR)
            break

    return found


def _detect_from_values(values: List[Any]) -> Tuple[Optional[str], Optional[str], float, List[str]]:
    """Infer PII type from sampled non-null scalar values using Luhn and regexes."""
    str_vals = [str(v).strip() for v in values if v is not None and str(v).strip() != ""]
    if not str_vals:
        return None, None, 0.0, []

    total = len(str_vals)
    luhn_hits = sum(1 for v in str_vals if is_luhn_valid(v))
    if luhn_hits / total >= 0.5:
        return PII_CARD, TAG_PII_HIGH, round(luhn_hits / total, 2), ["luhn_check"]

    best: Tuple[Optional[str], Optional[str], float, List[str]] = (None, None, 0.0, [])
    for pii_type, tag, pattern in EXACT_VALUE_PATTERNS:
        hits = sum(1 for v in str_vals if pattern.match(v))
        ratio = hits / total
        if hits > 0 and ratio >= 0.5 and ratio > best[2]:
            best = (pii_type, tag, round(ratio, 2), [f"regex:{pii_type}"])
    return best


def _scan_unstructured_samples(values: List[Any]) -> Tuple[bool, Set[str]]:
    """Detect whether samples contain JSON and/or embedded PII tokens."""
    is_json = False
    embedded: Set[str] = set()
    for val in values:
        if val is None:
            continue
        s = str(val).strip()
        if not s:
            continue
        if (s.startswith("{") and s.endswith("}")) or (s.startswith("[") and s.endswith("]")):
            try:
                parsed = json.loads(s)
                is_json = True
                for k, v in _flatten_json_values(parsed):
                    if k:
                        k_norm = k.lower()
                        if k_norm in COLUMN_ALIASES:
                            embedded.add(COLUMN_ALIASES[k_norm][0])
                    embedded.update(scan_text_for_pii(v))
                continue
            except json.JSONDecodeError:
                pass
        embedded.update(scan_text_for_pii(s))
    return is_json, embedded


# Context-aware false-positive suppression rules:
# Columns whose domain semantics are non-PII even if digits resemble phone/Aadhaar/card patterns
_NON_PII_CONTEXT_COLUMNS = {
    "rrn": {PII_AADHAAR, PII_PHONE, PII_PHONE_IN},
    "ref_no": {PII_AADHAAR, PII_PHONE, PII_PHONE_IN, PII_CARD},
    "pincode": {PII_PHONE, PII_PHONE_IN, PII_AADHAAR},
    "us_zip": {PII_PHONE, PII_PHONE_US, PII_AADHAAR},
    "branch_code": {PII_PHONE, PII_AADHAAR},
    "tenure_mths": {PII_PHONE, PII_AADHAAR},
    "exp_mm": {PII_PHONE},
    "exp_yyyy": {PII_PHONE},
    "credit_score": {PII_PHONE, PII_AADHAAR},
    "int_rate_pct": {PII_PHONE},
    "roi_pct": {PII_PHONE},
}

# Known entity relationships across the Saffron Bank schema
_SCHEMA_RELATIONSHIPS = [
    ("customers", "home_branch", "branches", "branch_code", "many_to_one"),
    ("accounts", "branch_code", "branches", "branch_code", "many_to_one"),
    ("kyc_records", "customer_id", "customers", "customer_id", "many_to_one"),
    ("international_customers", "customer_id", "customers", "customer_id", "one_to_one"),
    ("accounts", "customer_id", "customers", "customer_id", "many_to_one"),
    ("cards", "CUSTOMER_ID", "customers", "customer_id", "many_to_one"),
    ("cards", "LINKED_ACCT", "accounts", "account_no", "many_to_one"),
    ("transactions", "account_no", "accounts", "account_no", "many_to_one"),
    ("support_tickets", "customer_id", "customers", "customer_id", "many_to_one"),
    ("loan_applications", "customer_id", "customers", "customer_id", "many_to_one"),
]


def _evaluate_context(
    table: str,
    col_name: str,
    val_pii: Optional[str],
    alias_pii: Optional[str],
) -> Tuple[bool, Optional[str], float]:
    """Return (suppressed, context_note, confidence_adjustment)."""
    c_low = col_name.lower()
    if val_pii and c_low in _NON_PII_CONTEXT_COLUMNS:
        if val_pii in _NON_PII_CONTEXT_COLUMNS[c_low]:
            return (
                True,
                f"Context-aware filter suppressed false-positive {val_pii} on '{table}.{col_name}' (non-PII domain code/reference).",
                0.0,
            )
    if alias_pii and val_pii and alias_pii == val_pii:
        return (
            False,
            f"Context-verified: '{table}.{col_name}' header and sampled values both match {val_pii}.",
            0.06,
        )
    if alias_pii:
        return (
            False,
            f"Context-matched via '{table}.{col_name}' domain semantics ({alias_pii}).",
            0.02,
        )
    if val_pii:
        return (
            False,
            f"Value-pattern {val_pii} accepted in '{table}.{col_name}' context.",
            0.0,
        )
    return False, None, 0.0


def classify_column(col: ColumnProfile) -> Dict[str, Any]:
    """Classify a profiled column into PII metadata and per-role masking strategies."""
    col_lower = col.name.lower()
    sources: List[str] = []
    embedded_types: Set[str] = set()
    pii_type: Optional[str] = None
    sensitivity_tag: str = TAG_PUBLIC
    confidence: float = 0.0
    note: Optional[str] = None

    # 1. Surrogate structural keys remain joinable & unmasked unless overridden
    if col_lower in STRUCTURAL_KEY_COLUMNS:
        return {
            "table": col.table,
            "column": col.name,
            "data_type": col.data_type,
            "nullable": col.nullable,
            "primary_key": col.primary_key,
            "pii_type": None,
            "sensitivity_tag": TAG_PUBLIC,
            "confidence": 1.0,
            "detection_sources": ["structural_key"],
            "embedded_pii_types": [],
            "strategies": {role: "raw" for role in ROLES},
            "sample_count": len(col.non_null_values),
            "null_ratio": col.null_ratio,
            "inspection_note": "Structural join/primary identifier",
        }

    # 2. Check alias dictionary
    alias_pii: Optional[str] = None
    if col_lower in COLUMN_ALIASES:
        pii_type, sensitivity_tag = COLUMN_ALIASES[col_lower]
        alias_pii = pii_type
        confidence = 0.92
        sources.append("column_alias")

    # 3. Inspect sample values (exact patterns + Luhn) with context-aware filtering
    val_pii, val_tag, val_conf, val_sources = _detect_from_values(col.non_null_values)
    suppressed, context_note, conf_adj = _evaluate_context(
        col.table, col.name, val_pii, alias_pii
    )
    if suppressed:
        sources.append("context_filter")
        val_pii = None
    elif val_pii:
        if pii_type is None:
            pii_type = val_pii
            sensitivity_tag = val_tag or TAG_PII_MEDIUM
            confidence = val_conf
        elif val_pii == pii_type:
            confidence = max(confidence, 0.98)
        sources.extend(val_sources)
        confidence = min(1.0, confidence + conf_adj)
    elif alias_pii:
        confidence = min(1.0, confidence + conf_adj)

    # 4. Inspect unstructured / JSON / free-text columns for embedded PII
    is_json, embedded_types = _scan_unstructured_samples(col.non_null_values)
    if pii_type in (PII_FREE_TEXT, PII_JSON) or embedded_types:
        if is_json:
            pii_type = PII_JSON
            sensitivity_tag = TAG_JSON_PII
            sources.append("json_scan")
            confidence = max(confidence, 0.95 if embedded_types else 0.75)
        elif pii_type == PII_FREE_TEXT or (pii_type is None and embedded_types):
            pii_type = PII_FREE_TEXT
            sensitivity_tag = TAG_FREE_TEXT_PII
            sources.append("free_text_scan")
            confidence = max(confidence, 0.93 if embedded_types else 0.75)

    # 5. Unknown / generic column inspection note (e.g., loan_applications.col_7)
    if pii_type is None:
        sample_preview = [str(v) for v in col.non_null_values[:3]]
        sources.append("sample_inspection")
        confidence = 0.9 if col.non_null_values else 0.5
        if col.non_null_values:
            distinct_vals = Counter(str(v) for v in col.non_null_values)
            note = (
                f"Inspected {len(col.non_null_values)} non-null samples "
                f"(top values: {', '.join(k for k, _ in distinct_vals.most_common(3))}); "
                "no PII patterns matched."
            )
        else:
            note = "Column contains only NULL/empty values in inspected rows; no PII detected."
        if sample_preview and not note:
            note = "No PII detected."

    # 6. Resolve role strategies
    if pii_type is None:
        strategies = {role: "raw" for role in ROLES}
    else:
        strategies = {
            role: ROLE_POLICY_MATRIX.get(role, {}).get(pii_type, "raw")
            for role in ROLES
        }

    return {
        "table": col.table,
        "column": col.name,
        "data_type": col.data_type,
        "nullable": col.nullable,
        "primary_key": col.primary_key,
        "pii_type": pii_type,
        "sensitivity_tag": sensitivity_tag,
        "confidence": round(confidence, 2),
        "detection_sources": sorted(set(sources)),
        "embedded_pii_types": sorted(embedded_types),
        "strategies": strategies,
        "sample_count": len(col.non_null_values),
        "null_ratio": col.null_ratio,
        "context_verified": not suppressed and pii_type is not None,
        "context_note": context_note or note,
        "inspection_note": note,
    }


def _discover_relationships(tables_out: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Identify relationships across tables and annotate linked sensitive entities."""
    rels: List[Dict[str, Any]] = []
    seen = set()

    for src_t, src_c, dst_t, dst_c, rel_type in _SCHEMA_RELATIONSHIPS:
        if src_t in tables_out and dst_t in tables_out:
            src_cols = tables_out[src_t]["columns"]
            dst_cols = tables_out[dst_t]["columns"]
            if src_c in src_cols and dst_c in dst_cols:
                key = (src_t, src_c, dst_t, dst_c)
                seen.add(key)
                rels.append({
                    "source_table": src_t,
                    "source_column": src_c,
                    "target_table": dst_t,
                    "target_column": dst_c,
                    "relationship_type": rel_type,
                })

    # Dynamic fallback: match any identically named *_id / *_no join keys across tables
    table_names = list(tables_out.keys())
    for i, t1 in enumerate(table_names):
        for t2 in table_names[i + 1 :]:
            cols1 = {c.lower(): c for c in tables_out[t1]["columns"]}
            cols2 = {c.lower(): c for c in tables_out[t2]["columns"]}
            for clow in cols1.keys() & cols2.keys():
                if clow.endswith("_id") or clow in ("account_no", "branch_code"):
                    c1, c2 = cols1[clow], cols2[clow]
                    if (t1, c1, t2, c2) not in seen and (t2, c2, t1, c1) not in seen:
                        seen.add((t1, c1, t2, c2))
                        rels.append({
                            "source_table": t1,
                            "source_column": c1,
                            "target_table": t2,
                            "target_column": c2,
                            "relationship_type": "inferred_join_key",
                        })
    return rels


def _compute_table_risk_score(
    table_entry: Dict[str, Any],
    related_sensitive_tables: List[str],
) -> tuple[float, str]:
    """Compute a 0-100 Privacy Risk Score and risk tier for a table."""
    cols = table_entry.get("columns", {})
    row_count = int(table_entry.get("row_count", 0) or 0)
    score = 0.0
    for c in cols.values():
        tag = c.get("sensitivity_tag", TAG_PUBLIC)
        if tag == TAG_PII_HIGH:
            score += 18.0
        elif tag in (TAG_FREE_TEXT_PII, TAG_JSON_PII):
            score += 14.0
        elif tag == TAG_PII_MEDIUM:
            score += 10.0
        elif tag == "FINANCIAL_CONFIDENTIAL":
            score += 8.0
    if row_count > 0 and score > 0:
        score += min(15.0, math.log10(row_count + 1) * 3.0)
    score += min(12.0, len(related_sensitive_tables) * 2.5)
    score = round(min(100.0, score), 1)
    if score >= 75:
        tier = "CRITICAL"
    elif score >= 50:
        tier = "HIGH"
    elif score >= 25:
        tier = "MEDIUM"
    else:
        tier = "LOW"
    return score, tier


def detect_schema_drift(
    previous_policy: Optional[Dict[str, Any]],
    current_policy: Dict[str, Any],
) -> Dict[str, Any]:
    """Compare previous and current policy snapshots to detect schema & PII drift."""
    if not previous_policy or "tables" not in previous_policy:
        return {
            "has_drift": False,
            "baseline": True,
            "added_tables": [],
            "removed_tables": [],
            "added_columns": [],
            "removed_columns": [],
            "classification_changes": [],
            "new_sensitive_columns_count": 0,
        }

    prev_tables = previous_policy.get("tables", {})
    curr_tables = current_policy.get("tables", {})

    added_tables = sorted(set(curr_tables.keys()) - set(prev_tables.keys()))
    removed_tables = sorted(set(prev_tables.keys()) - set(curr_tables.keys()))
    added_columns: List[Dict[str, Any]] = []
    removed_columns: List[Dict[str, Any]] = []
    classification_changes: List[Dict[str, Any]] = []

    for tname in sorted(curr_tables.keys()):
        curr_cols = curr_tables[tname].get("columns", {})
        if tname not in prev_tables:
            for cname, cmeta in curr_cols.items():
                added_columns.append({
                    "table": tname,
                    "column": cname,
                    "pii_type": cmeta.get("pii_type"),
                    "sensitivity_tag": cmeta.get("sensitivity_tag", TAG_PUBLIC),
                    "is_sensitive": cmeta.get("pii_type") is not None,
                })
            continue

        prev_cols = prev_tables[tname].get("columns", {})
        for cname in sorted(set(curr_cols.keys()) - set(prev_cols.keys())):
            cmeta = curr_cols[cname]
            added_columns.append({
                "table": tname,
                "column": cname,
                "pii_type": cmeta.get("pii_type"),
                "sensitivity_tag": cmeta.get("sensitivity_tag", TAG_PUBLIC),
                "is_sensitive": cmeta.get("pii_type") is not None,
            })
        for cname in sorted(set(prev_cols.keys()) - set(curr_cols.keys())):
            removed_columns.append({"table": tname, "column": cname})

        for cname in sorted(set(curr_cols.keys()) & set(prev_cols.keys())):
            old_c = prev_cols[cname]
            new_c = curr_cols[cname]
            if (
                old_c.get("sensitivity_tag") != new_c.get("sensitivity_tag")
                or old_c.get("pii_type") != new_c.get("pii_type")
            ):
                classification_changes.append({
                    "table": tname,
                    "column": cname,
                    "old_pii": old_c.get("pii_type"),
                    "new_pii": new_c.get("pii_type"),
                    "old_tag": old_c.get("sensitivity_tag"),
                    "new_tag": new_c.get("sensitivity_tag"),
                })

    new_sensitive_cnt = sum(1 for c in added_columns if c["is_sensitive"])
    has_drift = bool(
        added_tables or removed_tables or added_columns or removed_columns or classification_changes
    )
    return {
        "has_drift": has_drift,
        "baseline": False,
        "added_tables": added_tables,
        "removed_tables": removed_tables,
        "added_columns": added_columns,
        "removed_columns": removed_columns,
        "classification_changes": classification_changes,
        "new_sensitive_columns_count": new_sensitive_cnt,
    }


def build_policy(
    profiles: Dict[str, TableProfile],
    dialect: str,
) -> Dict[str, Any]:
    """Build a complete policy dictionary from profiled database tables."""
    tables_out: Dict[str, Any] = {}
    tag_counts: Counter[str] = Counter()
    pii_columns_total = 0

    for table_name, tprof in profiles.items():
        cols_out: Dict[str, Any] = {}
        for col_name, cprof in tprof.columns.items():
            entry = classify_column(cprof)
            cols_out[col_name] = entry
            tag_counts[entry["sensitivity_tag"]] += 1
            if entry["pii_type"] is not None:
                pii_columns_total += 1

        tables_out[table_name] = {
            "row_count": tprof.row_count,
            "columns": cols_out,
        }

    # Relationship-aware PII propagation & table Privacy Risk Scores
    relationships = _discover_relationships(tables_out)
    sensitive_tables = {
        t
        for t, tentry in tables_out.items()
        if any(c.get("pii_type") is not None for c in tentry["columns"].values())
    }
    risk_scores: List[float] = []
    high_risk_tables: List[Dict[str, Any]] = []

    for tname, tentry in tables_out.items():
        linked = set()
        for rel in relationships:
            if rel["source_table"] == tname and rel["target_table"] in sensitive_tables:
                linked.add(rel["target_table"])
                col_entry = tentry["columns"].get(rel["source_column"])
                if col_entry is not None:
                    col_entry.setdefault("linked_sensitive_tables", [])
                    if rel["target_table"] not in col_entry["linked_sensitive_tables"]:
                        col_entry["linked_sensitive_tables"].append(rel["target_table"])
            elif rel["target_table"] == tname and rel["source_table"] in sensitive_tables:
                linked.add(rel["source_table"])
                col_entry = tentry["columns"].get(rel["target_column"])
                if col_entry is not None:
                    col_entry.setdefault("linked_sensitive_tables", [])
                    if rel["source_table"] not in col_entry["linked_sensitive_tables"]:
                        col_entry["linked_sensitive_tables"].append(rel["source_table"])

        related_list = sorted(linked)
        risk_score, risk_tier = _compute_table_risk_score(tentry, related_list)
        tentry["related_sensitive_tables"] = related_list
        tentry["privacy_risk_score"] = risk_score
        tentry["risk_tier"] = risk_tier
        risk_scores.append(risk_score)
        if risk_tier in ("CRITICAL", "HIGH"):
            high_risk_tables.append({
                "table": tname,
                "privacy_risk_score": risk_score,
                "risk_tier": risk_tier,
                "row_count": tentry["row_count"],
            })

    high_risk_tables.sort(key=lambda x: x["privacy_risk_score"], reverse=True)
    overall_risk = round(sum(risk_scores) / len(risk_scores), 1) if risk_scores else 0.0

    return {
        "version": "1.1",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "dialect": dialect,
        "summary": {
            "table_count": len(tables_out),
            "pii_columns_detected": pii_columns_total,
            "tag_distribution": dict(tag_counts),
            "overall_risk_score": overall_risk,
            "relationship_count": len(relationships),
            "high_risk_tables": high_risk_tables,
        },
        "relationships": relationships,
        "roles": ROLE_POLICY_MATRIX,
        "tables": tables_out,
    }


def scan_and_build_policy(
    adapter: DatabaseAdapter,
    output_path: Optional[str | Path] = "policy.json",
    sample_size: int = 120,
) -> Dict[str, Any]:
    """Scan a database via `adapter`, classify columns, detect schema drift, and optionally save policy.json."""
    previous_policy: Optional[Dict[str, Any]] = None
    if output_path is not None:
        out = Path(output_path)
        if out.exists():
            try:
                previous_policy = load_policy(out)
            except Exception:
                previous_policy = None

    profiles = profile_database(adapter, sample_size=sample_size)
    policy = build_policy(profiles, dialect=adapter.dialect)
    policy["schema_drift"] = detect_schema_drift(previous_policy, policy)

    if output_path is not None:
        out = Path(output_path)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(policy, indent=2, ensure_ascii=False), encoding="utf-8")
    return policy


def load_policy(path: str | Path = "policy.json") -> Dict[str, Any]:
    """Load an existing policy.json file."""
    return json.loads(Path(path).read_text(encoding="utf-8"))
