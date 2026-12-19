import { Component, Input, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { QueryResponse, SaffronApiService } from '../../api.service';
import { BreakGlassPanelComponent } from '../../components/break-glass-panel.component';

interface StatBucket {
  label: string;
  count: number;
  pct: number;
  color: string;
  dashArray: string;
  dashOffset: number;
}

interface ColumnStatsSummary {
  column: string;
  totalRows: number;
  nonNullCount: number;
  nullCount: number;
  uniqueCount: number;
  isMasked: boolean;
  topValue: string;
  topPct: number;
  isNumeric: boolean;
  numericStats: { min: number; max: number; mean: number; median: number; sum: number } | null;
  buckets: StatBucket[];
  maxBucketCount: number;
  maskedColCount: number;
  totalColCount: number;
}

const ANALYST_PRESETS = [
  {
    label: 'Joined Customer + Account + Card (Hash Joinability)',
    sql:
      'SELECT c.customer_id, c.cust_nm, a.account_no, a.curr_bal, cd.CARD_NO, cd.OUTSTANDING_AMT ' +
      'FROM customers c ' +
      'JOIN accounts a ON c.customer_id = a.customer_id ' +
      'JOIN cards cd ON a.account_no = cd.LINKED_ACCT LIMIT 10',
  },
  {
    label: 'Loan Applications (col_7 PAN Redacted & Credit Score Bands)',
    sql: 'SELECT app_id, customer_id, loan_type, amt_requested_inr, declared_income_inr, employer_nm, credit_score, col_7, remarks FROM loan_applications LIMIT 10',
  },
  {
    label: 'Transactions & Scrubbed Narration',
    sql: 'SELECT txn_id, account_no, amount_inr, dr_cr, rrn, bal_after, narration FROM transactions LIMIT 10',
  },
  {
    label: 'Customers (Hashed Contacts & Redacted DOB/Pincode)',
    sql: 'SELECT customer_id, cust_nm, dob_dt, mob_no, emailid, city, state, pincode FROM customers LIMIT 10',
  },
  {
    label: 'SQL Guard Test: Blocked Mutation (UPDATE)',
    sql: "UPDATE customers SET mob_no = '0000000000' WHERE customer_id = 'CIF-007IS5OP'",
  },
];

@Component({
  selector: 'app-analyst-module',
  standalone: true,
  imports: [CommonModule, FormsModule, BreakGlassPanelComponent],
  template: `
    <div class="module-wrap">
      <div class="module-banner analyst-banner">
        <div>
          <span class="mod-badge">ANALYST MODULE</span>
          <h2>Privacy-Preserving Analytics &amp; Redaction Workbench</h2>
          <p>
            Run joinable analytics without seeing raw PII: deterministic salted SHA-256 hashes (<code>HASH_...</code>)
            for accounts/cards/names, full <code>[REDACTED]</code> on government IDs &amp; balances, and scrubbed
            free-text/JSON.
          </p>
        </div>
        <div class="analyst-rules-pill">
          <span>Active Strategy: <strong>hash &middot; redact &middot; range_band &middot; scrub_redact</strong></span>
        </div>
      </div>

      <app-break-glass-panel [dbTarget]="dbTarget" />

      <nav class="sub-tabs">
        <button type="button" [class.active]="subTab() === 'workbench'" (click)="subTab.set('workbench')">
          Analytics Query Workbench
        </button>
        <button type="button" [class.active]="subTab() === 'schema'" (click)="subTab.set('schema')">
          9-Table Schema &amp; Analyst Matrix
        </button>
      </nav>

      @if (subTab() === 'workbench') {
        <div class="panel">
          <div class="panel-head">
            <div>
              <h3>Analyst Query Runner (Hashed &amp; Redacted Output)</h3>
              <p class="muted">All results are dynamically hashed/redacted for role <strong>Analyst</strong>.</p>
            </div>
            <label class="ctrl-field">
              <span>Analytics Preset</span>
              <select [ngModel]="selectedPreset()" (ngModelChange)="onPresetChange($event)">
                @for (p of presets; track p.label) {
                  <option [value]="p.label">{{ p.label }}</option>
                }
              </select>
            </label>
          </div>

          <textarea class="sql-editor" rows="3" [ngModel]="sqlText()" (ngModelChange)="sqlText.set($event)"></textarea>

          <div class="action-row">
            <button type="button" class="btn primary" (click)="executeQuery()" [disabled]="loading()">
              {{ loading() ? 'Executing...' : 'Run Analytics Query' }}
            </button>
            @if (queryResult()) {
              <button type="button" class="btn ghost" (click)="showAst.set(!showAst())">
                {{ showAst() ? 'Hide AST SQL' : 'Show AST SQL' }}
              </button>
            }
          </div>

          @if (queryResult(); as res) {
            @if (columnStats(); as stats) {
              <div class="stats-panel">
                <div class="stats-head">
                  <div>
                    <h4>Statistical Analysis &amp; Column Visuals</h4>
                    <p class="muted">
                      Live distribution, pie chart, bar chart, and summary metrics for
                      <strong>{{ stats.column }}</strong> ({{ stats.totalRows }} rows).
                    </p>
                  </div>
                  <div class="stats-controls">
                    <label class="ctrl-field inline-ctrl">
                      <span>Analyze Column</span>
                      <select [ngModel]="selectedStatCol()" (ngModelChange)="selectedStatCol.set($event)">
                        @for (col of res.columns; track col) {
                          <option [value]="col">{{ col }}{{ res.masked_columns.includes(col) ? ' (Masked)' : '' }}</option>
                        }
                      </select>
                    </label>
                    <button type="button" class="btn ghost btn-sm" (click)="showStats.set(!showStats())">
                      {{ showStats() ? 'Hide Charts' : 'Show Charts' }}
                    </button>
                  </div>
                </div>

                @if (showStats()) {
                  <div class="col-chips">
                    @for (col of res.columns; track col) {
                      <button
                        type="button"
                        class="col-chip"
                        [class.active]="selectedStatCol() === col"
                        (click)="selectedStatCol.set(col)"
                      >
                        {{ col }}
                        @if (res.masked_columns.includes(col)) {
                          <span class="chip-dot" title="Masked column"></span>
                        }
                      </button>
                    }
                  </div>

                  <div class="stats-kpis">
                    <div class="kpi-box">
                      <span class="kpi-lbl">Total Rows</span>
                      <strong>{{ stats.totalRows }}</strong>
                    </div>
                    <div class="kpi-box">
                      <span class="kpi-lbl">Non-Null / Null</span>
                      <strong>{{ stats.nonNullCount }} / {{ stats.nullCount }}</strong>
                    </div>
                    <div class="kpi-box">
                      <span class="kpi-lbl">Unique Values</span>
                      <strong>{{ stats.uniqueCount }}</strong>
                    </div>
                    <div class="kpi-box">
                      <span class="kpi-lbl">Column Policy</span>
                      <strong [class.masked-txt]="stats.isMasked" [class.plain-txt]="!stats.isMasked">
                        {{ stats.isMasked ? 'Masked (HASH/REDACT)' : 'Unmasked' }}
                      </strong>
                    </div>
                    <div class="kpi-box">
                      <span class="kpi-lbl">Top Value (Mode)</span>
                      <strong class="truncate-val" [title]="stats.topValue">{{ stats.topValue }} ({{ stats.topPct }}%)</strong>
                    </div>
                    <div class="kpi-box">
                      <span class="kpi-lbl">Query Masked Cols</span>
                      <strong>{{ stats.maskedColCount }} / {{ stats.totalColCount }}</strong>
                    </div>
                  </div>

                  @if (stats.numericStats; as num) {
                    <div class="numeric-strip">
                      <span><strong>Min:</strong> {{ formatNum(num.min) }}</span>
                      <span><strong>Max:</strong> {{ formatNum(num.max) }}</span>
                      <span><strong>Mean:</strong> {{ formatNum(num.mean) }}</span>
                      <span><strong>Median:</strong> {{ formatNum(num.median) }}</span>
                      <span><strong>Sum:</strong> {{ formatNum(num.sum) }}</span>
                    </div>
                  }

                  <div class="charts-grid">
                    <div class="chart-card">
                      <div class="chart-title">Bar Chart — Value Frequency ({{ stats.column }})</div>
                      @if (stats.buckets.length === 0) {
                        <p class="muted">No rows returned to chart.</p>
                      } @else {
                        <div class="bar-chart">
                          @for (b of stats.buckets; track b.label) {
                            <div class="bar-row">
                              <div class="bar-label" [title]="b.label">{{ b.label }}</div>
                              <div class="bar-track">
                                <div
                                  class="bar-fill"
                                  [style.width.%]="stats.maxBucketCount > 0 ? (b.count / stats.maxBucketCount) * 100 : 0"
                                  [style.background]="b.color"
                                ></div>
                              </div>
                              <div class="bar-val">{{ b.count }} ({{ b.pct }}%)</div>
                            </div>
                          }
                        </div>
                      }
                    </div>

                    <div class="chart-card">
                      <div class="chart-title">Pie Chart — Share Distribution ({{ stats.column }})</div>
                      @if (stats.buckets.length === 0) {
                        <p class="muted">No rows returned to chart.</p>
                      } @else {
                        <div class="pie-wrap">
                          <svg viewBox="0 0 160 160" class="pie-svg" aria-label="Column distribution pie chart">
                            <circle cx="80" cy="80" r="52" fill="none" stroke="#f1f5f9" stroke-width="30"></circle>
                            @for (b of stats.buckets; track b.label) {
                              <circle
                                cx="80"
                                cy="80"
                                r="52"
                                fill="none"
                                [attr.stroke]="b.color"
                                stroke-width="30"
                                [attr.stroke-dasharray]="b.dashArray"
                                [attr.stroke-dashoffset]="b.dashOffset"
                                transform="rotate(-90 80 80)"
                              >
                                <title>{{ b.label }}: {{ b.count }} ({{ b.pct }}%)</title>
                              </circle>
                            }
                            <text x="80" y="76" text-anchor="middle" class="pie-center-num">{{ stats.totalRows }}</text>
                            <text x="80" y="93" text-anchor="middle" class="pie-center-lbl">rows</text>
                          </svg>
                          <div class="pie-legend">
                            @for (b of stats.buckets; track b.label) {
                              <div class="legend-item">
                                <span class="legend-swatch" [style.background]="b.color"></span>
                                <span class="legend-name" [title]="b.label">{{ b.label }}</span>
                                <span class="legend-pct">{{ b.count }} ({{ b.pct }}%)</span>
                              </div>
                            }
                          </div>
                        </div>
                      }
                    </div>
                  </div>
                }
              </div>
            }
          }

          @if (queryError(); as err) {
            <div class="banner error"><span><strong>Blocked by SQL Guard / Error:</strong> {{ err }}</span></div>
          }

          @if (queryResult(); as res) {
            <div class="query-meta">
              <span><strong>Role:</strong> {{ res.role }}</span>
              <span><strong>Masked Columns:</strong> {{ res.masked_columns.join(', ') || 'None' }}</span>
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
                      <th>
                        {{ col }}
                        @if (res.masked_columns.includes(col)) {
                          <span class="pill-masked">HASH/REDACT</span>
                        }
                      </th>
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

      @if (subTab() === 'schema') {
        <div class="panel">
          <h3>9-Table Saffron Bank Schema (129,260 Rows) &amp; Analyst Policy</h3>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Table</th>
                  <th>Rows</th>
                  <th>Analyst-Relevant Nuances</th>
                </tr>
              </thead>
              <tbody>
                @for (item of schemaOverview; track item.table) {
                  <tr>
                    <td class="mono"><strong>{{ item.table }}</strong></td>
                    <td>{{ item.rows }}</td>
                    <td>{{ item.desc }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      }
    </div>
  `,
  styles: [`
    .module-banner {
      display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 16px;
      padding: 20px 24px; border-radius: 16px; margin-bottom: 18px;
      background: linear-gradient(135deg, #312e81 0%, #4338ca 100%); color: #eef2ff;
    }
    .mod-badge {
      display: inline-block; font-size: 0.7rem; font-weight: 700; letter-spacing: 0.08em;
      padding: 3px 10px; border-radius: 999px; background: rgba(199, 210, 254, 0.22); color: #c7d2fe; margin-bottom: 6px;
    }
    .module-banner h2 { margin: 0 0 4px; font-size: 1.25rem; }
    .module-banner p { margin: 0; font-size: 0.85rem; color: #e0e7ff; max-width: 680px; }
    .analyst-rules-pill { background: rgba(255,255,255,0.14); padding: 8px 14px; border-radius: 999px; font-size: 0.8rem; }
    .sub-tabs { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 16px; }
    .sub-tabs button {
      background: #ffffff; color: #4b5563; border: 1px solid #d1d5db; border-radius: 999px;
      padding: 8px 16px; font-size: 0.84rem; font-weight: 600; cursor: pointer;
    }
    .sub-tabs button.active { background: #4338ca; color: #ffffff; border-color: #4338ca; }
    .panel { background: #ffffff; border: 1px solid #e5e7eb; border-radius: 16px; padding: 20px; }
    .panel-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 14px; }
    .panel-head h3 { margin: 0 0 4px; font-size: 1.05rem; }
    .muted { margin: 0; font-size: 0.83rem; color: #6b7280; }
    .ctrl-field { display: flex; flex-direction: column; gap: 4px; font-size: 0.75rem; color: #6b7280; }
    select, textarea { background: #f9fafb; color: #111827; border: 1px solid #d1d5db; border-radius: 10px; padding: 7px 10px; font-size: 0.84rem; }
    .sql-editor { width: 100%; box-sizing: border-box; font-family: monospace; margin-bottom: 10px; }
    .action-row { display: flex; gap: 10px; margin-bottom: 12px; }
    .btn { border: none; border-radius: 999px; padding: 9px 18px; font-size: 0.84rem; font-weight: 600; cursor: pointer; }
    .btn.primary { background: #4338ca; color: #ffffff; }
    .btn.ghost { background: #f3f4f6; color: #111827; border: 1px solid #d1d5db; }
    .banner.error { padding: 10px 14px; border-radius: 10px; margin-bottom: 14px; background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; font-size: 0.86rem; }
    .query-meta { display: flex; flex-wrap: wrap; gap: 16px; padding: 10px 14px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; font-size: 0.83rem; margin-bottom: 12px; }
    .code-box { background: #0f172a; color: #c7d2fe; padding: 12px; border-radius: 10px; overflow-x: auto; font-size: 0.8rem; margin-bottom: 12px; }
    .table-wrap { overflow-x: auto; border: 1px solid #e5e7eb; border-radius: 12px; }
    table { width: 100%; border-collapse: collapse; font-size: 0.83rem; }
    th, td { text-align: left; padding: 9px 12px; border-bottom: 1px solid #f1f5f9; white-space: nowrap; }
    thead th { position: sticky; top: 0; background: #f8fafc; color: #374151; font-weight: 600; }
    .mono { font-family: monospace; }
    .null-cell { color: #9ca3af; font-style: italic; }
    .pill-masked { display: inline-block; margin-left: 6px; padding: 1px 7px; border-radius: 999px; font-size: 0.66rem; background: #e0e7ff; color: #3730a3; }

    .stats-panel {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 14px;
      padding: 16px 18px;
      margin-bottom: 14px;
    }
    .stats-head {
      display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: 12px;
      margin-bottom: 12px;
    }
    .stats-head h4 { margin: 0 0 3px; font-size: 0.98rem; color: #0f172a; }
    .stats-controls { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 10px; }
    .inline-ctrl { min-width: 200px; }
    .btn-sm { padding: 7px 14px; font-size: 0.78rem; }
    .col-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; }
    .col-chip {
      display: inline-flex; align-items: center; gap: 5px;
      padding: 4px 10px; border-radius: 999px; border: 1px solid #cbd5e1;
      background: #ffffff; color: #334155; font-size: 0.75rem; font-weight: 600; cursor: pointer;
    }
    .col-chip.active { background: #4338ca; color: #ffffff; border-color: #4338ca; }
    .chip-dot { width: 6px; height: 6px; border-radius: 999px; background: #f59e0b; display: inline-block; }
    .col-chip.active .chip-dot { background: #fde68a; }

    .stats-kpis {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(145px, 1fr)); gap: 10px;
      margin-bottom: 12px;
    }
    .kpi-box {
      background: #ffffff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 9px 12px;
      display: flex; flex-direction: column; gap: 3px;
    }
    .kpi-lbl { font-size: 0.71rem; color: #64748b; font-weight: 600; text-transform: uppercase; letter-spacing: 0.03em; }
    .kpi-box strong { font-size: 0.88rem; color: #0f172a; }
    .masked-txt { color: #4338ca !important; }
    .plain-txt { color: #0f766e !important; }
    .truncate-val { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }

    .numeric-strip {
      display: flex; flex-wrap: wrap; gap: 16px; padding: 8px 12px; margin-bottom: 12px;
      background: #eef2ff; border: 1px solid #c7d2fe; border-radius: 10px; font-size: 0.8rem; color: #312e81;
    }

    .charts-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 14px; }
    .chart-card {
      background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px 16px;
    }
    .chart-title { font-size: 0.85rem; font-weight: 700; color: #1e293b; margin-bottom: 12px; }

    .bar-chart { display: flex; flex-direction: column; gap: 8px; }
    .bar-row { display: grid; grid-template-columns: 110px 1fr 78px; align-items: center; gap: 10px; font-size: 0.78rem; }
    .bar-label { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: #334155; font-weight: 600; }
    .bar-track { height: 12px; background: #f1f5f9; border-radius: 999px; overflow: hidden; }
    .bar-fill { height: 100%; border-radius: 999px; transition: width 0.35s ease; }
    .bar-val { text-align: right; color: #475569; font-weight: 600; font-size: 0.75rem; white-space: nowrap; }

    .pie-wrap { display: flex; flex-wrap: wrap; align-items: center; gap: 18px; }
    .pie-svg { width: 156px; height: 156px; flex-shrink: 0; }
    .pie-center-num { font-size: 20px; font-weight: 700; fill: #0f172a; }
    .pie-center-lbl { font-size: 11px; font-weight: 600; fill: #64748b; }
    .pie-legend { flex: 1; min-width: 160px; display: flex; flex-direction: column; gap: 6px; }
    .legend-item { display: flex; align-items: center; gap: 8px; font-size: 0.78rem; }
    .legend-swatch { width: 10px; height: 10px; border-radius: 3px; flex-shrink: 0; }
    .legend-name { flex: 1; color: #334155; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 130px; }
    .legend-pct { color: #475569; font-weight: 600; white-space: nowrap; }
  `],
})
export class AnalystModuleComponent implements OnInit {
  private readonly api = inject(SaffronApiService);

  @Input() dbTarget = 'sql/sqlite/saffron_bank.db';
  @Input() username = 'analyst_kavya';

  readonly presets = ANALYST_PRESETS;
  readonly schemaOverview = [
    { table: 'branches', rows: '60', desc: 'Branch metadata & SAFF0 IFSC codes' },
    { table: 'customers', rows: '5,000', desc: 'Hashed names/phones/emails; redacted DOB & pincode' },
    { table: 'kyc_records', rows: '5,400', desc: 'Redacted PAN & Aadhaar; scrubbed JSON kyc_meta' },
    { table: 'international_customers', rows: '300', desc: 'Redacted SSN (900-999) & US addresses' },
    { table: 'accounts', rows: '8,000', desc: 'Hashed account_no (joinable); redacted balances' },
    { table: 'cards', rows: '6,000', desc: 'Hashed CARD_NO & LINKED_ACCT (joinable); redacted limits' },
    { table: 'transactions', rows: '100,000', desc: 'Scrubbed narration & hashed RRN for fraud analytics' },
    { table: 'support_tickets', rows: '3,000', desc: 'Redacted embedded PII inside Hinglish/emoji tickets' },
    { table: 'loan_applications', rows: '1,500', desc: 'Credit score bands & redacted sparse col_7 PAN' },
  ];

  subTab = signal<'workbench' | 'schema'>('workbench');
  selectedPreset = signal<string>(ANALYST_PRESETS[0].label);
  sqlText = signal<string>(ANALYST_PRESETS[0].sql);
  loading = signal<boolean>(false);
  queryResult = signal<QueryResponse | null>(null);
  queryError = signal<string | null>(null);
  latencyMs = signal<number | null>(null);
  showAst = signal<boolean>(false);
  showStats = signal<boolean>(true);
  selectedStatCol = signal<string>('');

  private readonly chartPalette = [
    '#4338ca', '#f59e0b', '#0f766e', '#dc2626',
    '#2563eb', '#7c3aed', '#db2777', '#059669', '#64748b',
  ];

  columnStats = computed<ColumnStatsSummary | null>(() => {
    const res = this.queryResult();
    if (!res || !res.columns.length) return null;
    const col = res.columns.includes(this.selectedStatCol())
      ? this.selectedStatCol()
      : res.columns[0];
    const rows = res.rows || [];
    const totalRows = rows.length;
    const counts = new Map<string, number>();
    let nullCount = 0;
    const numericVals: number[] = [];
    let allNonNullNumeric = true;

    for (const row of rows) {
      const raw = row[col];
      if (raw === null || raw === undefined || raw === '') {
        nullCount++;
        counts.set('NULL', (counts.get('NULL') || 0) + 1);
        continue;
      }
      const strVal = typeof raw === 'object' ? JSON.stringify(raw) : String(raw);
      counts.set(strVal, (counts.get(strVal) || 0) + 1);

      if (allNonNullNumeric) {
        if (typeof raw === 'number' && Number.isFinite(raw)) {
          numericVals.push(raw);
        } else if (typeof raw === 'string' && /^-?\d+(\.\d+)?$/.test(raw.trim())) {
          numericVals.push(Number(raw.trim()));
        } else {
          allNonNullNumeric = false;
        }
      }
    }

    const nonNullCount = totalRows - nullCount;
    const uniqueCount = counts.size;
    const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);

    const grouped: Array<[string, number]> = [];
    if (sorted.length > 8) {
      grouped.push(...sorted.slice(0, 7));
      const otherSum = sorted.slice(7).reduce((acc, [, c]) => acc + c, 0);
      grouped.push(['Other', otherSum]);
    } else {
      grouped.push(...sorted);
    }

    const circumference = 2 * Math.PI * 52;
    let offset = 0;
    const buckets: StatBucket[] = grouped.map(([label, count], idx) => {
      const pct = totalRows > 0 ? Math.round((count / totalRows) * 1000) / 10 : 0;
      const segLen = totalRows > 0 ? (count / totalRows) * circumference : 0;
      const color = label === 'NULL' ? '#94a3b8' : this.chartPalette[idx % this.chartPalette.length];
      const bucket: StatBucket = {
        label,
        count,
        pct,
        color,
        dashArray: `${segLen.toFixed(2)} ${Math.max(0, circumference - segLen).toFixed(2)}`,
        dashOffset: -offset,
      };
      offset += segLen;
      return bucket;
    });

    let numericStats: ColumnStatsSummary['numericStats'] = null;
    const isNumeric = allNonNullNumeric && numericVals.length > 0;
    if (isNumeric) {
      const sortedNums = [...numericVals].sort((a, b) => a - b);
      const sum = sortedNums.reduce((a, b) => a + b, 0);
      const mid = Math.floor(sortedNums.length / 2);
      const median =
        sortedNums.length % 2 === 0
          ? (sortedNums[mid - 1] + sortedNums[mid]) / 2
          : sortedNums[mid];
      numericStats = {
        min: sortedNums[0],
        max: sortedNums[sortedNums.length - 1],
        mean: sum / sortedNums.length,
        median,
        sum,
      };
    }

    const topEntry = sorted[0];
    return {
      column: col,
      totalRows,
      nonNullCount,
      nullCount,
      uniqueCount,
      isMasked: res.masked_columns.includes(col),
      topValue: topEntry ? topEntry[0] : '—',
      topPct: topEntry && totalRows > 0 ? Math.round((topEntry[1] / totalRows) * 1000) / 10 : 0,
      isNumeric,
      numericStats,
      buckets,
      maxBucketCount: buckets.length ? Math.max(...buckets.map((b) => b.count)) : 0,
      maskedColCount: res.masked_columns.length,
      totalColCount: res.columns.length,
    };
  });

  ngOnInit(): void {
    this.executeQuery();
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
    this.loading.set(true);
    this.queryError.set(null);
    this.queryResult.set(null);
    const t0 = performance.now();
    this.api.executeQuery(this.sqlText(), 'Analyst', this.dbTarget, 100, this.username).subscribe({
      next: (res) => {
        this.latencyMs.set(Math.round((performance.now() - t0) * 10) / 10);
        this.queryResult.set(res);
        this.selectedStatCol.set(this.pickBestStatColumn(res));
        this.loading.set(false);
      },
      error: (err) => {
        this.latencyMs.set(Math.round((performance.now() - t0) * 10) / 10);
        this.queryError.set(err?.error?.detail || 'Query failed.');
        this.loading.set(false);
      },
    });
  }

  private pickBestStatColumn(res: QueryResponse): string {
    if (!res.columns.length) return '';
    const rows = res.rows || [];
    if (!rows.length) return res.columns[0];
    let bestCol = res.columns[0];
    let bestScore = -1;
    for (const col of res.columns) {
      const vals = new Set<string>();
      let nonNull = 0;
      for (const r of rows) {
        const v = r[col];
        if (v !== null && v !== undefined && v !== '') {
          nonNull++;
          vals.add(String(v));
        }
      }
      if (nonNull === 0) continue;
      let score = 0;
      if (vals.size >= 2 && vals.size <= Math.max(6, Math.floor(rows.length * 0.75))) {
        score += 50;
      } else if (vals.size > 1) {
        score += 20;
      } else {
        score += 5;
      }
      if (!/id$|_no$|ref$/i.test(col)) score += 15;
      if (score > bestScore) {
        bestScore = score;
        bestCol = col;
      }
    }
    return bestCol;
  }

  formatNum(n: number): string {
    if (!Number.isFinite(n)) return '—';
    return Math.abs(n) >= 1000
      ? n.toLocaleString('en-IN', { maximumFractionDigits: 2 })
      : String(Math.round(n * 100) / 100);
  }

  formatCell(val: unknown): string {
    if (val === null || val === undefined) return 'NULL';
    if (typeof val === 'object') return JSON.stringify(val);
    return String(val);
  }
}
