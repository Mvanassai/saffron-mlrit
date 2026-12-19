import { Component, Input, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  AuditEntry,
  BreakGlassGrant,
  ColumnPolicy,
  PolicyResponse,
  PolicySimulateResponse,
  QueryResponse,
  SaffronApiService,
  SchemaDriftReport,
  StaffRole,
} from '../../api.service';

const ADMIN_PRESETS = [
  {
    label: 'Customers PII & Contacts (Raw Admin View)',
    sql: 'SELECT customer_id, cust_nm, pita_nm, dob_dt, mob_no, alt_mob, emailid, pincode FROM customers LIMIT 10',
  },
  {
    label: 'Cards (Uppercase Identifiers + Luhn)',
    sql: 'SELECT CARD_REF, CUSTOMER_ID, CARD_NO, NAME_ON_CARD, CREDIT_LIMIT, OUTSTANDING_AMT FROM cards LIMIT 10',
  },
  {
    label: 'KYC Records (PAN, Aadhaar, JSON kyc_meta)',
    sql: 'SELECT kyc_id, customer_id, pan_no, aadhaar_no, kyc_status, kyc_meta FROM kyc_records LIMIT 10',
  },
  {
    label: 'Loan Applications (Sparse col_7 PAN)',
    sql: 'SELECT app_id, customer_id, loan_type, amt_requested_inr, declared_income_inr, employer_nm, credit_score, col_7, remarks FROM loan_applications LIMIT 10',
  },
  {
    label: 'SQL Guard Test: Blocked Mutation (UPDATE)',
    sql: "UPDATE customers SET mob_no = '0000000000' WHERE customer_id = 'CIF-007IS5OP'",
  },
];

@Component({
  selector: 'app-admin-module',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="module-wrap">
      <div class="module-banner admin-banner">
        <div>
          <span class="mod-badge">ADMIN MODULE</span>
          <h2>PII Governance, Scanner &amp; Compliance Control</h2>
          <p>
            Full raw visibility for authorized audits, automated PII schema scanning, per-role policy overrides, and
            append-only audit trail monitoring.
          </p>
        </div>
        <div class="mod-actions">
          <div class="backend-chips">
            @for (b of dbBackends; track b.label) {
              <button
                type="button"
                class="chip-btn"
                [class.active]="dbTarget === b.target"
                (click)="dbTarget = b.target"
              >
                {{ b.label }}
              </button>
            }
          </div>
          <button type="button" class="btn primary" (click)="runScan()" [disabled]="scanning()">
            {{ scanning() ? 'Scanning Database...' : 'Scan DB & Refresh Policy' }}
          </button>
        </div>
      </div>

      @if (bannerMessage(); as msg) {
        <div class="banner" [class.success]="msg.type === 'success'" [class.error]="msg.type === 'error'">
          <span>{{ msg.text }}</span>
          <button type="button" class="close-btn" (click)="bannerMessage.set(null)">&times;</button>
        </div>
      }

      @if (policy(); as pol) {
        <div class="metrics-row">
          <div class="metric-box">
            <span>Backend Dialect</span>
            <strong>{{ pol.dialect.toUpperCase() }}</strong>
          </div>
          <div class="metric-box">
            <span>Tables Profiled</span>
            <strong>{{ pol.summary.table_count }}</strong>
          </div>
          <div class="metric-box">
            <span>PII / Sensitive Columns</span>
            <strong>{{ pol.summary.pii_columns_detected }}</strong>
          </div>
          <div class="metric-box">
            <span>Privacy Risk Score</span>
            <strong>{{ pol.summary.overall_risk_score ?? 0 }} / 100</strong>
          </div>
          <div class="metric-box">
            <span>Entity Relationships</span>
            <strong>{{ pol.summary.relationship_count ?? 0 }}</strong>
          </div>
          <div class="metric-box">
            <span>Admin Access Mode</span>
            <strong class="accent">RAW (Unmasked)</strong>
          </div>
        </div>
      }

      <nav class="sub-tabs">
        <button type="button" [class.active]="subTab() === 'catalog'" (click)="subTab.set('catalog')">
          PII Scanner &amp; Policy Overrides
        </button>
        <button type="button" [class.active]="subTab() === 'governance'" (click)="subTab.set('governance'); loadGovernance()">
          Risk, Drift, Simulator &amp; Break-Glass
        </button>
        <button type="button" [class.active]="subTab() === 'query'" (click)="subTab.set('query')">
          Admin Raw Query Console
        </button>
        <button type="button" [class.active]="subTab() === 'audit'" (click)="subTab.set('audit'); loadAudit()">
          Compliance Audit Trail
        </button>
      </nav>

      <!-- SUBTAB 1: PII CATALOG & POLICY OVERRIDES -->
      @if (subTab() === 'catalog') {
        <div class="panel">
          <div class="panel-head">
            <div>
              <h3>Automated PII Classification Catalog (policy.json)</h3>
              <p class="muted">Override any column's masking strategy for Admin, Support, or Analyst.</p>
            </div>
            <label class="ctrl-field">
              <span>Filter by Table</span>
              <select [ngModel]="selectedTableFilter()" (ngModelChange)="selectedTableFilter.set($event)">
                <option value="ALL">All Tables ({{ tableNames().length }})</option>
                @for (t of tableNames(); track t) {
                  <option [value]="t">{{ t }}</option>
                }
              </select>
            </label>
          </div>

          <div class="table-wrap tall">
            <table>
              <thead>
                <tr>
                  <th>Table</th>
                  <th>Column</th>
                  <th>Type</th>
                  <th>Sensitivity Tag</th>
                  <th>PII Type</th>
                  <th>Conf</th>
                  <th>Admin</th>
                  <th>Support</th>
                  <th>Analyst</th>
                  <th>Signals</th>
                  <th>Note / Embedded PII</th>
                </tr>
              </thead>
              <tbody>
                @for (c of catalogRows(); track c.table + '.' + c.column) {
                  <tr>
                    <td>{{ c.table }}</td>
                    <td class="mono">{{ c.column }}</td>
                    <td class="mono">{{ c.data_type }}</td>
                    <td><span class="tag-badge" [attr.data-tag]="c.sensitivity_tag">{{ c.sensitivity_tag }}</span></td>
                    <td>{{ c.pii_type || '-' }}</td>
                    <td>{{ c.confidence }}</td>
                    <td>
                      <select [ngModel]="c.strategies['Admin']" (ngModelChange)="updateStrategy(c, 'Admin', $event)">
                        @for (s of strategies; track s) {
                          <option [value]="s">{{ s }}</option>
                        }
                      </select>
                    </td>
                    <td>
                      <select [ngModel]="c.strategies['Support']" (ngModelChange)="updateStrategy(c, 'Support', $event)">
                        @for (s of strategies; track s) {
                          <option [value]="s">{{ s }}</option>
                        }
                      </select>
                    </td>
                    <td>
                      <select [ngModel]="c.strategies['Analyst']" (ngModelChange)="updateStrategy(c, 'Analyst', $event)">
                        @for (s of strategies; track s) {
                          <option [value]="s">{{ s }}</option>
                        }
                      </select>
                    </td>
                    <td class="small">{{ c.detection_sources.join(', ') }}</td>
                    <td class="small">
                      {{ c.inspection_note || (c.embedded_pii_types.length ? 'Embedded: ' + c.embedded_pii_types.join(', ') : '') }}
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      }

      <!-- SUBTAB 2: ADMIN RAW QUERY CONSOLE -->
      @if (subTab() === 'query') {
        <div class="panel">
          <div class="panel-head">
            <div>
              <h3>Admin Read-Only Query Console (Full Unmasked View)</h3>
              <p class="muted">Executes SELECT queries as role <strong>Admin</strong>; write/DDL statements are still blocked by AST guard.</p>
            </div>
            <label class="ctrl-field">
              <span>Preset Query</span>
              <select [ngModel]="selectedPreset()" (ngModelChange)="onPresetChange($event)">
                @for (p of presets; track p.label) {
                  <option [value]="p.label">{{ p.label }}</option>
                }
              </select>
            </label>
          </div>

          <textarea class="sql-editor" rows="3" [ngModel]="sqlText()" (ngModelChange)="sqlText.set($event)"></textarea>

          <div class="action-row">
            <button type="button" class="btn primary" (click)="executeQuery()" [disabled]="queryLoading()">
              {{ queryLoading() ? 'Executing...' : 'Execute Admin Query' }}
            </button>
            @if (queryResult()) {
              <button type="button" class="btn ghost" (click)="showAst.set(!showAst())">
                {{ showAst() ? 'Hide AST SQL' : 'Show AST SQL' }}
              </button>
            }
          </div>

          @if (queryError(); as err) {
            <div class="banner error"><span><strong>Blocked by SQL Guard / Error:</strong> {{ err }}</span></div>
          }

          @if (queryResult(); as res) {
            <div class="query-meta">
              <span><strong>Role:</strong> {{ res.role }}</span>
              <span><strong>Tables:</strong> {{ res.tables_accessed.join(', ') }}</span>
              <span><strong>Rows:</strong> {{ res.row_count }}</span>
              @if (latencyMs() !== null) {
                <span><strong>Latency:</strong> {{ latencyMs() }} ms</span>
              }
            </div>
            @if (showAst()) {
              <pre class="code-box">{{ res.rewritten_sql }}</pre>
            }
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    @for (col of res.columns; track col) {
                      <th>{{ col }}</th>
                    }
                  </tr>
                </thead>
                <tbody>
                  @for (row of res.rows; track $index) {
                    <tr>
                      @for (col of res.columns; track col) {
                        <td [class.null-cell]="row[col] === null">{{ formatCell(row[col]) }}</td>
                      }
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </div>
      }

      <!-- SUBTAB 3: AUDIT TRAIL -->
      @if (subTab() === 'audit') {
        <div class="panel">
          <div class="panel-head">
            <div>
              <h3>Security &amp; Compliance Audit Trail (audit_log.jsonl)</h3>
              <p class="muted">Tracks every query execution and blocked mutation across Admin, Support, and Analyst.</p>
            </div>
            <button type="button" class="btn secondary" (click)="loadAudit()" [disabled]="auditLoading()">
              {{ auditLoading() ? 'Refreshing...' : 'Refresh Logs' }}
            </button>
          </div>

          @if (auditEntries().length === 0) {
            <p class="muted">No audit log events recorded yet.</p>
          } @else {
            <div class="table-wrap tall">
              <table>
                <thead>
                  <tr>
                    <th>Timestamp</th>
                    <th>Status</th>
                    <th>User</th>
                    <th>Role</th>
                    <th>Dialect</th>
                    <th>Tables</th>
                    <th>Masked Columns</th>
                    <th>Rows</th>
                    <th>Latency</th>
                    <th>SQL / Block Reason</th>
                  </tr>
                </thead>
                <tbody>
                  @for (e of auditEntries(); track $index) {
                    <tr>
                      <td class="small mono">{{ e.timestamp }}</td>
                      <td><span class="status-badge" [attr.data-status]="e.status">{{ e.status }}</span></td>
                      <td>{{ e.username }}</td>
                      <td>{{ e.role }}</td>
                      <td>{{ e.dialect }}</td>
                      <td class="small">{{ e.tables_accessed.join(', ') }}</td>
                      <td class="small">{{ e.masked_columns.join(', ') || '-' }}</td>
                      <td>{{ e.row_count }}</td>
                      <td>{{ e.execution_ms }} ms</td>
                      <td class="small mono">{{ e.reason || e.raw_sql }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </div>
      }

      <!-- SUBTAB 4: RISK, DRIFT, SIMULATOR & BREAK-GLASS -->
      @if (subTab() === 'governance') {
        <div class="gov-grid">
          <div class="panel">
            <h3>Privacy Risk Score by Table &amp; Related Sensitive Entities</h3>
            <p class="muted">Helps administrators identify high-risk tables and cross-table PII links.</p>
            @if (policy(); as pol) {
              <div class="table-wrap" style="margin-top: 12px;">
                <table>
                  <thead>
                    <tr>
                      <th>Table</th>
                      <th>Rows</th>
                      <th>Risk Score</th>
                      <th>Tier</th>
                      <th>Linked Sensitive Tables</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (tname of tableNames(); track tname) {
                      <tr>
                        <td class="mono"><strong>{{ tname }}</strong></td>
                        <td>{{ pol.tables[tname].row_count }}</td>
                        <td><strong>{{ pol.tables[tname].privacy_risk_score ?? 0 }} / 100</strong></td>
                        <td>
                          <span class="tag-pill" [attr.data-tag]="pol.tables[tname].risk_tier === 'CRITICAL' || pol.tables[tname].risk_tier === 'HIGH' ? 'PII_HIGH' : 'PII_MEDIUM'">
                            {{ pol.tables[tname].risk_tier ?? 'LOW' }}
                          </span>
                        </td>
                        <td class="small">{{ (pol.tables[tname].related_sensitive_tables || []).join(', ') || '-' }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          </div>

          <div class="panel">
            <h3>Schema Drift Detection</h3>
            <p class="muted">Compares current scan against previous policy snapshot to catch newly introduced sensitive columns.</p>
            @if (schemaDrift(); as drift) {
              <div class="drift-summary">
                <span><strong>Status:</strong> {{ drift.has_drift ? 'Drift Detected' : 'No Drift' }}</span>
                <span><strong>New Sensitive Columns:</strong> {{ drift.new_sensitive_columns_count }}</span>
                <span><strong>Added Tables:</strong> {{ drift.added_tables.length }}</span>
                <span><strong>Classification Changes:</strong> {{ drift.classification_changes.length }}</span>
              </div>
              @if (drift.added_columns.length > 0) {
                <div class="table-wrap" style="margin-top: 10px;">
                  <table>
                    <thead><tr><th>Table</th><th>New Column</th><th>PII Type</th><th>Tag</th></tr></thead>
                    <tbody>
                      @for (c of drift.added_columns; track c.table + c.column) {
                        <tr>
                          <td class="mono">{{ c.table }}</td>
                          <td class="mono"><strong>{{ c.column }}</strong></td>
                          <td>{{ c.pii_type || '-' }}</td>
                          <td><span class="tag-pill" [attr.data-tag]="c.sensitivity_tag">{{ c.sensitivity_tag }}</span></td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              }
            }
          </div>

          <div class="panel">
            <h3>Masking Policy Simulator</h3>
            <p class="muted">Preview how a candidate masking strategy transforms live rows before applying it to policy.json.</p>
            <div class="sim-controls">
              <label class="ctrl-field">
                <span>Table</span>
                <select [ngModel]="simTable()" (ngModelChange)="onSimTableChange($event)">
                  @for (t of tableNames(); track t) {
                    <option [value]="t">{{ t }}</option>
                  }
                </select>
              </label>
              <label class="ctrl-field">
                <span>Column</span>
                <select [ngModel]="simColumn()" (ngModelChange)="simColumn.set($event)">
                  @for (c of simColumns(); track c) {
                    <option [value]="c">{{ c }}</option>
                  }
                </select>
              </label>
              <label class="ctrl-field">
                <span>Role</span>
                <select [ngModel]="simRole()" (ngModelChange)="simRole.set($event)">
                  <option value="Support">Support</option>
                  <option value="Analyst">Analyst</option>
                </select>
              </label>
              <label class="ctrl-field">
                <span>Simulated Strategy</span>
                <select [ngModel]="simStrategy()" (ngModelChange)="simStrategy.set($event)">
                  @for (s of strategies; track s) {
                    <option [value]="s">{{ s }}</option>
                  }
                </select>
              </label>
              <button type="button" class="btn primary" (click)="runSimulation()" [disabled]="simLoading()">
                {{ simLoading() ? 'Simulating...' : 'Preview Masking' }}
              </button>
            </div>
            @if (simResult(); as sim) {
              <div class="table-wrap" style="margin-top: 12px;">
                <table>
                  <thead>
                    <tr>
                      <th>Raw Value</th>
                      <th>Current ({{ sim.current_strategy }})</th>
                      <th>Simulated ({{ sim.simulated_strategy }})</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (s of sim.samples; track $index) {
                      <tr>
                        <td class="mono small">{{ formatCell(s.raw) }}</td>
                        <td class="mono small">{{ formatCell(s.current_masked) }}</td>
                        <td class="mono small"><strong>{{ formatCell(s.simulated_masked) }}</strong></td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          </div>

          <div class="panel">
            <h3>Break-Glass Access Approvals</h3>
            <p class="muted">Approve or revoke temporary, justified unmasked access requests with full audit logging.</p>
            @if (breakGlassGrants().length === 0) {
              <p class="muted" style="margin-top: 10px;">No Break-Glass requests recorded yet.</p>
            } @else {
              <div class="table-wrap" style="margin-top: 10px;">
                <table>
                  <thead>
                    <tr>
                      <th>Grant ID</th>
                      <th>User</th>
                      <th>Customer ID</th>
                      <th>Table &amp; Columns</th>
                      <th>Justification</th>
                      <th>Duration</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (g of breakGlassGrants(); track g.grant_id) {
                      <tr>
                        <td class="mono">{{ g.grant_id }}</td>
                        <td>{{ g.username }} ({{ g.role }})</td>
                        <td class="mono"><strong>{{ g.customer_id }}</strong></td>
                        <td class="small mono">{{ g.table_name }}: {{ g.columns.join(', ') }}</td>
                        <td class="small">{{ g.reason }}</td>
                        <td>{{ g.duration_minutes }}m</td>
                        <td><span class="status-badge" [attr.data-status]="g.status">{{ g.status }}</span></td>
                        <td>
                          @if (g.status === 'PENDING') {
                            <button type="button" class="btn primary btn-xs" (click)="approveBreakGlass(g.grant_id)">Approve</button>
                            <button type="button" class="btn ghost btn-xs" (click)="rejectBreakGlass(g.grant_id)">Reject</button>
                          }
                          @if (g.status === 'APPROVED') {
                            <button type="button" class="btn ghost btn-xs" (click)="revokeBreakGlass(g.grant_id)">Revoke</button>
                          }
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          </div>
        </div>
      }
    </div>
  `,
  styles: [`
    .module-banner {
      display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 16px;
      padding: 20px 24px; border-radius: 16px; margin-bottom: 18px;
      background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%); color: #f8fafc;
    }
    .mod-badge {
      display: inline-block; font-size: 0.7rem; font-weight: 700; letter-spacing: 0.08em;
      padding: 3px 10px; border-radius: 999px; background: rgba(56, 189, 248, 0.2); color: #7dd3fc; margin-bottom: 6px;
    }
    .module-banner h2 { margin: 0 0 4px; font-size: 1.25rem; }
    .module-banner p { margin: 0; font-size: 0.85rem; color: #cbd5e1; max-width: 650px; }
    .mod-actions { display: flex; flex-direction: column; align-items: flex-end; gap: 10px; }
    .backend-chips { display: flex; flex-wrap: wrap; gap: 6px; }
    .chip-btn {
      border: 1px solid rgba(255,255,255,0.2); background: rgba(255,255,255,0.08); color: #e2e8f0;
      border-radius: 999px; padding: 5px 12px; font-size: 0.75rem; font-weight: 600; cursor: pointer;
    }
    .chip-btn.active { background: #38bdf8; color: #0f172a; border-color: #38bdf8; }
    .metrics-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; margin-bottom: 16px; }
    .metric-box { background: #ffffff; border: 1px solid #e5e7eb; border-radius: 14px; padding: 14px 18px; display: flex; flex-direction: column; }
    .metric-box span { font-size: 0.76rem; color: #6b7280; }
    .metric-box strong { font-size: 1.35rem; margin-top: 4px; color: #111827; }
    .metric-box strong.accent { color: #0284c7; }
    .sub-tabs { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 16px; }
    .sub-tabs button {
      background: #ffffff; color: #4b5563; border: 1px solid #d1d5db; border-radius: 999px;
      padding: 8px 16px; font-size: 0.84rem; font-weight: 600; cursor: pointer;
    }
    .sub-tabs button.active { background: #0f172a; color: #ffffff; border-color: #0f172a; }
    .panel { background: #ffffff; border: 1px solid #e5e7eb; border-radius: 16px; padding: 20px; }
    .panel-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 14px; }
    .panel-head h3 { margin: 0 0 4px; font-size: 1.05rem; }
    .muted { margin: 0; font-size: 0.83rem; color: #6b7280; }
    .ctrl-field { display: flex; flex-direction: column; gap: 4px; font-size: 0.75rem; color: #6b7280; }
    select, textarea { background: #f9fafb; color: #111827; border: 1px solid #d1d5db; border-radius: 10px; padding: 7px 10px; font-size: 0.84rem; }
    .sql-editor { width: 100%; box-sizing: border-box; font-family: monospace; margin-bottom: 10px; }
    .action-row { display: flex; gap: 10px; margin-bottom: 12px; }
    .btn { border: none; border-radius: 999px; padding: 9px 18px; font-size: 0.84rem; font-weight: 600; cursor: pointer; }
    .btn.primary { background: #0284c7; color: #ffffff; }
    .btn.secondary { background: #0f172a; color: #ffffff; }
    .btn.ghost { background: #f3f4f6; color: #111827; border: 1px solid #d1d5db; }
    .banner { display: flex; justify-content: space-between; align-items: center; padding: 10px 14px; border-radius: 10px; margin-bottom: 14px; font-size: 0.86rem; }
    .banner.success { background: #ecfdf5; border: 1px solid #a7f3d0; color: #065f46; }
    .banner.error { background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; }
    .close-btn { background: transparent; border: none; font-size: 1.2rem; cursor: pointer; color: inherit; }
    .query-meta { display: flex; flex-wrap: wrap; gap: 16px; padding: 10px 14px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; font-size: 0.83rem; margin-bottom: 12px; }
    .code-box { background: #0f172a; color: #7dd3fc; padding: 12px; border-radius: 10px; overflow-x: auto; font-size: 0.8rem; margin-bottom: 12px; }
    .table-wrap { overflow-x: auto; border: 1px solid #e5e7eb; border-radius: 12px; }
    .table-wrap.tall { max-height: 520px; overflow-y: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 0.83rem; }
    th, td { text-align: left; padding: 9px 12px; border-bottom: 1px solid #f1f5f9; white-space: nowrap; }
    thead th { position: sticky; top: 0; background: #f8fafc; color: #374151; font-weight: 600; z-index: 1; }
    .mono { font-family: monospace; }
    .small { font-size: 0.77rem; color: #6b7280; max-width: 340px; overflow: hidden; text-overflow: ellipsis; }
    .null-cell { color: #9ca3af; font-style: italic; }
    .tag-badge, .status-badge { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 0.73rem; font-weight: 600; background: #f1f5f9; color: #334155; }
    .tag-badge[data-tag='PII_HIGH'], .status-badge[data-status='BLOCKED'] { background: #fee2e2; color: #b91c1c; }
    .tag-badge[data-tag='PII_MEDIUM'] { background: #fef3c7; color: #b45309; }
    .tag-badge[data-tag='FINANCIAL_CONFIDENTIAL'] { background: #dbeafe; color: #1d4ed8; }
    .status-badge[data-status='ALLOWED'], .status-badge[data-status='APPROVED'] { background: #d1fae5; color: #047857; }
    .status-badge[data-status='REVOKED'], .status-badge[data-status='EXPIRED'], .status-badge[data-status='REJECTED'] { background: #fee2e2; color: #b91c1c; }
    .status-badge[data-status='PENDING'] { background: #fef3c7; color: #b45309; }
    .tag-pill { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 0.73rem; font-weight: 600; background: #f1f5f9; color: #334155; }
    .tag-pill[data-tag='PII_HIGH'] { background: #fee2e2; color: #b91c1c; }
    .tag-pill[data-tag='PII_MEDIUM'] { background: #fef3c7; color: #b45309; }
    .gov-grid { display: flex; flex-direction: column; gap: 16px; }
    .drift-summary { display: flex; flex-wrap: wrap; gap: 16px; margin-top: 10px; padding: 10px 12px; background: #f8fafc; border-radius: 10px; font-size: 0.83rem; }
    .sim-controls { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 10px; margin-top: 12px; }
    .btn-xs { padding: 4px 10px; font-size: 0.74rem; margin-right: 4px; }
  `],
})
export class AdminModuleComponent implements OnInit {
  private readonly api = inject(SaffronApiService);

  @Input() dbTarget = 'sql/sqlite/saffron_bank.db';
  @Input() username = 'admin_anita';

  readonly strategies = ['raw', 'partial', 'redact', 'hash', 'range_band', 'scrub_partial', 'scrub_redact'];
  readonly presets = ADMIN_PRESETS;
  readonly dbBackends = [
    { label: 'SQLite', target: 'sql/sqlite/saffron_bank.db' },
    { label: 'PostgreSQL', target: 'postgresql://postgres:Vanassai%40125@127.0.0.1:5432/saffron_bank' },
    { label: 'MySQL (Workbench)', target: 'mysql://root:Vanassai%40125@127.0.0.1:3306/saffron_bank' },
  ];

  subTab = signal<'catalog' | 'governance' | 'query' | 'audit'>('catalog');
  scanning = signal<boolean>(false);
  bannerMessage = signal<{ type: 'success' | 'error'; text: string } | null>(null);

  policy = signal<PolicyResponse | null>(null);
  selectedTableFilter = signal<string>('ALL');

  tableNames = computed<string[]>(() => {
    const pol = this.policy();
    return pol ? Object.keys(pol.tables).sort() : [];
  });

  catalogRows = computed<ColumnPolicy[]>(() => {
    const pol = this.policy();
    if (!pol) return [];
    const filter = this.selectedTableFilter();
    const out: ColumnPolicy[] = [];
    for (const [tname, tinfo] of Object.entries(pol.tables)) {
      if (filter !== 'ALL' && tname !== filter) continue;
      for (const col of Object.values(tinfo.columns)) {
        out.push(col);
      }
    }
    return out;
  });

  selectedPreset = signal<string>(ADMIN_PRESETS[0].label);
  sqlText = signal<string>(ADMIN_PRESETS[0].sql);
  queryLoading = signal<boolean>(false);
  queryResult = signal<QueryResponse | null>(null);
  queryError = signal<string | null>(null);
  latencyMs = signal<number | null>(null);
  showAst = signal<boolean>(false);

  auditEntries = signal<AuditEntry[]>([]);
  auditLoading = signal<boolean>(false);

  schemaDrift = signal<SchemaDriftReport | null>(null);
  breakGlassGrants = signal<BreakGlassGrant[]>([]);
  simTable = signal<string>('customers');
  simColumn = signal<string>('mob_no');
  simRole = signal<StaffRole>('Support');
  simStrategy = signal<string>('hash');
  simLoading = signal<boolean>(false);
  simResult = signal<PolicySimulateResponse | null>(null);

  simColumns = computed<string[]>(() => {
    const pol = this.policy();
    const t = this.simTable();
    if (!pol || !pol.tables[t]) return [];
    return Object.keys(pol.tables[t].columns);
  });

  ngOnInit(): void {
    this.loadPolicy();
    this.executeQuery();
    this.loadGovernance();
  }

  loadPolicy(): void {
    this.api.getPolicy(this.dbTarget).subscribe({
      next: (pol) => this.policy.set(pol),
      error: (err) => this.bannerMessage.set({ type: 'error', text: err?.error?.detail || 'Failed to load policy.' }),
    });
  }

  runScan(): void {
    this.scanning.set(true);
    this.bannerMessage.set(null);
    this.api.scanDatabase(this.dbTarget).subscribe({
      next: (res) => {
        this.scanning.set(false);
        this.bannerMessage.set({
          type: 'success',
          text: `Scan completed (${res.dialect.toUpperCase()}): ${res.summary.table_count} tables, ${res.summary.pii_columns_detected} PII columns tagged.`,
        });
        this.loadPolicy();
      },
      error: (err) => {
        this.scanning.set(false);
        this.bannerMessage.set({ type: 'error', text: err?.error?.detail || 'Scan failed.' });
      },
    });
  }

  updateStrategy(col: ColumnPolicy, role: StaffRole, strategy: string): void {
    const updated = { ...col.strategies, [role]: strategy };
    this.api.overridePolicy(col.table, col.column, updated).subscribe({
      next: () => {
        col.strategies[role] = strategy;
        this.bannerMessage.set({ type: 'success', text: `Updated ${col.table}.${col.column} (${role} → ${strategy}).` });
      },
      error: (err) => this.bannerMessage.set({ type: 'error', text: err?.error?.detail || 'Override failed.' }),
    });
  }

  onPresetChange(label: string): void {
    this.selectedPreset.set(label);
    const found = this.presets.find((p) => p.label === label);
    if (found) {
      this.sqlText.set(found.sql);
      this.executeQuery();
    }
  }

  executeQuery(): void {
    this.queryLoading.set(true);
    this.queryError.set(null);
    this.queryResult.set(null);
    const t0 = performance.now();
    this.api.executeQuery(this.sqlText(), 'Admin', this.dbTarget, 100, this.username).subscribe({
      next: (res) => {
        this.latencyMs.set(Math.round((performance.now() - t0) * 10) / 10);
        this.queryResult.set(res);
        this.queryLoading.set(false);
      },
      error: (err) => {
        this.latencyMs.set(Math.round((performance.now() - t0) * 10) / 10);
        this.queryError.set(err?.error?.detail || 'Query failed.');
        this.queryLoading.set(false);
      },
    });
  }

  loadAudit(): void {
    this.auditLoading.set(true);
    this.api.getAudit(100).subscribe({
      next: (res) => {
        this.auditEntries.set(res.entries);
        this.auditLoading.set(false);
      },
      error: () => this.auditLoading.set(false),
    });
  }

  loadGovernance(): void {
    this.api.getSchemaDrift(this.dbTarget).subscribe({
      next: (d) => this.schemaDrift.set(d),
    });
    this.api.listBreakGlass().subscribe({
      next: (res) => this.breakGlassGrants.set(res.grants),
    });
    const cols = this.simColumns();
    if (cols.length && !cols.includes(this.simColumn())) {
      this.simColumn.set(cols[0]);
    }
  }

  onSimTableChange(table: string): void {
    this.simTable.set(table);
    const cols = this.simColumns();
    if (cols.length) this.simColumn.set(cols[0]);
  }

  runSimulation(): void {
    this.simLoading.set(true);
    this.api
      .simulatePolicy(this.simTable(), this.simColumn(), this.simRole(), this.simStrategy(), this.dbTarget)
      .subscribe({
        next: (res) => {
          this.simResult.set(res);
          this.simLoading.set(false);
        },
        error: (err) => {
          this.simLoading.set(false);
          this.bannerMessage.set({ type: 'error', text: err?.error?.detail || 'Simulation failed.' });
        },
      });
  }

  approveBreakGlass(grantId: string): void {
    this.api.approveBreakGlass(grantId).subscribe({
      next: () => {
        this.bannerMessage.set({ type: 'success', text: `Break-Glass grant ${grantId} approved.` });
        this.loadGovernance();
      },
      error: (err) => this.bannerMessage.set({ type: 'error', text: err?.error?.detail || 'Approval failed.' }),
    });
  }

  rejectBreakGlass(grantId: string): void {
    this.api.rejectBreakGlass(grantId, 'Rejected by Admin').subscribe({
      next: () => {
        this.bannerMessage.set({ type: 'success', text: `Break-Glass grant ${grantId} rejected.` });
        this.loadGovernance();
      },
      error: (err) => this.bannerMessage.set({ type: 'error', text: err?.error?.detail || 'Rejection failed.' }),
    });
  }

  revokeBreakGlass(grantId: string): void {
    this.api.revokeBreakGlass(grantId).subscribe({
      next: () => {
        this.bannerMessage.set({ type: 'success', text: `Break-Glass grant ${grantId} revoked.` });
        this.loadGovernance();
      },
      error: (err) => this.bannerMessage.set({ type: 'error', text: err?.error?.detail || 'Revocation failed.' }),
    });
  }

  formatCell(val: unknown): string {
    if (val === null || val === undefined) return 'NULL';
    if (typeof val === 'object') return JSON.stringify(val);
    return String(val);
  }
}
