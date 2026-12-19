import { Routes } from '@angular/router';
import { roleGuard } from './auth.service';
import { LandingPageComponent } from './pages/landing/landing.component';
import { RoleLoginComponent } from './pages/role-login/role-login.component';
import { PortalShellComponent } from './pages/portal-shell/portal-shell.component';
import { CustomerModuleComponent } from './modules/customer/customer.component';

export const routes: Routes = [
  { path: '', component: LandingPageComponent },
  { path: 'customer', component: CustomerModuleComponent, canActivate: [roleGuard('Customer')] },
  { path: 'admin/login', component: RoleLoginComponent, data: { role: 'Admin' } },
  { path: 'admin', component: PortalShellComponent, canActivate: [roleGuard('Admin')], data: { role: 'Admin' } },
  { path: 'support/login', component: RoleLoginComponent, data: { role: 'Support' } },
  { path: 'support', component: PortalShellComponent, canActivate: [roleGuard('Support')], data: { role: 'Support' } },
  { path: 'analyst/login', component: RoleLoginComponent, data: { role: 'Analyst' } },
  { path: 'analyst', component: PortalShellComponent, canActivate: [roleGuard('Analyst')], data: { role: 'Analyst' } },
  { path: '**', redirectTo: '' },
];
