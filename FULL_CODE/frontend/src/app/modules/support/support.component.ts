import { Component, Input, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { QueryResponse, SaffronApiService, SupportLookupResponse } from '../../api.service';
import { BreakGlassPanelComponent } from '../../components/break-glass-panel.component';

const SUPPORT_PRESETS = [
  {
    label: 'Support Tickets (Hinglish & Emoji Free-Text Scrubbed)',
    sql: 'SELECT ticket_id, customer_id, category, priority, ticket_text, notes, status FROM support_tickets LIMIT 10',
  },
  {
    label: 'Customers PII & Contacts (Partial Masking)',
    sql: 'SELECT customer_id, cust_nm, mob_no, alt_mob, emailid, pincode, city FROM customers LIMIT 10',
  },
  {
    label: 'Cards (Partial 4111-XXXX-XXXX-1111)',
    sql: 'SELECT CARD_REF, CUSTOMER_ID, CARD_NO, NAME_ON_CARD, CREDIT_LIMIT, OUTSTANDING_AMT, CARD_STATUS FROM cards LIMIT 10',
  },
  {
    label: 'KYC Verification (Partial PAN, Aadhaar & JSON)',
    sql: 'SELECT kyc_id, customer_id, pan_no, aadhaar_no, kyc_status, kyc_mode, kyc_meta FROM kyc_records LIMIT 10',
  },
  {
    label: 'NRI Customer Support (Partial SSN & US Phone)',
    sql: 'SELECT customer_id, ssn, us_addr, us_city, us_state, us_phone, residency_status FROM international_customers LIMIT 10',
  },
  {
    label: 'SQL Guard Test: Blocked Mutation (UPDATE)',
    sql: "UPDATE customers SET mob_no = '0000000000' WHERE customer_id = 'CIF-007IS5OP'",
  },
];

@Component({
  selector: 'app-support-module',
  standalone: true,
  imports: [CommonModule, FormsModule, BreakGlassPanelComponent],
  template: `
    <div class="module-wrap">
      <div class="module-banner support-banner">
        <div>
          <span class="mod-badge">SUPPORT MODULE</span>
          <h2>Customer Support &amp; Partial Masking Workbench</h2>
          <p>
            Verify customer identity without exposing raw PII: edge-preserving partial masking
            (<code>4111-XXXX-XXXX-1111</code>, <code>+91-XXXXXX1099</code>), balance range bands, and scrubbed
            Hinglish/JSON support notes.
          </p>
        </div>
        <div class="support-rules-pill">
          <span>Active Strategy: <strong>partial &middot; range_band &middot; scrub_partial</strong></span>
        </div>
      </div>

      <app-break-glass-panel [dbTarget]="dbTarget" />

      <nav class="sub-tabs">
        <button type="button" [class.active]="subTab() === 'workbench'" (click)="subTab.set('workbench')">
          Support Query Workbench
        </button>
        <button type="button" [class.active]="subTab() === 'modify'" (click)="subTab.set('modify')">
          Modify Customer Details
        </button>
        <button type="button" [class.active]="subTab() === 'rules'" (click)="subTab.set('rules')">
          Support Masking Rules
        </button>
      </nav>

      @if (subTab() === 'workbench') {
        <div class="panel">
          <div class="panel-head">
            <div>
              <h3>Support Operations Query Runner (Read-Only &amp; Partially Masked)</h3>
              <p class="muted">All results are dynamically masked for role <strong>Support</strong> at query execution time.</p>
            </div>
            <label class="ctrl-field">
              <span>Support Preset</span>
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
              {{ loading() ? 'Executing...' : 'Run Support Query' }}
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
                          <span class="pill-masked">PARTIAL</span>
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

      @if (subTab() === 'modify') {
        <div class="panel">
          <div class="panel-head">
            <div>
              <h3>Verify &amp; Modify Customer Details (DB + customers.csv)</h3>
              <p class="muted">
                Look up a customer by <strong>Customer ID</strong>, <strong>Username</strong>, <strong>PAN Number</strong>,
                or <strong>Aadhaar Number</strong>. After verifying masked identity details, update mobile, email, or address.
              </p>
            </div>
          </div>

          <div class="lookup-row">
            <input
              type="text"
              [(ngModel)]="lookupIdentifier"
              placeholder="Enter Customer ID, Username, PAN, or Aadhaar (e.g. CIF-007IS5OP)"
            />
            <button type="button" class="btn primary" (click)="lookupCustomer()" [disabled]="lookupLoading()">
              {{ lookupLoading() ? 'Verifying...' : 'Find & Verify Customer' }}
            </button>
          </div>

          @if (lookupError(); as lerr) {
            <div class="banner error">{{ lerr }}</div>
          }

          @if (verifiedCustomer(); as vc) {
            <div class="verified-box">
              <div class="vb-head">
                <strong>Verified Match via {{ vc.matched_by }}</strong>
                <span class="pill-masked">Customer ID: {{ vc.customer_id }} &middot; KYC: {{ vc.masked_profile.kyc_status }}</span>
              </div>
              <div class="vb-grid">
                <div><span>Name</span><strong>{{ vc.masked_profile.cust_nm }}</strong></div>
                <div><span>Mobile</span><strong>{{ vc.masked_profile.mob_no }}</strong></div>
                <div><span>Email</span><strong>{{ vc.masked_profile.emailid || '-' }}</strong></div>
                <div><span>PAN</span><strong>{{ vc.masked_profile.pan_no || '-' }}</strong></div>
                <div><span>Aadhaar</span><strong>{{ vc.masked_profile.aadhaar_no || '-' }}</strong></div>
                <div><span>Address</span><strong>{{ vc.masked_profile.addr_line1 }}, {{ vc.masked_profile.city }}, {{ vc.masked_profile.state }} ({{ vc.masked_profile.pincode }})</strong></div>
              </div>
            </div>

            <form (ngSubmit)="saveCustomerChanges()" class="modify-form">
              <label class="verify-check">
                <input type="checkbox" name="verificationConfirmed" [(ngModel)]="verificationConfirmed" />
                I confirm that I have verified the customer's identity via {{ vc.matched_by }} before modifying PII.
              </label>

              <div class="form-grid">
                <label>New Mobile Number <input type="text" name="editMob" [(ngModel)]="editForm.mob_no" placeholder="+91-9000012345" /></label>
                <label>New Alternate Mobile <input type="text" name="editAltMob" [(ngModel)]="editForm.alt_mob" /></label>
                <label>New Email ID <input type="email" name="editEmail" [(ngModel)]="editForm.emailid" placeholder="user@saffronbank.example" /></label>
                <label class="span-2">New Address Line 1 <input type="text" name="editAddr1" [(ngModel)]="editForm.addr_line1" /></label>
                <label>New Address Line 2 <input type="text" name="editAddr2" [(ngModel)]="editForm.addr_line2" /></label>
                <label>City <input type="text" name="editCity" [(ngModel)]="editForm.city" /></label>
                <label>State <input type="text" name="editState" [(ngModel)]="editForm.state" /></label>
                <label>Pincode (6 digits) <input type="text" name="editPin" [(ngModel)]="editForm.pincode" maxlength="6" /></label>
              </div>

              <div class="action-row">
                <button type="submit" class="btn primary" [disabled]="updateLoading()">
                  {{ updateLoading() ? 'Saving Changes...' : 'Save Verified Changes (DB & customers.csv)' }}
                </button>
              </div>
            </form>

            @if (updateError(); as uerr) {
              <div class="banner error">{{ uerr }}</div>
            }
            @if (updateSuccess(); as uok) {
              <div class="banner success">{{ uok }}</div>
            }
          }
        </div>
      }

      @if (subTab() === 'rules') {
        <div class="panel">
          <h3>Support Role Masking Matrix</h3>
          <div class="rules-grid">
            <div class="rule-card">
              <h4>Identity &amp; Card Verification</h4>
              <ul>
                <li><strong>Card Numbers:</strong> Preserves first 4 &amp; last 4 digits (<code>4111-XXXX-XXXX-1111</code>).</li>
                <li><strong>Phone Numbers:</strong> Preserves country code &amp; last 4 digits (<code>+91-XXXXXX1099</code>).</li>
                <li><strong>Email / UPI:</strong> Masks local part (<code>r***&#64;saffronbank.example</code>).</li>
                <li><strong>PAN / Aadhaar / SSN:</strong> Shows only non-sensitive edge characters/last 4 digits.</li>
              </ul>
            </div>
            <div class="rule-card">
              <h4>Financial &amp; Free-Text Scrubbing</h4>
              <ul>
                <li><strong>Balances &amp; Credit Scores:</strong> Converted to coarse bands (e.g. <code>10K - 50K</code>, <code>750-799</code>).</li>
                <li><strong>Support Tickets &amp; Notes:</strong> Hinglish, emoji, and SMS free-text scanned &amp; partially scrubbed.</li>
                <li><strong>JSON Documents:</strong> Nested <code>kyc_meta</code> keys scrubbed recursively.</li>
                <li><strong>IFSC &amp; Structural Keys:</strong> Kept visible for branch routing &amp; ticket lookup.</li>
              </ul>
            </div>
          </div>
        </div>
      }
    </div>
  `,
  styles: [`
    .module-banner {
      display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 16px;
      padding: 20px 24px; border-radius: 16px; margin-bottom: 18px;
      background: linear-gradient(135deg, #064e3b 0%, #065f46 100%); color: #ecfdf5;
    }
    .mod-badge {
      display: inline-block; font-size: 0.7rem; font-weight: 700; letter-spacing: 0.08em;
      padding: 3px 10px; border-radius: 999px; background: rgba(167, 243, 208, 0.2); color: #a7f3d0; margin-bottom: 6px;
    }
    .module-banner h2 { margin: 0 0 4px; font-size: 1.25rem; }
    .module-banner p { margin: 0; font-size: 0.85rem; color: #d1fae5; max-width: 680px; }
    .support-rules-pill { background: rgba(255,255,255,0.12); padding: 8px 14px; border-radius: 999px; font-size: 0.8rem; }
    .sub-tabs { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 16px; }
    .sub-tabs button {
      background: #ffffff; color: #4b5563; border: 1px solid #d1d5db; border-radius: 999px;
      padding: 8px 16px; font-size: 0.84rem; font-weight: 600; cursor: pointer;
    }
    .sub-tabs button.active { background: #065f46; color: #ffffff; border-color: #065f46; }
    .panel { background: #ffffff; border: 1px solid #e5e7eb; border-radius: 16px; padding: 20px; }
    .panel-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 14px; }
    .panel-head h3 { margin: 0 0 4px; font-size: 1.05rem; }
    .muted { margin: 0; font-size: 0.83rem; color: #6b7280; }
    .ctrl-field { display: flex; flex-direction: column; gap: 4px; font-size: 0.75rem; color: #6b7280; }
    select, textarea { background: #f9fafb; color: #111827; border: 1px solid #d1d5db; border-radius: 10px; padding: 7px 10px; font-size: 0.84rem; }
    .sql-editor { width: 100%; box-sizing: border-box; font-family: monospace; margin-bottom: 10px; }
    .action-row { display: flex; gap: 10px; margin-bottom: 12px; }
    .btn { border: none; border-radius: 999px; padding: 9px 18px; font-size: 0.84rem; font-weight: 600; cursor: pointer; }
    .btn.primary { background: #059669; color: #ffffff; }
    .btn.ghost { background: #f3f4f6; color: #111827; border: 1px solid #d1d5db; }
    .banner.error { padding: 10px 14px; border-radius: 10px; margin-bottom: 14px; background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; font-size: 0.86rem; }
    .query-meta { display: flex; flex-wrap: wrap; gap: 16px; padding: 10px 14px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; font-size: 0.83rem; margin-bottom: 12px; }
    .code-box { background: #0f172a; color: #6ee7b7; padding: 12px; border-radius: 10px; overflow-x: auto; font-size: 0.8rem; margin-bottom: 12px; }
    .table-wrap { overflow-x: auto; border: 1px solid #e5e7eb; border-radius: 12px; }
    table { width: 100%; border-collapse: collapse; font-size: 0.83rem; }
    th, td { text-align: left; padding: 9px 12px; border-bottom: 1px solid #f1f5f9; white-space: nowrap; }
    thead th { position: sticky; top: 0; background: #f8fafc; color: #374151; font-weight: 600; }
    .null-cell { color: #9ca3af; font-style: italic; }
    .pill-masked { display: inline-block; margin-left: 6px; padding: 1px 7px; border-radius: 999px; font-size: 0.66rem; background: #d1fae5; color: #047857; }
    .rules-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 16px; margin-top: 12px; }
    .rule-card { background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 12px; padding: 18px; }
    .rule-card h4 { margin: 0 0 10px; color: #065f46; }
    .rule-card ul { margin: 0; padding-left: 18px; font-size: 0.84rem; color: #374151; line-height: 1.6; }
    .lookup-row { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 14px; }
    .lookup-row input { flex: 1; min-width: 260px; max-width: 440px; padding: 9px 12px; border-radius: 10px; border: 1px solid #d1d5db; background: #f9fafb; }
    .verified-box { background: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 12px; padding: 16px; margin-bottom: 16px; }
    .vb-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 12px; color: #065f46; }
    .vb-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 10px; font-size: 0.83rem; }
    .vb-grid span { display: block; font-size: 0.72rem; color: #047857; }
    .verify-check { display: flex; align-items: center; gap: 8px; font-size: 0.85rem; font-weight: 600; color: #065f46; margin-bottom: 14px; }
    .form-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; margin-bottom: 14px; }
    .form-grid label { display: flex; flex-direction: column; gap: 4px; font-size: 0.8rem; font-weight: 600; color: #374151; }
    .form-grid input { padding: 8px 10px; border-radius: 9px; border: 1px solid #d1d5db; background: #f9fafb; font-size: 0.85rem; }
    .span-2 { grid-column: span 2; }
    .banner.success { padding: 10px 14px; border-radius: 10px; margin-top: 10px; background: #ecfdf5; border: 1px solid #a7f3d0; color: #065f46; font-size: 0.86rem; }
  `],
})
export class SupportModuleComponent implements OnInit {
  private readonly api = inject(SaffronApiService);

  @Input() dbTarget = 'sql/sqlite/saffron_bank.db';
  @Input() username = 'support_ravi';

  readonly presets = SUPPORT_PRESETS;
  subTab = signal<'workbench' | 'modify' | 'rules'>('workbench');
  selectedPreset = signal<string>(SUPPORT_PRESETS[0].label);
  sqlText = signal<string>(SUPPORT_PRESETS[0].sql);
  loading = signal<boolean>(false);
  queryResult = signal<QueryResponse | null>(null);
  queryError = signal<string | null>(null);
  latencyMs = signal<number | null>(null);
  showAst = signal<boolean>(false);

  // Support Customer Verification & Modification
  lookupIdentifier = '';
  lookupLoading = signal<boolean>(false);
  lookupError = signal<string | null>(null);
  verifiedCustomer = signal<SupportLookupResponse | null>(null);
  verificationConfirmed = false;
  updateLoading = signal<boolean>(false);
  updateError = signal<string | null>(null);
  updateSuccess = signal<string | null>(null);
  editForm = {
    mob_no: '',
    alt_mob: '',
    emailid: '',
    addr_line1: '',
    addr_line2: '',
    city: '',
    state: '',
    pincode: '',
  };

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
    this.api.executeQuery(this.sqlText(), 'Support', this.dbTarget, 100, this.username).subscribe({
      next: (res) => {
        this.latencyMs.set(Math.round((performance.now() - t0) * 10) / 10);
        this.queryResult.set(res);
        this.loading.set(false);
      },
      error: (err) => {
        this.latencyMs.set(Math.round((performance.now() - t0) * 10) / 10);
        this.queryError.set(err?.error?.detail || 'Query failed.');
        this.loading.set(false);
      },
    });
  }

  formatCell(val: unknown): string {
    if (val === null || val === undefined) return 'NULL';
    if (typeof val === 'object') return JSON.stringify(val);
    return String(val);
  }

  lookupCustomer(): void {
    this.lookupLoading.set(true);
    this.lookupError.set(null);
    this.updateError.set(null);
    this.updateSuccess.set(null);
    this.verifiedCustomer.set(null);
    this.verificationConfirmed = false;

    this.api.supportLookupCustomer(this.lookupIdentifier, this.dbTarget).subscribe({
      next: (res) => {
        this.lookupLoading.set(false);
        this.verifiedCustomer.set(res);
      },
      error: (err) => {
        this.lookupLoading.set(false);
        this.lookupError.set(err?.error?.detail || 'Customer not found.');
      },
    });
  }

  saveCustomerChanges(): void {
    const vc = this.verifiedCustomer();
    if (!vc) return;
    this.updateLoading.set(true);
    this.updateError.set(null);
    this.updateSuccess.set(null);

    this.api
      .supportUpdateCustomer({
        customer_id: vc.customer_id,
        identifier_used: `${vc.matched_by}: ${this.lookupIdentifier.trim()}`,
        verified_by: this.username,
        verification_confirmed: this.verificationConfirmed,
        ...this.editForm,
        db_target: this.dbTarget,
      })
      .subscribe({
        next: (res) => {
          this.updateLoading.set(false);
          this.updateSuccess.set(
            `Updated [${res.updated_fields.join(', ')}] for ${res.customer_id} in DB${res.csv_updated ? ' & customers.csv' : ''}.`,
          );
          this.editForm = {
            mob_no: '',
            alt_mob: '',
            emailid: '',
            addr_line1: '',
            addr_line2: '',
            city: '',
            state: '',
            pincode: '',
          };
          this.api.supportLookupCustomer(vc.customer_id, this.dbTarget).subscribe({
            next: (refreshed) => this.verifiedCustomer.set(refreshed),
          });
        },
        error: (err) => {
          this.updateLoading.set(false);
          this.updateError.set(err?.error?.detail || 'Failed to update customer details.');
        },
      });
  }
}
