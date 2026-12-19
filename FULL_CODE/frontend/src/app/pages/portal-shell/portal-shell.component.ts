import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { StaffRole } from '../../api.service';
import { AuthService } from '../../auth.service';
import { AdminModuleComponent } from '../../modules/admin/admin.component';
import { SupportModuleComponent } from '../../modules/support/support.component';
import { AnalystModuleComponent } from '../../modules/analyst/analyst.component';

@Component({
  selector: 'app-portal-shell',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    AdminModuleComponent,
    SupportModuleComponent,
    AnalystModuleComponent,
  ],
  template: `
    <div class="portal-shell">
      <header class="portal-header">
        <div class="ph-left">
          <img src="saffron-logo.png" alt="Saffron Bank Ltd" class="ph-logo" />
          <div>
            <strong>Saffron Bank Ltd — {{ portalRole }} Webpage</strong>
          </div>
        </div>

        <div class="ph-right">
          <div class="user-chip">
            <span class="uc-name">{{ auth.currentUser()?.display_name }} ({{ auth.currentUser()?.role }})</span>
            <code class="uc-id">{{ auth.currentUser()?.username }}</code>
          </div>
          <a routerLink="/" class="ph-btn ghost">&larr; Landing Page</a>
          <button type="button" class="ph-btn dark" (click)="signOut()">Sign Out</button>
        </div>
      </header>

      @switch (portalRole) {
        @case ('Admin') {
          <app-admin-module [dbTarget]="dbTarget" [username]="auth.currentUser()?.username || 'admin_anita'" />
        }
        @case ('Support') {
          <app-support-module [dbTarget]="dbTarget" [username]="auth.currentUser()?.username || 'support_ravi'" />
        }
        @case ('Analyst') {
          <app-analyst-module [dbTarget]="dbTarget" [username]="auth.currentUser()?.username || 'analyst_kavya'" />
        }
      }
    </div>
  `,
  styles: [`
    .portal-shell { max-width: 1440px; margin: 0 auto; padding: 20px 24px 48px; }
    .portal-header {
      display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 16px;
      background: #ffffff; border: 1px solid #e5e7eb; border-radius: 16px; padding: 14px 22px; margin-bottom: 18px;
      box-shadow: 0 6px 20px rgba(15, 23, 42, 0.04);
    }
    .ph-left { display: flex; align-items: center; gap: 14px; }
    .ph-logo { height: 42px; width: auto; display: block; object-fit: contain; }
    .ph-left strong { display: block; font-size: 1.05rem; color: #111827; }
    .ph-sub { display: block; font-size: 0.8rem; color: #6b7280; }
    .ph-right { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
    .user-chip {
      display: inline-flex; align-items: center; gap: 8px; background: #f8fafc;
      border: 1px solid #e2e8f0; border-radius: 999px; padding: 6px 12px; font-size: 0.82rem; color: #111827;
    }
    .uc-name { font-weight: 600; }
    .uc-id { background: #eff6ff; color: #1d4ed8; padding: 2px 8px; border-radius: 999px; font-weight: 700; font-size: 0.78rem; }
    .ph-btn {
      text-decoration: none; border: none; border-radius: 999px; padding: 9px 16px; font-size: 0.83rem; font-weight: 600; cursor: pointer;
    }
    .ph-btn.ghost { background: #f3f4f6; color: #111827; border: 1px solid #d1d5db; }
    .ph-btn.dark { background: #111827; color: #ffffff; }
  `],
})
export class PortalShellComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly auth = inject(AuthService);

  portalRole: StaffRole = 'Admin';
  dbTarget = 'sql/sqlite/saffron_bank.db';

  ngOnInit(): void {
    this.portalRole = (this.route.snapshot.data['role'] as StaffRole) || 'Admin';
  }

  signOut(): void {
    this.auth.logout();
    this.router.navigate([`/${this.portalRole.toLowerCase()}/login`]);
  }
}
