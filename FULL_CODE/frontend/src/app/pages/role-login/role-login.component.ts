import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DemoUser, SaffronApiService, StaffRole } from '../../api.service';
import { AuthService } from '../../auth.service';

@Component({
  selector: 'app-role-login',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <div class="login-page" [attr.data-role]="portalRole">
      <div class="login-card">
        <div class="login-top">
          <a routerLink="/" class="back-link">&larr; Back to Landing Page</a>
          <span class="role-badge" [attr.data-role]="portalRole">{{ portalRole }} Login</span>
        </div>

        <img src="saffron-logo.png" alt="Saffron Bank Ltd" class="login-logo" />
        <h1>{{ portalRole }} Portal Sign In</h1>
        <p class="login-sub">
          @if (portalRole === 'Admin') {
            Sign in with an <strong>Admin</strong> account to access PII scanning, policy overrides, and audit logs.
          } @else if (portalRole === 'Support') {
            Sign in with a <strong>Support</strong> account to access partially masked customer &amp; ticket data.
          } @else {
            Sign in with an <strong>Analyst</strong> account to access hashed &amp; redacted analytics.
          }
        </p>

        @if (errorMsg(); as err) {
          <div class="error-box">{{ err }}</div>
        }

        <form (ngSubmit)="submit()" class="login-form">
          <label>
            Username
            <input
              type="text"
              name="username"
              [(ngModel)]="username"
              placeholder="Enter {{ portalRole.toLowerCase() }} username"
              required
            />
          </label>

          <label>
            Password
            <input
              type="password"
              name="password"
              [(ngModel)]="password"
              placeholder="Enter password"
              required
            />
          </label>

          <button type="submit" class="submit-btn" [attr.data-role]="portalRole" [disabled]="loading()">
            {{ loading() ? 'Authenticating...' : 'Sign In to ' + portalRole + ' Portal' }}
          </button>
        </form>

        <div class="demo-section">
          <span class="demo-title">Demo {{ portalRole }} Accounts (password: <code>saffron123</code>):</span>
          <div class="demo-chips">
            @for (u of roleDemoUsers(); track u.username) {
              <button type="button" class="chip" (click)="fillDemo(u.username)">
                {{ u.display_name }} ({{ u.username }})
              </button>
            }
          </div>
        </div>

        <div class="other-portals">
          <span>Switch Portal:</span>
          @if (portalRole !== 'Admin') {
            <a routerLink="/admin/login">Admin Login</a>
          }
          @if (portalRole !== 'Support') {
            <a routerLink="/support/login">Support Login</a>
          }
          @if (portalRole !== 'Analyst') {
            <a routerLink="/analyst/login">Analyst Login</a>
          }
        </div>
      </div>
    </div>
  `,
  styles: [`
    .login-page {
      min-height: 100vh; display: grid; place-items: center; padding: 24px;
      background: #f4f6f8;
    }
    .login-card {
      width: 100%; max-width: 460px; background: #ffffff; border: 1px solid #e5e7eb;
      border-radius: 20px; padding: 28px; box-shadow: 0 20px 50px rgba(15, 23, 42, 0.08);
    }
    .login-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 18px; }
    .back-link { text-decoration: none; font-size: 0.82rem; font-weight: 600; color: #4b5563; }
    .back-link:hover { color: #111827; }
    .role-badge {
      font-size: 0.72rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em;
      padding: 4px 10px; border-radius: 999px; background: #e0f2fe; color: #0369a1;
    }
    .role-badge[data-role='Support'] { background: #d1fae5; color: #047857; }
    .role-badge[data-role='Analyst'] { background: #e0e7ff; color: #3730a3; }

    .login-logo { height: 42px; width: auto; display: block; margin-bottom: 12px; object-fit: contain; }
    h1 { margin: 0 0 6px; font-size: 1.35rem; color: #111827; }
    .login-sub { margin: 0 0 18px; font-size: 0.86rem; color: #6b7280; line-height: 1.5; }
    .error-box {
      padding: 10px 12px; border-radius: 10px; margin-bottom: 14px; font-size: 0.84rem;
      background: #fef2f2; border: 1px solid #fecaca; color: #991b1b;
    }
    .login-form { display: flex; flex-direction: column; gap: 14px; }
    .login-form label { display: flex; flex-direction: column; gap: 5px; font-size: 0.82rem; font-weight: 600; color: #374151; }
    .login-form input {
      padding: 10px 12px; border-radius: 10px; border: 1px solid #d1d5db; background: #f9fafb; font-size: 0.9rem;
    }
    .submit-btn {
      border: none; border-radius: 999px; padding: 11px 18px; font-size: 0.9rem; font-weight: 600;
      color: #ffffff; background: #0284c7; cursor: pointer; margin-top: 4px;
    }
    .submit-btn[data-role='Support'] { background: #059669; }
    .submit-btn[data-role='Analyst'] { background: #4338ca; }
    .submit-btn:disabled { opacity: 0.6; cursor: not-allowed; }

    .demo-section { margin-top: 20px; padding-top: 16px; border-top: 1px solid #e5e7eb; }
    .demo-title { display: block; font-size: 0.78rem; color: #6b7280; margin-bottom: 8px; }
    .demo-chips { display: flex; flex-wrap: wrap; gap: 8px; }
    .chip {
      border: 1px solid #d1d5db; background: #f9fafb; color: #111827; border-radius: 999px;
      padding: 6px 12px; font-size: 0.76rem; font-weight: 600; cursor: pointer;
    }
    .chip:hover { background: #f3f4f6; }

    .other-portals {
      margin-top: 18px; padding-top: 14px; border-top: 1px solid #f1f5f9;
      display: flex; flex-wrap: wrap; gap: 12px; font-size: 0.8rem; color: #6b7280;
    }
    .other-portals a { color: #111827; font-weight: 600; text-decoration: none; }
    .other-portals a:hover { text-decoration: underline; }
  `],
})
export class RoleLoginComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(SaffronApiService);
  private readonly auth = inject(AuthService);

  portalRole: StaffRole = 'Admin';
  username = '';
  password = '';
  loading = signal<boolean>(false);
  errorMsg = signal<string | null>(null);
  roleDemoUsers = signal<DemoUser[]>([]);

  ngOnInit(): void {
    this.portalRole = (this.route.snapshot.data['role'] as StaffRole) || 'Admin';
    const current = this.auth.currentUser();
    if (current && current.role === this.portalRole) {
      this.router.navigate([`/${this.portalRole.toLowerCase()}`]);
      return;
    }

    this.api.getUsers().subscribe({
      next: (res) => {
        this.roleDemoUsers.set(res.users.filter((u) => u.role === this.portalRole));
      },
      error: () => {},
    });
  }

  fillDemo(uname: string): void {
    this.username = uname;
    this.password = 'saffron123';
    this.errorMsg.set(null);
  }

  submit(): void {
    this.loading.set(true);
    this.errorMsg.set(null);
    this.api.login(this.username.trim(), this.password).subscribe({
      next: (res) => {
        this.loading.set(false);
        if (res.user.role !== this.portalRole) {
          this.errorMsg.set(
            `Account '${res.user.username}' has role '${res.user.role}', not '${this.portalRole}'. Please use the ${res.user.role} login page.`,
          );
          return;
        }
        this.auth.setUser(res.user);
        this.router.navigate([`/${this.portalRole.toLowerCase()}`]);
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMsg.set(err?.error?.detail || 'Invalid username or password.');
      },
    });
  }
}
