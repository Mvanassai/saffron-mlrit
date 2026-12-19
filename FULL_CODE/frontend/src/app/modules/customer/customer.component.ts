import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  AccountCreatePayload,
  AccountCreateResponse,
  BranchItem,
  CustomerPortfolioResponse,
  SaffronApiService,
} from '../../api.service';
import { AuthService } from '../../auth.service';

@Component({
  selector: 'app-customer-module',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <div class="cust-shell">
      <!-- CUSTOMER PORTAL HEADER -->
      <header class="cust-header">
        <div class="ch-left">
          <img src="saffron-logo.png" alt="Saffron Bank Ltd" class="ch-logo" />
          <div>
            <strong>Saffron Bank Ltd — Customer Banking Portal</strong>
          </div>
        </div>

        <div class="ch-right">
          <div class="user-chip">
            <span class="uc-name">{{ auth.currentUser()?.display_name }} ({{ auth.currentUser()?.username }})</span>
            @if (linkedCustomerId()) {
              <code class="cid-pill">{{ linkedCustomerId() }}</code>
            } @else {
              <span class="uc-unlinked">No account linked</span>
            }
          </div>
          <a routerLink="/" class="ch-btn ghost">&larr; Landing Page</a>
          <button type="button" class="ch-btn dark" (click)="signOut()">Sign Out</button>
        </div>
      </header>

      <!-- NAVIGATION TABS -->
      <nav class="cust-tabs">
        <button type="button" [class.active]="activeTab() === 'overview'" (click)="activeTab.set('overview')">
          Accounts &amp; Cards Overview
        </button>
        <button type="button" [class.active]="activeTab() === 'open'" (click)="activeTab.set('open')">
          + Open New Bank Account
        </button>
        <button type="button" [class.active]="activeTab() === 'kyc'" (click)="activeTab.set('kyc')">
          KYC &amp; Profile
        </button>
        <button type="button" [class.active]="activeTab() === 'activity'" (click)="activeTab.set('activity')">
          Transactions, Loans &amp; Tickets
        </button>
      </nav>

      <!-- TAB 1: OVERVIEW (ACCOUNTS & CARDS) -->
      @if (activeTab() === 'overview') {
        <section class="panel">
          <div class="lookup-bar">
            <input
              type="text"
              [ngModel]="lookupId()"
              (ngModelChange)="lookupId.set($event)"
              placeholder="Enter Customer ID (e.g. CIF-007IS5OP)"
            />
            <button type="button" class="btn primary" (click)="loadPortfolio()" [disabled]="portfolioLoading()">
              {{ portfolioLoading() ? 'Loading...' : 'Load My Portfolio' }}
            </button>
            <button type="button" class="btn secondary" (click)="activeTab.set('open')">
              + Open New Bank Account
            </button>
          </div>

          @if (portfolioError(); as err) {
            <div class="banner error">{{ err }}</div>
          }

          @if (!portfolioData()?.customer) {
            <div class="empty-hero">
              <h3>Open Your Saffron Bank Account in Minutes</h3>
              <p>
                You don't have a linked bank account loaded yet. Click <strong>Open New Bank Account</strong> to create
                your Customer Profile, KYC record, Bank Account, and Linked Debit Card — saved automatically to both the
                SQL database and all linked CSV files.
              </p>
              <button type="button" class="btn primary" (click)="activeTab.set('open')">
                Open New Bank Account &rarr;
              </button>
            </div>
          } @else {
            @if (portfolioData(); as p) {
              <div class="hero-summary">
                <div class="balance-card">
                  <span class="eyebrow">TOTAL PORTFOLIO BALANCE</span>
                  <div class="big-bal">{{ formatInr(totalBalance()) }}</div>
                  <div class="bal-pills">
                    <span>{{ p.accounts.length }} Account(s)</span>
                    <span>{{ p.cards.length }} Card(s)</span>
                    <span>KYC: {{ p.kyc[0]?.['kyc_status'] || 'PENDING' }}</span>
                  </div>
                </div>

                <div class="profile-summary">
                  <h3>{{ p.customer!['cust_nm'] }}</h3>
                  <p class="muted">
                    Customer ID: <code>{{ p.customer!['customer_id'] }}</code> &middot; {{ p.customer!['segment'] }}
                  </p>
                  <div class="kv-grid">
                    <div><span>Mobile</span><strong>{{ p.customer!['mob_no'] }}</strong></div>
                    <div><span>Email</span><strong>{{ p.customer!['emailid'] || '-' }}</strong></div>
                    <div><span>City / State</span><strong>{{ p.customer!['city'] }}, {{ p.customer!['state'] }}</strong></div>
                    <div><span>Home Branch</span><strong>{{ p.customer!['home_branch'] }}</strong></div>
                  </div>
                </div>
              </div>

              @if (p.accounts.length > 0) {
                <h3 class="subhead">My Bank Accounts</h3>
                <div class="cards-grid">
                  @for (a of p.accounts; track a['account_no']) {
                    <div class="acct-card">
                      <div class="acct-top">
                        <span class="pill-type">{{ a['acct_type'] }}</span>
                        <span class="pill-status">{{ a['acct_status'] }}</span>
                      </div>
                      <div class="acct-bal">{{ formatInr(a['curr_bal']) }}</div>
                      <div class="acct-meta mono">A/C: {{ a['account_no'] }} &middot; IFSC: {{ a['ifsc'] }}</div>
                      <div class="acct-meta">Opened: {{ a['open_dt'] }} &middot; Interest: {{ a['int_rate_pct'] }}%</div>
                    </div>
                  }
                </div>
              }

              @if (p.cards.length > 0) {
                <h3 class="subhead">My Debit &amp; Credit Cards</h3>
                <div class="cards-grid">
                  @for (c of p.cards; track c['CARD_REF']) {
                    <div class="visual-card">
                      <div class="vc-top">
                        <span>{{ c['CARD_NETWORK'] }} {{ c['CARD_TYPE'] }}</span>
                        <span>{{ c['CARD_STATUS'] }}</span>
                      </div>
                      <div class="vc-num mono">{{ formatCardNumber(c['CARD_NO']) }}</div>
                      <div class="vc-bottom">
                        <div>
                          <small>CARDHOLDER</small>
                          <strong>{{ c['NAME_ON_CARD'] }}</strong>
                        </div>
                        <div>
                          <small>EXP</small>
                          <strong>{{ c['EXP_MM'] }}/{{ c['EXP_YYYY'] }}</strong>
                        </div>
                      </div>
                    </div>
                  }
                </div>
              }
            }
          }
        </section>
      }

      <!-- TAB 2: OPEN NEW BANK ACCOUNT (WRITES TO DB + LINKED CSVs) -->
      @if (activeTab() === 'open') {
        <section class="panel">
          <div class="panel-head">
            <h2>Open New Saffron Bank Account</h2>
            <p class="muted">
              All fields match <code>customers.csv</code>, <code>kyc_records.csv</code>, <code>accounts.csv</code>,
              <code>cards.csv</code>, and <code>international_customers.csv</code>. Submitting writes directly to both
              the database and all linked CSV files.
            </p>
          </div>

          <form class="onboard-form" (ngSubmit)="submitAccount()">
            <h3>1. Personal &amp; Contact Details (customers.csv)</h3>
            <div class="form-grid">
              <label>Full Name (cust_nm) * <input type="text" name="cust_nm" [(ngModel)]="form.cust_nm" required /></label>
              <label>
                Gender
                <select name="gender" [(ngModel)]="form.gender">
                  <option value="">Unspecified</option>
                  <option value="M">M</option>
                  <option value="F">F</option>
                  <option value="O">O</option>
                </select>
              </label>
              <label>Date of Birth (dob_dt) * <input type="date" name="dob_dt" [(ngModel)]="form.dob_dt" required /></label>
              <label>Mobile Number (mob_no) * <input type="text" name="mob_no" [(ngModel)]="form.mob_no" placeholder="+91-9000012345" required /></label>
              <label>Alternate Mobile (alt_mob) <input type="text" name="alt_mob" [(ngModel)]="form.alt_mob" /></label>
              <label>Email ID (emailid) <input type="email" name="emailid" [(ngModel)]="form.emailid" /></label>
              <label>Father's Name (pita_nm) <input type="text" name="pita_nm" [(ngModel)]="form.pita_nm" /></label>
              <label>Occupation <input type="text" name="occupation" [(ngModel)]="form.occupation" /></label>
              <label>Preferred Language <input type="text" name="preferred_lang" [(ngModel)]="form.preferred_lang" /></label>
              <label class="span-2">Address Line 1 (addr_line1) * <input type="text" name="addr_line1" [(ngModel)]="form.addr_line1" required /></label>
              <label>Address Line 2 <input type="text" name="addr_line2" [(ngModel)]="form.addr_line2" /></label>
              <label>City * <input type="text" name="city" [(ngModel)]="form.city" required /></label>
              <label>State * <input type="text" name="state" [(ngModel)]="form.state" required /></label>
              <label>Pincode (6 digits) * <input type="text" name="pincode" [(ngModel)]="form.pincode" maxlength="6" required /></label>
              <label>
                Segment *
                <select name="segment" [(ngModel)]="form.segment">
                  @for (s of segments; track s) {
                    <option [value]="s">{{ s }}</option>
                  }
                </select>
              </label>
              <label>
                Risk Category
                <select name="risk_cat" [(ngModel)]="form.risk_cat">
                  @for (rc of riskCategories; track rc) {
                    <option [value]="rc">{{ rc }}</option>
                  }
                </select>
              </label>
            </div>

            <h3>2. KYC Verification Details (kyc_records.csv)</h3>
            <div class="form-grid">
              <label>PAN Number <input type="text" name="pan_no" [(ngModel)]="form.pan_no" maxlength="10" placeholder="ABCDE0000F" /></label>
              <label>Aadhaar (12 digits) <input type="text" name="aadhaar_no" [(ngModel)]="form.aadhaar_no" maxlength="14" placeholder="2345 6789 0123" /></label>
              <label>
                OVD Type
                <select name="ovd_type" [(ngModel)]="form.ovd_type">
                  @for (o of ovdTypes; track o) {
                    <option [value]="o">{{ o }}</option>
                  }
                </select>
              </label>
              <label>
                KYC Mode
                <select name="kyc_mode" [(ngModel)]="form.kyc_mode">
                  @for (km of kycModes; track km) {
                    <option [value]="km">{{ km }}</option>
                  }
                </select>
              </label>
            </div>

            <h3>3. Branch, Bank Account &amp; Debit Card (accounts.csv &amp; cards.csv)</h3>
            <div class="form-grid">
              <label class="span-2">
                Home Branch *
                <select name="home_branch" [(ngModel)]="form.home_branch">
                  @for (b of branches(); track b.branch_code) {
                    <option [value]="b.branch_code">{{ b.branch_nm }} ({{ b.city }}, {{ b.state }}) — {{ b.branch_code }} / {{ b.ifsc }}</option>
                  }
                </select>
              </label>
              <label>
                Account Type *
                <select name="acct_type" [(ngModel)]="form.acct_type">
                  @for (at of accountTypes; track at) {
                    <option [value]="at">{{ at }}</option>
                  }
                </select>
              </label>
              <label>Initial Deposit (INR) * <input type="number" name="curr_bal" [(ngModel)]="form.curr_bal" min="0" /></label>
              <label>Nominee Name <input type="text" name="nominee_nm" [(ngModel)]="form.nominee_nm" /></label>
              <label>Nominee Relationship <input type="text" name="nominee_rel" [(ngModel)]="form.nominee_rel" /></label>
              <label class="checkbox-label">
                <input type="checkbox" name="issue_debit_card" [(ngModel)]="form.issue_debit_card" />
                Issue Linked Debit Card (cards.csv)
              </label>
              <label>
                Card Network
                <select name="card_network" [(ngModel)]="form.card_network">
                  @for (cn of cardNetworks; track cn) {
                    <option [value]="cn">{{ cn }}</option>
                  }
                </select>
              </label>
            </div>

            <h3>4. NRI / US Resident Details (international_customers.csv)</h3>
            <label class="checkbox-label">
              <input type="checkbox" name="is_nri" [(ngModel)]="form.is_nri" />
              Customer is a US Resident / NRI (required if Segment is NRI or Account Type is NRE/NRO)
            </label>
            @if (form.is_nri || form.segment === 'NRI' || form.acct_type === 'NRE' || form.acct_type === 'NRO') {
              <div class="form-grid">
                <label>US SSN <input type="text" name="ssn" [(ngModel)]="form.ssn" placeholder="935-22-8793" /></label>
                <label>US Phone <input type="text" name="us_phone" [(ngModel)]="form.us_phone" placeholder="+1 (510) 555-0165" /></label>
                <label>
                  Residency Status
                  <select name="residency_status" [(ngModel)]="form.residency_status">
                    @for (rs of residencyStatuses; track rs) {
                      <option [value]="rs">{{ rs }}</option>
                    }
                  </select>
                </label>
                <label>US Address <input type="text" name="us_addr" [(ngModel)]="form.us_addr" /></label>
                <label>US City <input type="text" name="us_city" [(ngModel)]="form.us_city" /></label>
                <label>US State (2-letter) <input type="text" name="us_state" [(ngModel)]="form.us_state" maxlength="2" /></label>
                <label>US ZIP <input type="text" name="us_zip" [(ngModel)]="form.us_zip" /></label>
                <label>
                  Tax Form
                  <select name="tax_form" [(ngModel)]="form.tax_form">
                    @for (tf of taxForms; track tf) {
                      <option [value]="tf">{{ tf }}</option>
                    }
                  </select>
                </label>
              </div>
            }

            <div class="action-row">
              <button type="submit" class="btn primary" [disabled]="creating()">
                {{ creating() ? 'Saving to DB & CSVs...' : 'Create Bank Account (Save to DB & CSVs)' }}
              </button>
            </div>
          </form>

          @if (createError(); as cerr) {
            <div class="banner error">{{ cerr }}</div>
          }
          @if (createResult(); as cres) {
            <div class="banner success">
              Account created &amp; saved to DB + CSVs!
              <strong>Customer ID:</strong> {{ cres.customer_id }} &middot;
              <strong>Account No:</strong> {{ cres.account_no }} &middot;
              <strong>IFSC:</strong> {{ cres.ifsc }} &middot;
              <strong>KYC ID:</strong> {{ cres.kyc_id }}
              @if (cres.card_no) {
                &middot; <strong>Card:</strong> {{ cres.card_no }}
              }
            </div>
          }
        </section>
      }

      <!-- TAB 3: KYC & PROFILE -->
      @if (activeTab() === 'kyc') {
        <section class="panel">
          <div class="panel-head">
            <h2>KYC Verification &amp; Customer Profile</h2>
            <p class="muted">Inspect your verified KYC records, OVD status, and linked customer profile.</p>
          </div>

          @if (!portfolioData()?.customer) {
            <p class="muted">Load a Customer ID in the Overview tab or open a new bank account first.</p>
          } @else {
            @if (portfolioData(); as p) {
              @if (p.kyc.length > 0) {
                <h3 class="subhead">KYC Records (kyc_records)</h3>
                <div class="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        @for (k of objectKeys(p.kyc[0]); track k) {
                          <th>{{ k }}</th>
                        }
                      </tr>
                    </thead>
                    <tbody>
                      @for (row of p.kyc; track $index) {
                        <tr>
                          @for (k of objectKeys(p.kyc[0]); track k) {
                            <td>{{ formatCell(row[k]) }}</td>
                          }
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              }

              @if (p.customer) {
                <h3 class="subhead">Customer Record (customers)</h3>
                <div class="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        @for (k of objectKeys(p.customer); track k) {
                          <th>{{ k }}</th>
                        }
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        @for (k of objectKeys(p.customer); track k) {
                          <td>{{ formatCell(p.customer[k]) }}</td>
                        }
                      </tr>
                    </tbody>
                  </table>
                </div>
              }

              @if (p.international) {
                <h3 class="subhead">NRI / International Profile (international_customers)</h3>
                <div class="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        @for (k of objectKeys(p.international); track k) {
                          <th>{{ k }}</th>
                        }
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        @for (k of objectKeys(p.international); track k) {
                          <td>{{ formatCell(p.international[k]) }}</td>
                        }
                      </tr>
                    </tbody>
                  </table>
                </div>
              }
            }
          }
        </section>
      }

      <!-- TAB 4: TRANSACTIONS, LOANS & SUPPORT TICKETS -->
      @if (activeTab() === 'activity') {
        <section class="panel">
          <div class="panel-head">
            <h2>Transactions, Loans &amp; Support Tickets</h2>
            <p class="muted">Real-time view of your account transactions, loan applications, and support requests.</p>
          </div>

          @if (!portfolioData()?.customer) {
            <p class="muted">Load a Customer ID in the Overview tab or open a new bank account first.</p>
          } @else {
            @if (portfolioData(); as p) {
              <h3 class="subhead">Recent Transactions</h3>
              @if (p.transactions && p.transactions.length > 0) {
                <div class="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Time</th>
                        <th>Account</th>
                        <th>Type</th>
                        <th>Channel</th>
                        <th>Counterparty</th>
                        <th>Amount</th>
                        <th>Balance After</th>
                        <th>Status</th>
                        <th>Narration</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (t of p.transactions; track t['txn_id']) {
                        <tr>
                          <td class="small mono">{{ t['txn_ts'] }}</td>
                          <td class="mono">{{ t['account_no'] }}</td>
                          <td>
                            <span class="txn-pill" [class.cr]="t['dr_cr'] === 'CR'" [class.dr]="t['dr_cr'] === 'DR'">
                              {{ t['dr_cr'] }}
                            </span>
                          </td>
                          <td>{{ t['channel'] }}</td>
                          <td>{{ t['counterparty'] }}</td>
                          <td><strong>{{ formatInr(t['amount_inr']) }}</strong></td>
                          <td>{{ formatInr(t['bal_after']) }}</td>
                          <td>{{ t['txn_status'] }}</td>
                          <td class="small">{{ t['narration'] }}</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              } @else {
                <p class="muted">No transactions recorded for your accounts yet.</p>
              }

              <h3 class="subhead">Loan Applications</h3>
              @if (p.loans && p.loans.length > 0) {
                <div class="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        @for (k of objectKeys(p.loans[0]); track k) {
                          <th>{{ k }}</th>
                        }
                      </tr>
                    </thead>
                    <tbody>
                      @for (row of p.loans; track $index) {
                        <tr>
                          @for (k of objectKeys(p.loans[0]); track k) {
                            <td>{{ formatCell(row[k]) }}</td>
                          }
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              } @else {
                <p class="muted">No loan applications found.</p>
              }

              <h3 class="subhead">Support Tickets</h3>
              @if (p.tickets && p.tickets.length > 0) {
                <div class="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        @for (k of objectKeys(p.tickets[0]); track k) {
                          <th>{{ k }}</th>
                        }
                      </tr>
                    </thead>
                    <tbody>
                      @for (row of p.tickets; track $index) {
                        <tr>
                          @for (k of objectKeys(p.tickets[0]); track k) {
                            <td>{{ formatCell(row[k]) }}</td>
                          }
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              } @else {
                <p class="muted">No support tickets found.</p>
              }
            }
          }
        </section>
      }
    </div>
  `,
  styles: [`
    .cust-shell { max-width: 1360px; margin: 0 auto; padding: 20px 24px 48px; }
    .cust-header {
      display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 16px;
      background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 14px 22px; margin-bottom: 18px;
      box-shadow: 0 6px 20px rgba(0, 56, 116, 0.05);
    }
    .ch-left { display: flex; align-items: center; gap: 14px; }
    .ch-logo { height: 42px; width: auto; display: block; object-fit: contain; }
    .ch-left strong { display: block; font-size: 1.05rem; color: #003874; }
    .ch-sub { display: block; font-size: 0.8rem; color: #64748b; }
    .cid-pill { background: #eff6ff; color: #1d4ed8; padding: 2px 8px; border-radius: 999px; font-weight: 700; }
    .ch-right { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
    .user-chip {
      display: inline-flex; align-items: center; gap: 8px; background: #f8fafc;
      border: 1px solid #e2e8f0; border-radius: 999px; padding: 6px 12px; font-size: 0.82rem; color: #003874;
    }
    .uc-name { font-weight: 600; }
    .uc-unlinked { font-size: 0.76rem; color: #64748b; }
    .ch-btn { text-decoration: none; border: none; border-radius: 999px; padding: 9px 16px; font-size: 0.83rem; font-weight: 600; cursor: pointer; }
    .ch-btn.ghost { background: #f1f5f9; color: #003874; border: 1px solid #cbd5e1; }
    .ch-btn.dark { background: #003874; color: #ffffff; }

    .cust-tabs { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 16px; }
    .cust-tabs button {
      background: #ffffff; color: #475569; border: 1px solid #cbd5e1; border-radius: 999px;
      padding: 9px 18px; font-size: 0.86rem; font-weight: 600; cursor: pointer;
    }
    .cust-tabs button.active { background: #ed1c24; color: #ffffff; border-color: #ed1c24; }

    .panel { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 22px; }
    .panel-head h2 { margin: 0 0 4px; font-size: 1.15rem; color: #003874; }
    .muted { color: #64748b; font-size: 0.86rem; }

    .lookup-bar { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 18px; }
    .lookup-bar input { flex: 1; min-width: 240px; max-width: 340px; padding: 9px 12px; border-radius: 10px; border: 1px solid #cbd5e1; background: #f8fafc; }
    .btn { border: none; border-radius: 999px; padding: 9px 18px; font-size: 0.85rem; font-weight: 600; cursor: pointer; }
    .btn.primary { background: #ed1c24; color: #ffffff; }
    .btn.secondary { background: #003874; color: #ffffff; }
    .btn:disabled { opacity: 0.6; cursor: not-allowed; }

    .empty-hero { background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 14px; padding: 32px; text-align: center; }
    .empty-hero h3 { margin: 0 0 8px; color: #003874; }
    .empty-hero p { max-width: 620px; margin: 0 auto 18px; color: #475569; font-size: 0.9rem; line-height: 1.55; }

    .hero-summary { display: grid; grid-template-columns: 1fr 1.2fr; gap: 16px; margin-bottom: 22px; }
    .balance-card { background: linear-gradient(135deg, #003874 0%, #050a18 100%); color: #ffffff; border-radius: 16px; padding: 24px; }
    .eyebrow { font-size: 0.72rem; letter-spacing: 0.08em; opacity: 0.8; font-weight: 700; }
    .big-bal { font-size: 2.1rem; font-weight: 800; margin: 8px 0 14px; }
    .bal-pills { display: flex; flex-wrap: wrap; gap: 8px; }
    .bal-pills span { background: rgba(255,255,255,0.16); padding: 4px 10px; border-radius: 999px; font-size: 0.76rem; }

    .profile-summary { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 16px; padding: 20px; }
    .profile-summary h3 { margin: 0 0 4px; font-size: 1.2rem; color: #003874; }
    .kv-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 12px; font-size: 0.83rem; }
    .kv-grid span { display: block; color: #64748b; font-size: 0.74rem; }

    .subhead { margin: 20px 0 10px; font-size: 1rem; color: #003874; }
    .cards-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 14px; margin-bottom: 18px; }
    .acct-card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 14px; padding: 16px; }
    .acct-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
    .pill-type { background: #dbeafe; color: #1d4ed8; padding: 3px 10px; border-radius: 999px; font-size: 0.73rem; font-weight: 700; }
    .pill-status { background: #d1fae5; color: #047857; padding: 3px 10px; border-radius: 999px; font-size: 0.73rem; font-weight: 700; }
    .acct-bal { font-size: 1.35rem; font-weight: 700; color: #003874; margin-bottom: 6px; }
    .acct-meta { font-size: 0.76rem; color: #64748b; }

    .visual-card {
      background: radial-gradient(circle at 80% 75%, #8b0e16 0%, #00234d 60%, #050a18 100%);
      color: #ffffff; border-radius: 16px; padding: 20px; display: flex; flex-direction: column; justify-content: space-between; min-height: 145px;
    }
    .vc-top, .vc-bottom { display: flex; justify-content: space-between; font-size: 0.76rem; }
    .vc-num { font-size: 1.1rem; letter-spacing: 0.1em; margin: 16px 0; }
    .vc-bottom small { display: block; font-size: 0.62rem; opacity: 0.75; }

    .onboard-form h3 { margin: 20px 0 10px; font-size: 0.98rem; color: #003874; }
    .form-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
    .form-grid label { display: flex; flex-direction: column; gap: 4px; font-size: 0.8rem; font-weight: 600; color: #334155; }
    .form-grid input, .form-grid select { padding: 8px 10px; border-radius: 9px; border: 1px solid #cbd5e1; background: #f8fafc; font-size: 0.85rem; }
    .span-2 { grid-column: span 2; }
    .checkbox-label { display: flex !important; flex-direction: row !important; align-items: center; gap: 8px; color: #0f172a !important; margin-top: 8px; font-size: 0.85rem; font-weight: 600; }
    .action-row { margin-top: 18px; }

    .banner { padding: 11px 14px; border-radius: 10px; margin-top: 14px; font-size: 0.88rem; }
    .banner.success { background: #ecfdf5; border: 1px solid #a7f3d0; color: #065f46; }
    .banner.error { background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; }

    .table-wrap { overflow-x: auto; border: 1px solid #e2e8f0; border-radius: 12px; margin-bottom: 16px; }
    table { width: 100%; border-collapse: collapse; font-size: 0.83rem; }
    th, td { text-align: left; padding: 9px 12px; border-bottom: 1px solid #f1f5f9; white-space: nowrap; }
    thead th { background: #f8fafc; color: #334155; font-weight: 600; }
    .mono { font-family: monospace; }
    .small { font-size: 0.77rem; color: #64748b; max-width: 320px; overflow: hidden; text-overflow: ellipsis; }
    .txn-pill { padding: 2px 8px; border-radius: 999px; font-size: 0.72rem; font-weight: 700; }
    .txn-pill.cr { background: #d1fae5; color: #047857; }
    .txn-pill.dr { background: #fee2e2; color: #b91c1c; }
  `],
})
export class CustomerModuleComponent implements OnInit {
  private readonly api = inject(SaffronApiService);
  private readonly router = inject(Router);
  readonly auth = inject(AuthService);

  readonly segments = ['Salaried', 'Retail', 'Senior Citizen', 'Self-Employed', 'Premium', 'Student', 'NRI'];
  readonly riskCategories = ['LOW', 'MEDIUM', 'HIGH'];
  readonly ovdTypes = ['Aadhaar', 'Passport', 'Driving Licence', 'Voter ID', 'NREGA Job Card'];
  readonly kycModes = ['In-Person', 'Aadhaar OTP', 'CKYC Download', 'DigiLocker', 'Video KYC'];
  readonly accountTypes = ['SAVINGS', 'SALARY', 'CURRENT', 'NRE', 'NRO', 'FD', 'RD'];
  readonly cardNetworks = ['VISA', 'MASTERCARD'];
  readonly residencyStatuses = ['H-1B', 'US Citizen', 'Green Card Holder', 'L-1', 'F-1 Student'];
  readonly taxForms = ['W-9', 'W-8BEN'];

  dbTarget = 'sql/sqlite/saffron_bank.db';
  activeTab = signal<'overview' | 'open' | 'kyc' | 'activity'>('overview');

  branches = signal<BranchItem[]>([]);
  lookupId = signal<string>('');
  linkedCustomerId = signal<string>('');
  portfolioLoading = signal<boolean>(false);
  portfolioData = signal<CustomerPortfolioResponse | null>(null);
  portfolioError = signal<string | null>(null);

  creating = signal<boolean>(false);
  createResult = signal<AccountCreateResponse | null>(null);
  createError = signal<string | null>(null);

  totalBalance = computed<number>(() => {
    const accounts = this.portfolioData()?.accounts ?? [];
    return accounts.reduce((sum, a) => sum + (Number(a['curr_bal']) || 0), 0);
  });

  form: AccountCreatePayload = {
    cust_nm: '',
    dob_dt: '1995-01-15',
    mob_no: '',
    addr_line1: '',
    city: '',
    state: '',
    pincode: '',
    home_branch: '',
    segment: 'Retail',
    risk_cat: 'LOW',
    gender: '',
    emailid: '',
    addr_line2: '',
    pita_nm: '',
    alt_mob: '',
    occupation: '',
    preferred_lang: 'English',
    existing_customer_id: '',
    pan_no: '',
    aadhaar_no: '',
    ovd_type: 'Aadhaar',
    kyc_mode: 'In-Person',
    is_nri: false,
    ssn: '',
    us_addr: '',
    us_city: '',
    us_state: '',
    us_zip: '',
    us_phone: '',
    residency_status: 'H-1B',
    fatca_flag: 'Y',
    tax_form: 'W-9',
    tin_country: 'US',
    acct_type: 'SAVINGS',
    curr_bal: 5000,
    nominee_nm: '',
    nominee_rel: '',
    od_limit_inr: null,
    extra_info: '',
    issue_debit_card: true,
    card_network: 'VISA',
  };

  ngOnInit(): void {
    const user = this.auth.currentUser();
    if (user) {
      this.form.cust_nm = user.display_name || '';
      this.form.emailid = user.email || '';
      if (user.customer_id) {
        this.linkedCustomerId.set(user.customer_id);
        this.lookupId.set(user.customer_id);
        this.form.existing_customer_id = user.customer_id;
        this.loadPortfolio();
      } else {
        this.activeTab.set('open');
      }
    }
    this.loadBranches();
  }

  onDbChange(): void {
    this.loadBranches();
    if (this.lookupId().trim()) {
      this.loadPortfolio();
    }
  }

  loadBranches(): void {
    this.api.getBranches(this.dbTarget).subscribe({
      next: (res) => {
        this.branches.set(res.branches);
        if (res.branches.length > 0 && !this.form.home_branch) {
          this.form.home_branch = res.branches[0].branch_code;
        }
      },
      error: () => {},
    });
  }

  loadPortfolio(): void {
    const cid = this.lookupId().trim();
    if (!cid) return;
    this.portfolioLoading.set(true);
    this.portfolioError.set(null);
    this.api.getCustomerSummary(cid, this.dbTarget).subscribe({
      next: (res) => {
        this.portfolioLoading.set(false);
        this.portfolioData.set(res);
        if (res.customer) {
          this.linkedCustomerId.set(cid);
        }
      },
      error: (err) => {
        this.portfolioLoading.set(false);
        this.portfolioError.set(err?.error?.detail || 'Could not load customer portfolio.');
      },
    });
  }

  submitAccount(): void {
    this.creating.set(true);
    this.createError.set(null);
    this.createResult.set(null);

    const user = this.auth.currentUser();
    const payload: AccountCreatePayload = {
      ...this.form,
      username: user?.username || null,
      curr_bal: Number(this.form.curr_bal) || 0,
      od_limit_inr:
        this.form.od_limit_inr !== null && Number(this.form.od_limit_inr) > 0
          ? Number(this.form.od_limit_inr)
          : null,
      db_target: this.dbTarget,
    };

    this.api.createCustomerAccount(payload).subscribe({
      next: (res) => {
        this.creating.set(false);
        this.createResult.set(res);
        this.linkedCustomerId.set(res.customer_id);
        this.lookupId.set(res.customer_id);
        this.form.existing_customer_id = res.customer_id;
        if (user) {
          this.auth.setUser({ ...user, customer_id: res.customer_id });
        }
        this.loadPortfolio();
      },
      error: (err) => {
        this.creating.set(false);
        this.createError.set(err?.error?.detail || 'Could not create bank account.');
      },
    });
  }

  signOut(): void {
    this.auth.logout();
    this.router.navigate(['/']);
  }

  objectKeys(obj: Record<string, unknown> | null | undefined): string[] {
    return obj ? Object.keys(obj) : [];
  }

  formatCell(val: unknown): string {
    if (val === null || val === undefined) return 'NULL';
    if (typeof val === 'object') return JSON.stringify(val);
    return String(val);
  }

  formatInr(val: unknown): string {
    const num = Number(val);
    if (Number.isNaN(num)) return '₹0.00';
    return '₹' + num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  formatCardNumber(val: unknown): string {
    const digits = String(val ?? '').replace(/\D/g, '');
    if (digits.length < 4) return '•••• •••• •••• ••••';
    return `•••• •••• •••• ${digits.slice(-4)}`;
  }
}
