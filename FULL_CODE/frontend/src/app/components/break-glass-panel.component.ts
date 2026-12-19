import { Component, Input, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { BreakGlassGrant, PolicyResponse, SaffronApiService } from '../api.service';

@Component({
  selector: 'app-break-glass-panel',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="bg-shell">
      <div class="bg-bar">
        <div>
          <h3>Break-Glass Emergency Access</h3>
          <p class="muted">
            Request temporary, Admin-approved unmasked access to specific sensitive columns for one customer record.
          </p>
        </div>
        <div class="bg-bar-actions">
          <button type="button" class="btn ghost-btn" (click)="loadGrants()">Refresh Status</button>
          <button type="button" class="btn warn-btn" (click)="toggleForm()">
            {{ showForm() ? 'Close Request Form' : 'Request Break-Glass Access' }}
          </button>
        </div>
      </div>

      @if (feedback(); as fb) {
        <div class="bg-banner" [class.ok]="fb.type === 'ok'" [class.err]="fb.type === 'err'">
          <span>{{ fb.text }}</span>
          <button type="button" class="close-x" (click)="feedback.set(null)">&times;</button>
        </div>
      }

      @if (showForm()) {
        <form class="bg-form" (ngSubmit)="submitRequest()">
          <div class="form-grid">
            <label class="field">
              <span>Customer ID</span>
              <input
                type="text"
                name="customerId"
                [ngModel]="customerId()"
                (ngModelChange)="customerId.set($event)"
                placeholder="e.g. CIF-GO2M76KR"
                required
              />
            </label>

            <label class="field">
              <span>Database Table</span>
              <select name="tableName" [ngModel]="selectedTable()" (ngModelChange)="onTableChange($event)">
                @for (t of tableNames(); track t) {
                  <option [value]="t">{{ t }}</option>
                }
              </select>
            </label>

            <label class="field">
              <span>Duration</span>
              <select name="durationMinutes" [ngModel]="durationMinutes()" (ngModelChange)="durationMinutes.set(+$event)">
                <option [value]="15">15 minutes</option>
                <option [value]="30">30 minutes</option>
                <option [value]="60">1 hour (60 minutes)</option>
              </select>
            </label>
          </div>

          <div class="field" style="margin-top: 12px;">
            <span>Sensitive Columns Required ({{ selectedColumns().length }} selected)</span>
            <div class="col-picker">
              @for (col of availableColumns(); track col.name) {
                <label class="col-opt" [class.checked]="selectedColumns().includes(col.name)">
                  <input
                    type="checkbox"
                    [checked]="selectedColumns().includes(col.name)"
                    (change)="toggleColumn(col.name)"
                  />
                  <span>{{ col.name }}</span>
                  @if (col.pii) {
                    <small>{{ col.pii }}</small>
                  }
                </label>
              }
            </div>
          </div>

          <label class="field" style="margin-top: 12px;">
            <span>Reason for Requesting Access</span>
            <textarea
              name="reason"
              rows="2"
              [ngModel]="reason()"
              (ngModelChange)="reason.set($event)"
              placeholder="Provide incident ticket ID or customer verification justification..."
              required
            ></textarea>
          </label>

          <div class="form-footer">
            <button type="submit" class="btn warn-btn" [disabled]="submitting()">
              {{ submitting() ? 'Submitting...' : 'Submit Break-Glass Request' }}
            </button>
          </div>
        </form>
      }

      <div class="my-requests">
        <h4>My Break-Glass Requests</h4>
        @if (grants().length === 0) {
          <p class="muted">No Break-Glass requests submitted yet.</p>
        } @else {
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Grant ID</th>
                  <th>Customer ID</th>
                  <th>Table</th>
                  <th>Columns</th>
                  <th>Duration</th>
                  <th>Reason</th>
                  <th>Status</th>
                  <th>Expires At</th>
                </tr>
              </thead>
              <tbody>
                @for (g of grants(); track g.grant_id) {
                  <tr>
                    <td class="mono">{{ g.grant_id }}</td>
                    <td class="mono"><strong>{{ g.customer_id }}</strong></td>
                    <td class="mono">{{ g.table_name }}</td>
                    <td class="small mono">{{ g.columns.join(', ') }}</td>
                    <td>{{ g.duration_minutes }}m</td>
                    <td class="small">{{ g.reason }}</td>
                    <td>
                      <span class="status-badge" [attr.data-status]="g.status">{{ g.status }}</span>
                    </td>
                    <td class="small">{{ g.expires_at ? (g.expires_at | date: 'short') : '-' }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </div>
    </div>
  `,
  styles: [`
    .bg-shell {
      background: #ffffff; border: 1px solid #e5e7eb; border-radius: 16px;
      padding: 18px 20px; margin-bottom: 16px;
    }
    .bg-bar {
      display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px;
    }
    .bg-bar h3 { margin: 0 0 3px; font-size: 1rem; color: #0f172a; }
    .muted { margin: 0; font-size: 0.82rem; color: #6b7280; }
    .bg-bar-actions { display: flex; flex-wrap: wrap; gap: 8px; }
    .btn {
      border: none; border-radius: 999px; padding: 8px 16px;
      font-size: 0.82rem; font-weight: 600; cursor: pointer;
    }
    .warn-btn { background: #b45309; color: #ffffff; }
    .ghost-btn { background: #f3f4f6; color: #1f2937; border: 1px solid #d1d5db; }
    .bg-banner {
      display: flex; justify-content: space-between; align-items: center;
      padding: 9px 14px; border-radius: 10px; margin-top: 12px; font-size: 0.83rem;
    }
    .bg-banner.ok { background: #ecfdf5; border: 1px solid #a7f3d0; color: #065f46; }
    .bg-banner.err { background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; }
    .close-x { background: transparent; border: none; font-size: 1.1rem; cursor: pointer; color: inherit; }
    .bg-form {
      margin-top: 14px; padding: 14px 16px; background: #fffbeb;
      border: 1px solid #fde68a; border-radius: 12px;
    }
    .form-grid {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px;
    }
    .field { display: flex; flex-direction: column; gap: 4px; font-size: 0.78rem; font-weight: 600; color: #374151; }
    input, select, textarea {
      background: #ffffff; color: #111827; border: 1px solid #d1d5db;
      border-radius: 8px; padding: 7px 10px; font-size: 0.83rem;
    }
    .col-picker { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
    .col-opt {
      display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px;
      border: 1px solid #d1d5db; border-radius: 999px; background: #ffffff;
      font-size: 0.76rem; cursor: pointer;
    }
    .col-opt.checked { background: #fef3c7; border-color: #d97706; color: #92400e; }
    .col-opt small { font-size: 0.68rem; color: #6b7280; }
    .form-footer { margin-top: 12px; display: flex; justify-content: flex-end; }
    .my-requests { margin-top: 16px; }
    .my-requests h4 { margin: 0 0 8px; font-size: 0.9rem; color: #1e293b; }
    .table-wrap { overflow-x: auto; border: 1px solid #e5e7eb; border-radius: 10px; }
    table { width: 100%; border-collapse: collapse; font-size: 0.8rem; }
    th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #f1f5f9; white-space: nowrap; }
    thead th { background: #f8fafc; color: #374151; font-weight: 600; }
    .mono { font-family: monospace; }
    .small { font-size: 0.76rem; color: #4b5563; max-width: 240px; overflow: hidden; text-overflow: ellipsis; }
    .status-badge {
      display: inline-block; padding: 2px 8px; border-radius: 999px;
      font-size: 0.72rem; font-weight: 700; background: #f1f5f9; color: #334155;
    }
    .status-badge[data-status="APPROVED"] { background: #dcfce7; color: #166534; }
    .status-badge[data-status="PENDING"] { background: #fef3c7; color: #92400e; }
    .status-badge[data-status="REJECTED"],
    .status-badge[data-status="REVOKED"],
    .status-badge[data-status="EXPIRED"] { background: #fee2e2; color: #991b1b; }
  `],
})
export class BreakGlassPanelComponent implements OnInit {
  private readonly api = inject(SaffronApiService);

  @Input() dbTarget = 'sql/sqlite/saffron_bank.db';

  showForm = signal<boolean>(false);
  submitting = signal<boolean>(false);
  feedback = signal<{ type: 'ok' | 'err'; text: string } | null>(null);
  policy = signal<PolicyResponse | null>(null);
  grants = signal<BreakGlassGrant[]>([]);

  customerId = signal<string>('');
  selectedTable = signal<string>('customers');
  selectedColumns = signal<string[]>([]);
  reason = signal<string>('');
  durationMinutes = signal<number>(15);

  tableNames = computed<string[]>(() => {
    const pol = this.policy();
    return pol ? Object.keys(pol.tables).sort() : ['customers', 'kyc_records', 'accounts', 'cards', 'international_customers'];
  });

  availableColumns = computed<Array<{ name: string; pii: string | null }>>(() => {
    const pol = this.policy();
    const t = this.selectedTable();
    if (!pol || !pol.tables[t]) return [];
    return Object.values(pol.tables[t].columns).map((c) => ({
      name: c.column,
      pii: c.pii_type,
    }));
  });

  ngOnInit(): void {
    this.api.getPolicy(this.dbTarget).subscribe({
      next: (pol) => {
        this.policy.set(pol);
        if (pol.tables['customers']) {
          this.selectedTable.set('customers');
        }
      },
    });
    this.loadGrants();
  }

  toggleForm(): void {
    this.showForm.set(!this.showForm());
  }

  onTableChange(tbl: string): void {
    this.selectedTable.set(tbl);
    this.selectedColumns.set([]);
  }

  toggleColumn(colName: string): void {
    const curr = this.selectedColumns();
    if (curr.includes(colName)) {
      this.selectedColumns.set(curr.filter((c) => c !== colName));
    } else {
      this.selectedColumns.set([...curr, colName]);
    }
  }

  loadGrants(): void {
    this.api.listBreakGlass().subscribe({
      next: (res) => this.grants.set(res.grants),
    });
  }

  submitRequest(): void {
    if (!this.customerId().trim()) {
      this.feedback.set({ type: 'err', text: 'Please enter a Customer ID.' });
      return;
    }
    if (this.selectedColumns().length === 0) {
      this.feedback.set({ type: 'err', text: 'Please select at least one sensitive column.' });
      return;
    }
    this.submitting.set(true);
    this.feedback.set(null);
    this.api
      .requestBreakGlass(
        this.customerId(),
        this.selectedTable(),
        this.selectedColumns(),
        this.reason(),
        this.durationMinutes(),
      )
      .subscribe({
        next: (res) => {
          this.submitting.set(false);
          this.showForm.set(false);
          this.reason.set('');
          this.selectedColumns.set([]);
          this.feedback.set({
            type: 'ok',
            text: `Break-Glass request ${res.grant.grant_id} submitted (${res.grant.status}). Waiting for Admin approval.`,
          });
          this.loadGrants();
        },
        error: (err) => {
          this.submitting.set(false);
          this.feedback.set({
            type: 'err',
            text: err?.error?.detail || 'Failed to submit Break-Glass request.',
          });
        },
      });
  }
}
