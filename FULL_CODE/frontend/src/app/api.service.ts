import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable, tap } from 'rxjs';

export type StaffRole = 'Admin' | 'Support' | 'Analyst';
export type AuthRole = 'Customer' | StaffRole;

export interface DemoUser {
  username: string;
  display_name: string;
  role: StaffRole;
  email: string;
}

export interface AuthUser {
  username: string;
  display_name: string;
  role: AuthRole;
  email: string;
  customer_id?: string;
}

export interface BranchItem {
  branch_code: string;
  ifsc: string;
  branch_nm: string;
  city: string;
  state: string;
}

export interface AccountCreatePayload {
  username?: string | null;
  cust_nm: string;
  dob_dt: string;
  mob_no: string;
  addr_line1: string;
  city: string;
  state: string;
  pincode: string;
  home_branch: string;
  segment: string;
  risk_cat: string;
  gender: string;
  emailid: string;
  addr_line2: string;
  pita_nm: string;
  alt_mob: string;
  occupation: string;
  preferred_lang: string;
  existing_customer_id: string;
  pan_no: string;
  aadhaar_no: string;
  ovd_type: string;
  kyc_mode: string;
  is_nri: boolean;
  ssn: string;
  us_addr: string;
  us_city: string;
  us_state: string;
  us_zip: string;
  us_phone: string;
  residency_status: string;
  fatca_flag: string;
  tax_form: string;
  tin_country: string;
  acct_type: string;
  curr_bal: number;
  nominee_nm: string;
  nominee_rel: string;
  od_limit_inr: number | null;
  extra_info: string;
  issue_debit_card: boolean;
  card_network: string;
  db_target?: string | null;
}

export interface AccountCreateResponse {
  status: string;
  customer_id: string;
  account_no: string;
  ifsc: string;
  kyc_id: string;
  card_no: string | null;
  is_nri: boolean;
}

export interface SupportLookupResponse {
  customer_id: string;
  matched_by: string;
  masked_profile: {
    customer_id: string;
    cust_nm: string;
    mob_no: string;
    alt_mob: string | null;
    emailid: string | null;
    addr_line1: string;
    addr_line2: string | null;
    city: string;
    state: string;
    pincode: string;
    pan_no: string | null;
    aadhaar_no: string | null;
    kyc_status: string;
  };
}

export interface SupportUpdatePayload {
  customer_id: string;
  identifier_used: string;
  verified_by: string;
  verification_confirmed: boolean;
  mob_no?: string;
  alt_mob?: string;
  emailid?: string;
  addr_line1?: string;
  addr_line2?: string;
  city?: string;
  state?: string;
  pincode?: string;
  db_target?: string | null;
}

export interface CustomerPortfolioResponse {
  customer: Record<string, unknown> | null;
  accounts: Record<string, unknown>[];
  kyc: Record<string, unknown>[];
  cards: Record<string, unknown>[];
  international: Record<string, unknown> | null;
  transactions?: Record<string, unknown>[];
  loans?: Record<string, unknown>[];
  tickets?: Record<string, unknown>[];
}

export interface AuthResponse {
  status: string;
  user: AuthUser;
}

export interface ColumnPolicy {
  table: string;
  column: string;
  data_type: string;
  nullable: boolean;
  primary_key: boolean;
  pii_type: string | null;
  sensitivity_tag: string;
  confidence: number;
  detection_sources: string[];
  embedded_pii_types: string[];
  strategies: Record<string, string>;
  sample_count: number;
  null_ratio: number;
  context_verified?: boolean;
  context_note?: string | null;
  linked_sensitive_tables?: string[];
  inspection_note: string | null;
}

export interface SchemaDriftReport {
  has_drift: boolean;
  baseline: boolean;
  added_tables: string[];
  removed_tables: string[];
  added_columns: Array<{
    table: string;
    column: string;
    pii_type: string | null;
    sensitivity_tag: string;
    is_sensitive: boolean;
  }>;
  removed_columns: Array<{ table: string; column: string }>;
  classification_changes: Array<{
    table: string;
    column: string;
    old_pii: string | null;
    new_pii: string | null;
    old_tag: string;
    new_tag: string;
  }>;
  new_sensitive_columns_count: number;
}

export interface PolicySimulateResponse {
  table: string;
  column: string;
  role: StaffRole;
  current_strategy: string;
  simulated_strategy: string;
  samples: Array<{
    raw: unknown;
    current_masked: unknown;
    simulated_masked: unknown;
  }>;
}

export interface BreakGlassGrant {
  grant_id: string;
  username: string;
  role: string;
  customer_id: string;
  table_name: string;
  columns: string[];
  reason: string;
  duration_minutes: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'REVOKED' | 'EXPIRED';
  requested_at: string;
  approved_by: string | null;
  approved_at: string | null;
  expires_at: string | null;
  rejected_by: string | null;
  rejected_at: string | null;
  rejection_reason: string | null;
  revoked_by: string | null;
  revoked_at: string | null;
}

export interface PolicyResponse {
  version: string;
  generated_at: string;
  dialect: string;
  summary: {
    table_count: number;
    pii_columns_detected: number;
    tag_distribution: Record<string, number>;
    overall_risk_score?: number;
    relationship_count?: number;
    high_risk_tables?: Array<{
      table: string;
      privacy_risk_score: number;
      risk_tier: string;
      row_count: number;
    }>;
  };
  relationships?: Array<{
    source_table: string;
    source_column: string;
    target_table: string;
    target_column: string;
    relationship_type: string;
  }>;
  schema_drift?: SchemaDriftReport;
  roles: Record<string, Record<string, string>>;
  tables: Record<
    string,
    {
      row_count: number;
      privacy_risk_score?: number;
      risk_tier?: string;
      related_sensitive_tables?: string[];
      columns: Record<string, ColumnPolicy>;
    }
  >;
}

export interface QueryResponse {
  username: string;
  role: string;
  dialect: string;
  tables_accessed: string[];
  rewritten_sql: string;
  columns: string[];
  masked_columns: string[];
  row_count: number;
  rows: Record<string, unknown>[];
}

export interface AuditEntry {
  timestamp: string;
  username: string;
  role: string;
  dialect: string;
  raw_sql: string;
  rewritten_sql: string | null;
  tables_accessed: string[];
  masked_columns: string[];
  row_count: number;
  status: string;
  reason: string | null;
  execution_ms: number;
}

export interface BranchItem {
  branch_code: string;
  ifsc: string;
  branch_nm: string;
  city: string;
  state: string;
}

export interface AccountCreatePayload {
  cust_nm: string;
  dob_dt: string;
  mob_no: string;
  addr_line1: string;
  city: string;
  state: string;
  pincode: string;
  home_branch: string;
  segment: string;
  risk_cat: string;
  gender: string;
  emailid: string;
  addr_line2: string;
  pita_nm: string;
  alt_mob: string;
  occupation: string;
  preferred_lang: string;
  existing_customer_id: string;
  pan_no: string;
  aadhaar_no: string;
  ovd_type: string;
  kyc_mode: string;
  is_nri: boolean;
  ssn: string;
  us_addr: string;
  us_city: string;
  us_state: string;
  us_zip: string;
  us_phone: string;
  residency_status: string;
  fatca_flag: string;
  tax_form: string;
  tin_country: string;
  acct_type: string;
  curr_bal: number;
  nominee_nm: string;
  nominee_rel: string;
  od_limit_inr: number | null;
  extra_info: string;
  issue_debit_card: boolean;
  card_network: string;
  db_target?: string | null;
}

export interface AccountCreateResponse {
  status: string;
  customer_id: string;
  account_no: string;
  ifsc: string;
  kyc_id: string;
  card_no: string | null;
  is_nri: boolean;
}

export interface SupportLookupResponse {
  customer_id: string;
  matched_by: string;
  masked_profile: {
    customer_id: string;
    cust_nm: string;
    mob_no: string;
    alt_mob: string | null;
    emailid: string | null;
    addr_line1: string;
    addr_line2: string | null;
    city: string;
    state: string;
    pincode: string;
    pan_no: string | null;
    aadhaar_no: string | null;
    kyc_status: string;
  };
}

export interface SupportUpdatePayload {
  customer_id: string;
  identifier_used: string;
  verified_by: string;
  verification_confirmed: boolean;
  mob_no?: string;
  alt_mob?: string;
  emailid?: string;
  addr_line1?: string;
  addr_line2?: string;
  city?: string;
  state?: string;
  pincode?: string;
  db_target?: string | null;
}

export interface CustomerPortfolioResponse {
  customer: Record<string, unknown> | null;
  accounts: Record<string, unknown>[];
  kyc: Record<string, unknown>[];
  cards: Record<string, unknown>[];
  international: Record<string, unknown> | null;
  transactions?: Record<string, unknown>[];
  loans?: Record<string, unknown>[];
  tickets?: Record<string, unknown>[];
}

@Injectable({ providedIn: 'root' })
export class SaffronApiService {
  private readonly http = inject(HttpClient);
  private readonly envApiUrl =
    (import.meta as unknown as { env?: Record<string, string> })?.env?.['VITE_API_URL'] ||
    'https://saffron-mlrit-1.onrender.com';
  private readonly baseUrl =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
      ? 'http://127.0.0.1:8001'
      : this.envApiUrl;

  getHealth(): Observable<{ status: string; service: string }> {
    return this.http.get<{ status: string; service: string }>(`${this.baseUrl}/health`);
  }

  getUsers(): Observable<{ roles: StaffRole[]; users: DemoUser[] }> {
    return this.http.get<{ roles: StaffRole[]; users: DemoUser[] }>(`${this.baseUrl}/users`);
  }

  private authHeaders(): HttpHeaders {
    let headers = new HttpHeaders();
    try {
      const token = sessionStorage.getItem('saffron_auth_token');
      if (token) {
        headers = headers.set('Authorization', `Bearer ${token}`);
      }
    } catch {
      // ignore storage errors
    }
    return headers;
  }

  private storeToken(res: AuthResponse & { token?: string }): void {
    try {
      if (res?.token) {
        sessionStorage.setItem('saffron_auth_token', res.token);
      }
    } catch {
      // ignore storage errors
    }
  }

  login(username: string, password: string): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse & { token?: string }>(`${this.baseUrl}/auth/login`, { username, password })
      .pipe(tap((res) => this.storeToken(res)));
  }

  register(payload: {
    username: string;
    display_name: string;
    role: AuthRole;
    email: string;
    password: string;
    customer_id?: string;
  }): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse & { token?: string }>(`${this.baseUrl}/auth/register`, {
        ...payload,
        customer_id: payload.customer_id || '',
      })
      .pipe(tap((res) => this.storeToken(res)));
  }

  getBranches(dbTarget?: string): Observable<{ count: number; branches: BranchItem[] }> {
    let params = new HttpParams();
    if (dbTarget?.trim()) {
      params = params.set('db_target', dbTarget.trim());
    }
    return this.http.get<{ count: number; branches: BranchItem[] }>(`${this.baseUrl}/branches`, { params });
  }

  createCustomerAccount(payload: AccountCreatePayload): Observable<AccountCreateResponse> {
    return this.http.post<AccountCreateResponse>(`${this.baseUrl}/customers/accounts`, payload);
  }

  getCustomerSummary(customerId: string, dbTarget?: string): Observable<CustomerPortfolioResponse> {
    let params = new HttpParams();
    if (dbTarget?.trim()) {
      params = params.set('db_target', dbTarget.trim());
    }
    return this.http.get<CustomerPortfolioResponse>(
      `${this.baseUrl}/customers/${encodeURIComponent(customerId.trim())}/summary`,
      { params },
    );
  }

  supportLookupCustomer(identifier: string, dbTarget?: string): Observable<SupportLookupResponse> {
    let params = new HttpParams().set('identifier', identifier.trim());
    if (dbTarget?.trim()) {
      params = params.set('db_target', dbTarget.trim());
    }
    return this.http.get<SupportLookupResponse>(`${this.baseUrl}/support/customers/lookup`, { params });
  }

  supportUpdateCustomer(payload: SupportUpdatePayload): Observable<{ status: string; customer_id: string; updated_fields: string[]; csv_updated: boolean }> {
    return this.http.post<{ status: string; customer_id: string; updated_fields: string[]; csv_updated: boolean }>(
      `${this.baseUrl}/support/customers/update`,
      payload,
    );
  }

  getPolicy(dbTarget?: string): Observable<PolicyResponse> {
    let params = new HttpParams();
    if (dbTarget?.trim()) {
      params = params.set('db_target', dbTarget.trim());
    }
    return this.http.get<PolicyResponse>(`${this.baseUrl}/policy`, { params });
  }

  scanDatabase(dbTarget?: string, sampleSize = 120): Observable<{ status: string; summary: PolicyResponse['summary']; dialect: string }> {
    return this.http.post<{ status: string; summary: PolicyResponse['summary']; dialect: string }>(
      `${this.baseUrl}/scan`,
      {
        db_target: dbTarget?.trim() || null,
        sample_size: sampleSize,
        output_path: 'policy.json',
      },
      { headers: this.authHeaders() },
    );
  }

  overridePolicy(table: string, column: string, strategies: Record<string, string>): Observable<{ status: string; column: ColumnPolicy }> {
    return this.http.post<{ status: string; column: ColumnPolicy }>(
      `${this.baseUrl}/policy/override`,
      {
        table,
        column,
        strategies,
      },
      { headers: this.authHeaders() },
    );
  }

  executeQuery(
    sql: string,
    role: StaffRole,
    dbTarget?: string,
    limit = 100,
    username?: string | null,
  ): Observable<QueryResponse> {
    return this.http.post<QueryResponse>(
      `${this.baseUrl}/query`,
      {
        sql,
        role,
        username: username || null,
        db_target: dbTarget?.trim() || null,
        limit,
      },
      { headers: this.authHeaders() },
    );
  }

  getAudit(limit = 100): Observable<{ count: number; entries: AuditEntry[] }> {
    return this.http.get<{ count: number; entries: AuditEntry[] }>(`${this.baseUrl}/audit`, {
      params: new HttpParams().set('limit', String(limit)),
    });
  }

  getSchemaDrift(dbTarget?: string): Observable<SchemaDriftReport> {
    let params = new HttpParams();
    if (dbTarget?.trim()) {
      params = params.set('db_target', dbTarget.trim());
    }
    return this.http.get<SchemaDriftReport>(`${this.baseUrl}/schema-drift`, { params });
  }

  simulatePolicy(
    table: string,
    column: string,
    role: StaffRole,
    strategy: string,
    dbTarget?: string,
  ): Observable<PolicySimulateResponse> {
    return this.http.post<PolicySimulateResponse>(
      `${this.baseUrl}/policy/simulate`,
      {
        table,
        column,
        role,
        strategy,
        db_target: dbTarget?.trim() || null,
        limit: 5,
      },
      { headers: this.authHeaders() },
    );
  }

  listBreakGlass(): Observable<{ count: number; grants: BreakGlassGrant[] }> {
    return this.http.get<{ count: number; grants: BreakGlassGrant[] }>(
      `${this.baseUrl}/break-glass`,
      { headers: this.authHeaders() },
    );
  }

  requestBreakGlass(
    customerId: string,
    tableName: string,
    columns: string[],
    reason: string,
    durationMinutes = 15,
  ): Observable<{ status: string; grant: BreakGlassGrant }> {
    return this.http.post<{ status: string; grant: BreakGlassGrant }>(
      `${this.baseUrl}/break-glass/request`,
      {
        customer_id: customerId.trim(),
        table_name: tableName.trim(),
        columns,
        reason: reason.trim(),
        duration_minutes: durationMinutes,
      },
      { headers: this.authHeaders() },
    );
  }

  approveBreakGlass(grantId: string): Observable<{ status: string; grant: BreakGlassGrant }> {
    return this.http.post<{ status: string; grant: BreakGlassGrant }>(
      `${this.baseUrl}/break-glass/${encodeURIComponent(grantId)}/approve`,
      {},
      { headers: this.authHeaders() },
    );
  }

  rejectBreakGlass(
    grantId: string,
    rejectionReason?: string,
  ): Observable<{ status: string; grant: BreakGlassGrant }> {
    return this.http.post<{ status: string; grant: BreakGlassGrant }>(
      `${this.baseUrl}/break-glass/${encodeURIComponent(grantId)}/reject`,
      { rejection_reason: rejectionReason || null },
      { headers: this.authHeaders() },
    );
  }

  revokeBreakGlass(grantId: string): Observable<{ status: string; grant: BreakGlassGrant }> {
    return this.http.post<{ status: string; grant: BreakGlassGrant }>(
      `${this.baseUrl}/break-glass/${encodeURIComponent(grantId)}/revoke`,
      {},
      { headers: this.authHeaders() },
    );
  }
}
