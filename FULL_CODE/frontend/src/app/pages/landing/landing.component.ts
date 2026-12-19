import { AfterViewInit, Component, ElementRef, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { SaffronApiService, StaffRole, AuthRole } from '../../api.service';
import { AuthService } from '../../auth.service';

@Component({
  selector: 'app-landing-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <div class="bank-site">
      <!-- TOP UTILITY BAR -->
      <div class="utility-bar">
        <div class="utility-inner">
          <div class="seg-links">
            <button type="button" [class.active]="segment() === 'Personal'" (click)="segment.set('Personal')">
              Personal Banking
            </button>
            <button type="button" [class.active]="segment() === 'Business'" (click)="segment.set('Business')">
              Business Banking
            </button>
            <button type="button" [class.active]="segment() === 'Corporate'" (click)="segment.set('Corporate')">
              Corporate &amp; Compliance
            </button>
          </div>
          <div class="util-right">
            <span>60+ Branches Across India</span>
            <span>&middot;</span>
            <span>saffronbank.example</span>
            <span>&middot;</span>
            <span class="status-dot" [class.online]="apiHealthy()">
              {{ apiHealthy() ? 'Core Banking API Online' : 'Connecting...' }}
            </span>
          </div>
        </div>
      </div>

      <!-- STICKY NAVIGATION BAR -->
      <div class="pill-nav-wrap">
        <header class="pill-nav">
          <div class="pill-brand">
            <img src="saffron-logo.png" alt="Saffron Bank Ltd" class="site-logo-img" />
          </div>

          <nav class="pill-links">
            <a href="#services">Accounts &amp; Cards</a>
            <a href="#digital">Digital Banking</a>
            <a href="#emi">Loan EMI</a>
            <a href="#security">Security</a>
            <a [routerLink]="targetRoute('Support')">Support</a>
            <a [routerLink]="targetRoute('Analyst')">Analyst</a>
            <div class="nav-auth-pair">
              <button type="button" class="navy-outline-cta" (click)="openAuthModal('login')">Login</button>
              <button type="button" class="red-cta" (click)="openAuthModal('register')">Sign Up</button>
            </div>
          </nav>
        </header>
      </div>

      <!-- 1. HERO BANKING BANNER -->
      <section class="bank-hero">
        <div class="hero-grid">
          <div class="hero-copy hero-enter">
            <span class="hero-eyebrow">SAFFRON BANK LTD &middot; RETAIL &amp; DIGITAL BANKING</span>
            <h1>Trusted Banking.<br />Intelligent Data Privacy.</h1>
            <p>
              Open high-yield Savings &amp; Salary accounts, manage VISA &amp; Mastercard limits, apply for Home &amp;
              Business loans, and protect every customer record with automated PII data masking.
            </p>
            <div class="hero-bank-caption">
              <span class="caption-accent"></span>
              <p>
                <strong>Banking with Confidence:</strong> Serving 5,000+ customers across 60+ branches in India —
                every account, card, and transaction protected by real-time PII privacy controls.
              </p>
            </div>
          </div>

          <div class="hero-card-stage hero-enter delay-1">
            <div class="saffron-bank-card">
              <div class="card-top-row">
                <span class="card-brand">SAFFRON BANK</span>
                <span class="card-chip"></span>
              </div>
              <div class="card-beam">
                <span class="beam-line"></span>
                <span class="beam-dot"></span>
              </div>
              <div class="card-bottom-row">
                <span>4111 •••• •••• 1111</span>
                <span class="red-accent-tag">PLATINUM DEBIT</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- 2. CORE BANKING SERVICES STRIP -->
      <section id="services" class="services-strip">
        <div class="container">
          <div class="section-head" data-reveal>
            <h2>Everyday Banking Services</h2>
            <p>Comprehensive retail, business, and digital banking across 60+ Indian branches.</p>
          </div>

          <div class="quick-grid" data-reveal>
            <a class="quick-tile" [routerLink]="targetRoute('Support')">
              <span class="qt-icon">🏦</span>
              <strong>Savings &amp; Salary Accounts</strong>
              <small>Instant IFSC, FD &amp; RD deposits</small>
            </a>
            <a class="quick-tile" [routerLink]="targetRoute('Support')">
              <span class="qt-icon">💳</span>
              <strong>Debit &amp; Credit Cards</strong>
              <small>Luhn-verified VISA &amp; Mastercard</small>
            </a>
            <a class="quick-tile" [routerLink]="targetRoute('Analyst')">
              <span class="qt-icon">🏠</span>
              <strong>Home &amp; Personal Loans</strong>
              <small>Fast sanction &amp; transparent ROI</small>
            </a>
            <a class="quick-tile" [routerLink]="targetRoute('Analyst')">
              <span class="qt-icon">⚡</span>
              <strong>UPI, IMPS &amp; RTGS</strong>
              <small>24/7 transfers via &#64;saffronupi</small>
            </a>
            <a class="quick-tile" [routerLink]="targetRoute('Support')">
              <span class="qt-icon">🪪</span>
              <strong>Video &amp; DigiLocker KYC</strong>
              <small>PAN &amp; Aadhaar verification</small>
            </a>
            <a class="quick-tile" [routerLink]="targetRoute('Admin')">
              <span class="qt-icon">🛡️</span>
              <strong>PII Protection Engine</strong>
              <small>Admin, Support &amp; Analyst roles</small>
            </a>
          </div>
        </div>
      </section>

      <!-- 3. DIGITAL BANKING & DASHBOARD SHOWCASE -->
      <section id="digital" class="digital-showcase">
        <div class="container">
          <div class="section-head" data-reveal>
            <h2>One Bank. Complete Visibility.</h2>
            <p>Manage deposits, cards, loans, and role-based PII compliance from a unified banking platform.</p>
          </div>

          <div class="pill-tabs" data-reveal>
            @for (tab of ['Accounts & FD', 'Cards & Limits', 'Loans & EMI', 'UPI & Transfers']; track tab) {
              <button
                type="button"
                [class.active]="activeDigitalTab() === tab"
                (click)="activeDigitalTab.set($any(tab))"
              >
                {{ tab }}
              </button>
            }
          </div>

          <div class="dashboard-mockup" data-reveal style="transition-delay: 100ms">
            <aside class="mock-sidebar">
              <div class="mock-logo">S</div>
              <span class="mock-dot active"></span>
              <span class="mock-dot"></span>
              <span class="mock-dot"></span>
              <span class="mock-dot"></span>
            </aside>

            <div class="mock-main">
              <div class="mock-topbar">
                <strong>Saffron NetBanking &middot; {{ activeDigitalTab() }}</strong>
                <div class="mock-search">Search accounts, transactions, branches...</div>
                <div class="mock-avatar">SB</div>
              </div>

              <div class="mock-grid">
                <div class="mock-card">
                  <div class="mock-card-head">
                    <span>Total Account Balance</span>
                    <span class="live-tag">&bull; Active</span>
                  </div>
                  <div class="mock-big-num">&#8377;20,53,698</div>
                  <div class="mock-delta">&#9650; &#8377;1,36,849 credited this month</div>
                  <div class="mock-bar-split">
                    <span class="seg-1"></span>
                    <span class="seg-2"></span>
                    <span class="seg-3"></span>
                  </div>
                  <div class="curr-row"><span>&bull; Savings Account</span><strong>&#8377;12,84,000</strong></div>
                  <div class="curr-row"><span>&bull; Fixed Deposit (FD)</span><strong>&#8377;5,50,000</strong></div>
                  <div class="curr-row"><span>&bull; Salary Account</span><strong>&#8377;2,19,698</strong></div>
                </div>

                <div class="mock-card cashflow-card">
                  <div class="mock-card-head">
                    <span>Monthly Deposit &amp; Spend Trend</span>
                    <div class="range-pills">
                      <span>1W</span>
                      <span class="active">1M</span>
                      <span>1Y</span>
                    </div>
                  </div>
                  <svg viewBox="0 0 420 120" class="cashflow-svg">
                    <defs>
                      <linearGradient id="bankCfFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stop-color="#ed1c24" stop-opacity="0.2" />
                        <stop offset="100%" stop-color="#ed1c24" stop-opacity="0" />
                      </linearGradient>
                    </defs>
                    <path d="M 10 95 L 65 88 L 115 92 L 165 72 L 220 76 L 270 54 L 325 60 L 385 38 L 385 115 L 10 115 Z" fill="url(#bankCfFill)" />
                    <path d="M 10 95 L 65 88 L 115 92 L 165 72 L 220 76 L 270 54 L 325 60 L 385 38" fill="none" stroke="#ed1c24" stroke-width="2.2" />
                    <circle cx="325" cy="60" r="4" fill="#ffffff" stroke="#ed1c24" stroke-width="2" />
                  </svg>
                  <div class="days-row">
                    <span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span>
                  </div>
                </div>

                <div class="mock-card">
                  <div class="mock-card-head"><span>Linked Cards</span></div>
                  <div class="mini-cards-row">
                    <div class="mini-card-dark">
                      <span>SAFFRON</span>
                      <small>4111 •••• 1111</small>
                    </div>
                    <div class="mini-card-light">
                      <span>Credit</span>
                      <small>5555 •••• 4444</small>
                    </div>
                  </div>
                  <div class="spend-row">
                    <span>Monthly Card Limit Used</span>
                    <strong>&#8377;1,20,588 / &#8377;3,00,000</strong>
                  </div>
                  <div class="spend-track"><span class="spend-fill"></span></div>
                </div>

                <div class="mock-card">
                  <div class="mock-card-head"><span>Recent Banking Activity</span></div>
                  <div class="act-item">
                    <span class="act-badge red">S</span>
                    <div><strong>Salary Credit</strong><small>NEFT &middot; Today</small></div>
                    <span class="pos">+&#8377;1,82,000</span>
                  </div>
                  <div class="act-item">
                    <span class="act-badge">U</span>
                    <div><strong>Electricity Bill</strong><small>&#64;saffronupi &middot; 2h</small></div>
                    <span>-&#8377;3,450</span>
                  </div>
                  <div class="act-item">
                    <span class="act-badge">R</span>
                    <div><strong>Home Loan EMI</strong><small>Auto-Debit &middot; 1d</small></div>
                    <span>-&#8377;24,000</span>
                  </div>
                </div>

                <div class="mock-right-col">
                  <div class="mock-card">
                    <div class="mock-card-head"><span>Branch &amp; IFSC</span></div>
                    <div class="fx-rate-num">SAFF0000101</div>
                    <div class="muted-dark">60+ Branches &middot; 5,000+ Customers</div>
                  </div>
                  <div class="mock-card">
                    <div class="mock-card-head"><span>PII Compliance</span></div>
                    <strong>48 Sensitive Columns</strong>
                    <small class="muted-dark">Protected across SQLite, Postgres &amp; MySQL</small>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- 4. INTERACTIVE LOAN EMI CALCULATOR -->
      <section id="emi" class="emi-section">
        <div class="container">
          <div class="section-head" data-reveal>
            <h2>Loan &amp; EMI Calculator</h2>
            <p>Plan your Home, Personal, or Business loan with Saffron Bank Ltd.</p>
          </div>

          <div class="calc-card" data-reveal>
            <div class="calc-inputs">
              <label class="calc-lbl">Loan Amount</label>
              <div class="calc-amount-display">{{ formatInr(loanPrincipal()) }}</div>

              <div class="preset-chips">
                @for (amt of loanPresets; track amt) {
                  <button
                    type="button"
                    [class.active]="loanPrincipal() === amt"
                    (click)="loanPrincipal.set(amt)"
                  >
                    &#8377;{{ amt.toLocaleString('en-IN') }}
                  </button>
                }
              </div>

              <label class="calc-lbl">Tenure: <strong>{{ loanYears() }} Years ({{ loanMonths() }} months)</strong></label>
              <input type="range" min="1" max="20" [ngModel]="loanYears()" (ngModelChange)="loanYears.set(+$event)" />

              <label class="calc-lbl">Interest Rate: <strong>{{ loanRate().toFixed(1) }}% p.a.</strong></label>
              <input
                type="range"
                min="6"
                max="18"
                step="0.5"
                [ngModel]="loanRate()"
                (ngModelChange)="loanRate.set(+$event)"
              />
            </div>

            <div class="calc-result-box">
              <div class="calc-monthly">{{ formatInr(monthlyPayment()) }}</div>
              <div class="calc-monthly-sub">Estimated Monthly EMI</div>
              <div class="calc-summary-rows">
                <div><span>Principal Amount</span><strong>{{ formatInr(loanPrincipal()) }}</strong></div>
                <div><span>Total Interest Payable</span><strong>{{ formatInr(totalInterestPaid()) }}</strong></div>
              </div>
              <a class="btn-red full" [routerLink]="targetRoute('Analyst')">View Loan Portfolio (Analyst)</a>
            </div>
          </div>
        </div>
      </section>

      <!-- 5. BANKING SECURITY DO'S & DON'TS -->
      <section id="security" class="security-section">
        <div class="container">
          <div class="section-head" data-reveal>
            <h2>Banking Security: Do's &amp; Don'ts</h2>
            <p>How Saffron Bank Ltd protects customer accounts and sensitive PII data.</p>
          </div>

          <div class="dos-donts-grid">
            <div class="guideline-card dos" data-reveal>
              <h3>&#10004; Do's — Safe Banking Practices</h3>
              <ul>
                <li>Always verify the beneficiary account number and <code>SAFF0</code> IFSC before approving transfers.</li>
                <li>Complete DigiLocker or Video KYC to keep your account verified and active.</li>
                <li>Use role-based access (Admin, Support, Analyst) so staff only view data required for their role.</li>
                <li>Report lost cards or suspicious transactions immediately to Saffron Bank Support.</li>
              </ul>
            </div>
            <div class="guideline-card donts" data-reveal style="transition-delay: 100ms">
              <h3>&#10006; Don'ts — Avoid Security Risks</h3>
              <ul>
                <li>Never share your OTP, card PIN, CVV, PAN, or Aadhaar over phone, SMS, or chat.</li>
                <li>Never click unverified links claiming to update KYC or unblock your bank account.</li>
                <li>Never run unmasked bulk exports or write queries against read-only analytics endpoints.</li>
                <li>All data in this system is synthetic — never call or message any phone number in the pack.</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <!-- 6. CLOSING DARK NAVY FOOTER -->
      <footer class="bank-footer">
        <div class="container">
          <div class="footer-top" data-reveal>
            <div>
              <h2>Saffron Bank Ltd — Smart Data Masking Portal</h2>
              <p>Select your role portal to inspect PII scanning, partial masking, and hashed analytics.</p>
            </div>
            <div class="footer-cta-row">
              <a class="btn-red" routerLink="/admin/login">Admin Login</a>
              <a class="btn-navy-light" routerLink="/support/login">Support Login</a>
              <a class="btn-navy-light" routerLink="/analyst/login">Analyst Login</a>
            </div>
          </div>

          <div class="footer-bottom">
            <img src="saffron-logo.png" alt="Saffron Bank Ltd" class="footer-logo-img" />
            <div class="footer-links">
              <span>saffronbank.example</span>
              <span>&#64;saffronupi</span>
              <span>SQLite &middot; PostgreSQL &middot; MySQL</span>
            </div>
            <span>&copy; 2026 Saffron Bank Ltd</span>
          </div>
        </div>
      </footer>

      <!-- LOGIN / SIGN UP MODAL -->
      @if (authModalOpen()) {
        <div class="auth-backdrop" (click)="authModalOpen.set(false)">
          <div class="auth-card" (click)="$event.stopPropagation()">
            <div class="auth-head">
              <div>
                <img src="saffron-logo.png" alt="Saffron Bank Ltd" class="auth-logo" />
                <h3>{{ authMode() === 'login' ? 'Sign In to Saffron Bank' : 'Create Saffron Bank Account' }}</h3>
              </div>
              <button type="button" class="auth-close" (click)="authModalOpen.set(false)">&times;</button>
            </div>

            <div class="auth-switch">
              <button type="button" [class.active]="authMode() === 'login'" (click)="authMode.set('login'); authError.set(null)">
                Login
              </button>
              <button type="button" [class.active]="authMode() === 'register'" (click)="authMode.set('register'); authError.set(null)">
                Sign Up
              </button>
            </div>

            @if (authError(); as err) {
              <div class="auth-error">{{ err }}</div>
            }

            @if (authMode() === 'login') {
              <form (ngSubmit)="submitLogin()" class="auth-form">
                <label>
                  Username
                  <input type="text" name="loginUser" [(ngModel)]="loginUser" placeholder="e.g. admin_anita" required />
                </label>
                <label>
                  Password
                  <input type="password" name="loginPass" [(ngModel)]="loginPass" placeholder="Enter password" required />
                </label>
                <button type="submit" class="btn-red full" [disabled]="authLoading()">
                  {{ authLoading() ? 'Signing In...' : 'Login' }}
                </button>
              </form>
              <div class="auth-demo">
                <span>Quick Fill (password: <code>saffron123</code>):</span>
                <div class="demo-row">
                  <button type="button" (click)="fillDemo('admin_anita')">Admin</button>
                  <button type="button" (click)="fillDemo('support_ravi')">Support</button>
                  <button type="button" (click)="fillDemo('analyst_kavya')">Analyst</button>
                </div>
              </div>
            } @else {
              <form (ngSubmit)="submitRegister()" class="auth-form">
                <label>
                  Role
                  <select name="regRole" [(ngModel)]="regRole">
                    <option value="Customer">Customer</option>
                    <option value="Admin">Admin</option>
                    <option value="Support">Support</option>
                    <option value="Analyst">Analyst</option>
                  </select>
                </label>
                <label>
                  Username
                  <input type="text" name="regUser" [(ngModel)]="regUser" placeholder="e.g. priya.analyst" required />
                </label>
                <label>
                  Full Name
                  <input type="text" name="regName" [(ngModel)]="regName" placeholder="e.g. Priya Nair" required />
                </label>
                <label>
                  Email
                  <input type="email" name="regEmail" [(ngModel)]="regEmail" placeholder="priya@saffronbank.example" required />
                </label>
                <label>
                  Password (min 6 chars)
                  <input type="password" name="regPass" [(ngModel)]="regPass" required />
                </label>
                <button type="submit" class="btn-red full" [disabled]="authLoading()">
                  {{ authLoading() ? 'Creating Account...' : 'Sign Up & Enter Portal' }}
                </button>
              </form>
            }
          </div>
        </div>
      }
    </div>
  `,
  styles: [`
    @keyframes heroFadeUp {
      from { opacity: 0; transform: translateY(22px) scale(0.985); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }
    @keyframes beamSweep {
      0% { transform: translateX(-45%); opacity: 0.35; }
      50% { transform: translateX(35%); opacity: 1; }
      100% { transform: translateX(-45%); opacity: 0.35; }
    }

    .hero-enter { animation: heroFadeUp 0.8s cubic-bezier(0.22, 1, 0.36, 1) both; }
    .hero-enter.delay-1 { animation-delay: 0.14s; }
    [data-reveal] {
      opacity: 0; transform: translateY(26px);
      transition: opacity 0.7s cubic-bezier(0.22, 1, 0.36, 1), transform 0.7s cubic-bezier(0.22, 1, 0.36, 1);
    }
    [data-reveal].in-view { opacity: 1; transform: translateY(0); }

    .bank-site { background: #f8fafc; color: #0b1f3a; }
    .container { max-width: 1180px; margin: 0 auto; padding: 0 24px; }

    /* UTILITY BAR */
    .utility-bar { background: #003874; color: #e2e8f0; font-size: 0.78rem; padding: 7px 24px; }
    .utility-inner { max-width: 1180px; margin: 0 auto; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; }
    .seg-links { display: flex; gap: 6px; }
    .seg-links button { background: transparent; border: none; color: #cbd5e1; padding: 4px 12px; border-radius: 999px; font-size: 0.76rem; font-weight: 600; cursor: pointer; }
    .seg-links button.active { background: #ed1c24; color: #ffffff; }
    .util-right { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; color: #cbd5e1; }
    .status-dot { color: #fca5a5; font-weight: 600; }
    .status-dot.online { color: #6ee7b7; }

    /* STICKY PILL NAVBAR */
    .pill-nav-wrap { position: sticky; top: 12px; z-index: 50; display: flex; justify-content: center; padding: 0 20px; margin-top: 12px; }
    .pill-nav {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 20px;
      padding: 8px 14px 8px 20px; background: rgba(255, 255, 255, 0.96); backdrop-filter: blur(14px);
      border: 1px solid rgba(0, 56, 116, 0.12); border-radius: 999px;
      box-shadow: 0 10px 30px rgba(0, 56, 116, 0.1); max-width: 980px; width: 100%;
    }
    .site-logo-img { height: 34px; width: auto; display: block; object-fit: contain; }
    .pill-links { display: flex; flex-wrap: wrap; align-items: center; gap: 16px; }
    .pill-links a { color: #0b1f3a; text-decoration: none; font-size: 0.84rem; font-weight: 600; }
    .pill-links a:hover { color: #ed1c24; }
    .nav-auth-pair { display: inline-flex; align-items: center; gap: 8px; }
    .navy-outline-cta {
      background: #ffffff; color: #003874; border: 1.5px solid #003874; border-radius: 999px;
      padding: 7px 16px; font-size: 0.82rem; font-weight: 700; cursor: pointer;
    }
    .navy-outline-cta:hover { background: #f1f5f9; }
    .red-cta {
      border: none; background: #ed1c24; color: #ffffff !important; border-radius: 999px;
      padding: 8px 18px; font-size: 0.82rem; font-weight: 700; cursor: pointer;
    }

    /* AUTH MODAL */
    .auth-backdrop { position: fixed; inset: 0; background: rgba(0, 35, 77, 0.55); backdrop-filter: blur(6px); display: grid; place-items: center; padding: 20px; z-index: 200; }
    .auth-card { width: 100%; max-width: 440px; background: #ffffff; border-radius: 18px; padding: 24px; box-shadow: 0 24px 60px rgba(0,35,77,0.28); }
    .auth-head { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 14px; }
    .auth-logo { height: 34px; width: auto; display: block; margin-bottom: 8px; object-fit: contain; }
    .auth-head h3 { margin: 0; font-size: 1.15rem; color: #003874; }
    .auth-close { border: none; background: transparent; font-size: 1.4rem; cursor: pointer; color: #64748b; }
    .auth-switch { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 14px; }
    .auth-switch button { border: 1px solid #cbd5e1; background: #f8fafc; color: #003874; padding: 8px; border-radius: 999px; font-weight: 600; cursor: pointer; }
    .auth-switch button.active { background: #003874; color: #ffffff; border-color: #003874; }
    .auth-error { padding: 9px 12px; border-radius: 8px; background: #fef2f2; border: 1px solid #fecaca; color: #b91c1c; font-size: 0.82rem; margin-bottom: 12px; }
    .auth-form { display: flex; flex-direction: column; gap: 10px; }
    .auth-form label { display: flex; flex-direction: column; gap: 4px; font-size: 0.8rem; font-weight: 600; color: #334155; }
    .auth-form input, .auth-form select { padding: 9px 11px; border-radius: 9px; border: 1px solid #cbd5e1; background: #f8fafc; font-size: 0.86rem; }
    .auth-demo { margin-top: 14px; padding-top: 12px; border-top: 1px solid #e2e8f0; font-size: 0.76rem; color: #64748b; }
    .demo-row { display: flex; gap: 8px; margin-top: 8px; }
    .demo-row button { border: 1px solid #cbd5e1; background: #f8fafc; color: #003874; border-radius: 999px; padding: 5px 12px; font-size: 0.76rem; font-weight: 600; cursor: pointer; }

    /* 1. HERO BANNER */
    .bank-hero { padding: 54px 24px 72px; background: linear-gradient(135deg, #ffffff 0%, #f1f5f9 100%); }
    .hero-grid { max-width: 1180px; margin: 0 auto; display: grid; grid-template-columns: 1.25fr 1fr; gap: 36px; align-items: center; }
    .hero-eyebrow {
      display: inline-block; padding: 4px 12px; border-radius: 999px; background: rgba(237, 28, 36, 0.1);
      color: #ed1c24; font-size: 0.72rem; font-weight: 700; letter-spacing: 0.05em; margin-bottom: 14px;
    }
    .hero-copy h1 { margin: 0 0 14px; font-size: clamp(2.1rem, 4vw, 3.1rem); line-height: 1.12; color: #003874; }
    .hero-copy p { margin: 0 0 26px; font-size: 1rem; line-height: 1.6; color: #475569; max-width: 580px; }
    .hero-bank-caption {
      display: flex; align-items: stretch; gap: 12px; background: #ffffff;
      border: 1px solid #e2e8f0; border-radius: 14px; padding: 14px 18px; max-width: 580px;
      box-shadow: 0 8px 24px rgba(0, 56, 116, 0.06);
    }
    .caption-accent { width: 4px; border-radius: 4px; background: #ed1c24; flex-shrink: 0; }
    .hero-bank-caption p { margin: 0 !important; font-size: 0.9rem !important; line-height: 1.55 !important; color: #334155 !important; }
    .hero-bank-caption strong { color: #003874; }

    .btn-red, .btn-navy, .btn-outline, .btn-navy-light {
      display: inline-block; text-decoration: none; text-align: center; border-radius: 999px;
      padding: 11px 20px; font-size: 0.86rem; font-weight: 700;
    }
    .btn-red { background: #ed1c24; color: #ffffff; box-shadow: 0 8px 20px rgba(237, 28, 36, 0.25); }
    .btn-red.full { display: block; width: 100%; box-sizing: border-box; margin-top: 16px; }
    .btn-navy { background: #003874; color: #ffffff; }
    .btn-outline { background: #ffffff; color: #003874; border: 1.5px solid #003874; }
    .btn-navy-light { background: rgba(255,255,255,0.12); color: #ffffff; border: 1px solid rgba(255,255,255,0.25); }

    .hero-card-stage { display: flex; justify-content: center; }
    .saffron-bank-card {
      width: 340px; height: 210px; border-radius: 18px;
      background: radial-gradient(circle at 80% 75%, #8b0e16 0%, #00234d 55%, #050a18 100%);
      box-shadow: 0 28px 60px rgba(0, 35, 77, 0.28); padding: 22px 24px;
      display: flex; flex-direction: column; justify-content: space-between; color: #e2e8f0;
      position: relative; overflow: hidden; transition: transform 0.25s ease;
    }
    .saffron-bank-card:hover { transform: translateY(-4px); }
    .card-top-row, .card-bottom-row { display: flex; justify-content: space-between; align-items: center; }
    .card-brand { font-weight: 800; letter-spacing: 0.1em; font-size: 0.88rem; color: #ffffff; }
    .card-chip { width: 34px; height: 24px; border-radius: 5px; background: linear-gradient(135deg, #e2e8f0, #94a3b8); opacity: 0.75; }
    .card-beam { position: relative; height: 2px; display: flex; align-items: center; animation: beamSweep 3.8s ease-in-out infinite; }
    .beam-line { width: 65%; height: 2px; background: linear-gradient(90deg, transparent, rgba(237, 28, 36, 0.9), #ffffff); }
    .beam-dot { width: 8px; height: 8px; border-radius: 50%; background: #ffffff; box-shadow: 0 0 14px 4px rgba(237, 28, 36, 0.95); }
    .card-bottom-row { font-size: 0.72rem; letter-spacing: 0.1em; color: #cbd5e1; }
    .red-accent-tag { color: #fca5a5; font-weight: 700; }

    /* 2. SERVICES STRIP */
    .services-strip { background: #ffffff; padding: 64px 0; border-top: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0; }
    .section-head { text-align: center; max-width: 680px; margin: 0 auto 32px; }
    .section-head h2 { margin: 0 0 8px; font-size: clamp(1.7rem, 3vw, 2.3rem); color: #003874; }
    .section-head p { margin: 0; color: #475569; font-size: 0.95rem; }
    .quick-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(175px, 1fr)); gap: 14px; }
    .quick-tile {
      text-decoration: none; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 14px;
      padding: 20px 14px; text-align: center; color: #003874; display: flex; flex-direction: column; gap: 5px;
      transition: transform 0.15s ease, border-color 0.15s ease;
    }
    .quick-tile:hover { transform: translateY(-3px); border-color: #ed1c24; }
    .qt-icon { font-size: 1.5rem; }
    .quick-tile strong { font-size: 0.88rem; }
    .quick-tile small { font-size: 0.74rem; color: #64748b; }

    /* 3. DIGITAL BANKING SHOWCASE */
    .digital-showcase { background: #f5f4f0; padding: 76px 0; }
    .pill-tabs { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin-bottom: 24px; }
    .pill-tabs button {
      background: #ffffff; color: #003874; border: 1px solid #cbd5e1; border-radius: 999px;
      padding: 8px 18px; font-size: 0.84rem; font-weight: 600; cursor: pointer;
    }
    .pill-tabs button.active { background: #003874; color: #ffffff; border-color: #003874; }

    .dashboard-mockup { background: #ffffff; border: 1px solid rgba(0,56,116,0.1); border-radius: 20px; box-shadow: 0 24px 60px rgba(0,56,116,0.08); display: grid; grid-template-columns: 56px 1fr; overflow: hidden; }
    .mock-sidebar { background: #f8fafc; border-right: 1px solid #e2e8f0; padding: 16px 0; display: flex; flex-direction: column; align-items: center; gap: 16px; }
    .mock-logo { width: 30px; height: 30px; border-radius: 8px; background: #ed1c24; color: #fff; font-weight: 800; display: grid; place-items: center; font-size: 0.85rem; }
    .mock-dot { width: 10px; height: 10px; border-radius: 50%; background: #cbd5e1; }
    .mock-dot.active { background: #003874; }
    .mock-main { padding: 18px 22px 24px; }
    .mock-topbar { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 18px; }
    .mock-search { background: #f1f5f9; color: #64748b; padding: 7px 16px; border-radius: 999px; font-size: 0.78rem; min-width: 240px; }
    .mock-avatar { width: 30px; height: 30px; border-radius: 50%; background: #003874; color: #ffffff; font-weight: 700; display: grid; place-items: center; font-size: 0.8rem; }
    .mock-grid { display: grid; grid-template-columns: 1.1fr 1.1fr 0.9fr; gap: 14px; }
    .mock-card { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 16px; }
    .cashflow-card { grid-column: span 2; }
    .mock-card-head { display: flex; justify-content: space-between; align-items: center; font-size: 0.78rem; color: #64748b; margin-bottom: 8px; }
    .live-tag { color: #ed1c24; font-weight: 700; background: #fef2f2; padding: 2px 8px; border-radius: 999px; }
    .mock-big-num { font-size: 1.75rem; font-weight: 700; color: #003874; }
    .mock-delta { font-size: 0.75rem; color: #16a34a; margin: 4px 0 12px; }
    .mock-bar-split { display: flex; height: 6px; border-radius: 999px; overflow: hidden; gap: 3px; margin-bottom: 12px; }
    .mock-bar-split .seg-1 { flex: 5; background: #ed1c24; }
    .mock-bar-split .seg-2 { flex: 3; background: #003874; }
    .mock-bar-split .seg-3 { flex: 2; background: #cbd5e1; }
    .curr-row { display: flex; justify-content: space-between; font-size: 0.78rem; color: #475569; padding: 3px 0; }
    .range-pills { display: flex; gap: 4px; }
    .range-pills span { padding: 2px 7px; border-radius: 6px; font-size: 0.72rem; color: #64748b; }
    .range-pills span.active { background: #003874; color: #ffffff; font-weight: 600; }
    .cashflow-svg { width: 100%; height: 110px; }
    .days-row { display: flex; justify-content: space-between; font-size: 0.72rem; color: #94a3b8; }
    .mini-cards-row { display: grid; grid-template-columns: 1.2fr 0.8fr; gap: 8px; margin-bottom: 12px; }
    .mini-card-dark { background: linear-gradient(135deg, #003874, #050a18); color: #ffffff; border-radius: 10px; padding: 12px; display: flex; flex-direction: column; justify-content: space-between; height: 68px; font-size: 0.75rem; }
    .mini-card-light { background: #fef2f2; color: #991b1b; border-radius: 10px; padding: 12px; display: flex; flex-direction: column; justify-content: space-between; height: 68px; font-size: 0.75rem; }
    .spend-row { display: flex; justify-content: space-between; font-size: 0.76rem; color: #64748b; margin-bottom: 6px; }
    .spend-track { height: 6px; background: #f1f5f9; border-radius: 999px; overflow: hidden; }
    .spend-fill { display: block; width: 42%; height: 100%; background: #ed1c24; }
    .act-item { display: grid; grid-template-columns: 28px 1fr auto; align-items: center; gap: 10px; padding: 7px 0; border-bottom: 1px solid #f1f5f9; font-size: 0.78rem; }
    .act-item small { display: block; color: #94a3b8; font-size: 0.7rem; }
    .act-badge { width: 26px; height: 26px; border-radius: 50%; background: #f1f5f9; color: #334155; font-weight: 700; display: grid; place-items: center; }
    .act-badge.red { background: #ed1c24; color: #fff; }
    .pos { color: #16a34a; font-weight: 600; }
    .mock-right-col { display: flex; flex-direction: column; gap: 14px; }
    .fx-rate-num { font-size: 1.35rem; font-weight: 700; color: #003874; }
    .muted-dark { display: block; color: #64748b; font-size: 0.76rem; margin-top: 4px; }

    /* 4. EMI CALCULATOR */
    .emi-section { background: #ffffff; padding: 76px 0; border-top: 1px solid #e2e8f0; }
    .calc-card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 20px; padding: 28px; display: grid; grid-template-columns: 1.15fr 0.85fr; gap: 28px; }
    .calc-lbl { display: block; font-size: 0.82rem; color: #475569; margin: 14px 0 6px; }
    .calc-amount-display { background: #ffffff; border: 1px solid #cbd5e1; border-radius: 10px; padding: 12px 16px; font-size: 1.3rem; font-weight: 700; color: #003874; }
    .preset-chips { display: flex; flex-wrap: wrap; gap: 8px; margin: 10px 0 6px; }
    .preset-chips button { border: 1px solid #cbd5e1; background: #ffffff; color: #003874; padding: 6px 12px; border-radius: 999px; font-size: 0.78rem; font-weight: 600; cursor: pointer; }
    .preset-chips button.active { background: #003874; color: #ffffff; border-color: #003874; }
    .calc-inputs input[type='range'] { width: 100%; accent-color: #ed1c24; cursor: pointer; }
    .calc-result-box { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 28px 24px; display: flex; flex-direction: column; justify-content: center; text-align: center; }
    .calc-monthly { font-size: 2.3rem; font-weight: 800; color: #003874; }
    .calc-monthly-sub { font-size: 0.85rem; color: #64748b; margin-bottom: 18px; }
    .calc-summary-rows { border-top: 1px solid #e2e8f0; padding-top: 14px; display: flex; flex-direction: column; gap: 8px; font-size: 0.86rem; }
    .calc-summary-rows div { display: flex; justify-content: space-between; }

    /* 5. SECURITY DO'S & DON'TS */
    .security-section { background: #f5f4f0; padding: 72px 0; }
    .dos-donts-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 18px; }
    .guideline-card { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 24px; }
    .guideline-card.dos { border-top: 4px solid #16a34a; }
    .guideline-card.donts { border-top: 4px solid #ed1c24; }
    .guideline-card h3 { margin: 0 0 12px; font-size: 1.05rem; }
    .guideline-card.dos h3 { color: #15803d; }
    .guideline-card.donts h3 { color: #b91c1c; }
    .guideline-card ul { margin: 0; padding-left: 18px; color: #334155; font-size: 0.87rem; line-height: 1.65; }
    .guideline-card li + li { margin-top: 8px; }

    /* 6. FOOTER */
    .bank-footer { background: #00234d; color: #f8fafc; padding: 52px 0 28px; }
    .footer-top { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 20px; padding-bottom: 32px; border-bottom: 1px solid rgba(255,255,255,0.14); margin-bottom: 24px; }
    .footer-top h2 { margin: 0 0 6px; font-size: 1.45rem; }
    .footer-top p { margin: 0; color: #cbd5e1; font-size: 0.88rem; }
    .footer-cta-row { display: flex; flex-wrap: wrap; gap: 10px; }
    .footer-bottom { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 16px; font-size: 0.8rem; color: #cbd5e1; }
    .footer-logo-img { height: 34px; width: auto; display: block; background: #ffffff; padding: 4px 10px; border-radius: 10px; object-fit: contain; }
    .footer-links { display: flex; flex-wrap: wrap; gap: 18px; }
  `],
})
export class LandingPageComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly api = inject(SaffronApiService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly el = inject(ElementRef<HTMLElement>);
  private observer?: IntersectionObserver;

  authModalOpen = signal<boolean>(false);
  authMode = signal<'login' | 'register'>('login');
  authLoading = signal<boolean>(false);
  authError = signal<string | null>(null);
  loginUser = '';
  loginPass = '';
  regRole: AuthRole = 'Customer';
  regUser = '';
  regName = '';
  regEmail = '';
  regPass = '';

  apiHealthy = signal<boolean>(false);
  segment = signal<'Personal' | 'Business' | 'Corporate'>('Personal');
  activeDigitalTab = signal<'Accounts & FD' | 'Cards & Limits' | 'Loans & EMI' | 'UPI & Transfers'>('Accounts & FD');

  loanPrincipal = signal<number>(500000);
  loanYears = signal<number>(5);
  loanRate = signal<number>(9.5);
  readonly loanPresets = [100000, 300000, 500000, 1000000, 2500000];

  loanMonths = computed<number>(() => this.loanYears() * 12);
  monthlyPayment = computed<number>(() => {
    const p = this.loanPrincipal();
    const r = this.loanRate() / 100 / 12;
    const n = this.loanMonths();
    if (n <= 0) return 0;
    if (r === 0) return p / n;
    return (p * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
  });
  totalInterestPaid = computed<number>(() =>
    Math.max(0, this.monthlyPayment() * this.loanMonths() - this.loanPrincipal()),
  );

  ngOnInit(): void {
    this.api.getHealth().subscribe({
      next: (res) => this.apiHealthy.set(res.status === 'ok'),
      error: () => this.apiHealthy.set(false),
    });
  }

  ngAfterViewInit(): void {
    if (typeof IntersectionObserver === 'undefined') return;
    this.observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('in-view');
          }
        }
      },
      { threshold: 0.14, rootMargin: '0px 0px -40px 0px' },
    );
    this.el.nativeElement.querySelectorAll('[data-reveal]').forEach((n: Element) => this.observer?.observe(n));
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
  }

  isLoggedAs(role: StaffRole): boolean {
    return this.auth.currentUser()?.role === role;
  }

  targetRoute(role: StaffRole): string {
    return this.isLoggedAs(role) ? `/${role.toLowerCase()}` : `/${role.toLowerCase()}/login`;
  }

  formatInr(val: number): string {
    return '₹' + val.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  openAuthModal(mode: 'login' | 'register'): void {
    this.authMode.set(mode);
    this.authError.set(null);
    this.authModalOpen.set(true);
  }

  fillDemo(username: string): void {
    this.loginUser = username;
    this.loginPass = 'saffron123';
    this.authError.set(null);
  }

  submitLogin(): void {
    this.authLoading.set(true);
    this.authError.set(null);
    this.api.login(this.loginUser.trim(), this.loginPass).subscribe({
      next: (res) => {
        this.authLoading.set(false);
        this.auth.setUser(res.user);
        this.authModalOpen.set(false);
        this.router.navigate([`/${res.user.role.toLowerCase()}`]);
      },
      error: (err) => {
        this.authLoading.set(false);
        this.authError.set(err?.error?.detail || 'Invalid username or password.');
      },
    });
  }

  submitRegister(): void {
    this.authLoading.set(true);
    this.authError.set(null);
    this.api
      .register({
        username: this.regUser.trim(),
        display_name: this.regName.trim(),
        role: this.regRole,
        email: this.regEmail.trim(),
        password: this.regPass,
      })
      .subscribe({
        next: (res) => {
          this.authLoading.set(false);
          this.auth.setUser(res.user);
          this.authModalOpen.set(false);
          this.router.navigate([`/${res.user.role.toLowerCase()}`]);
        },
        error: (err) => {
          this.authLoading.set(false);
          this.authError.set(err?.error?.detail || 'Registration failed.');
        },
      });
  }
}
