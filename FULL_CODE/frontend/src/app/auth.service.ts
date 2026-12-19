import { Injectable, inject, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthRole, AuthUser } from './api.service';

@Injectable({ providedIn: 'root' })
export class AuthService {
  readonly currentUser = signal<AuthUser | null>(this.loadStoredUser());

  private loadStoredUser(): AuthUser | null {
    try {
      const raw = sessionStorage.getItem('saffron_auth_user');
      return raw ? (JSON.parse(raw) as AuthUser) : null;
    } catch {
      return null;
    }
  }

  setUser(user: AuthUser | null): void {
    this.currentUser.set(user);
    try {
      if (user) {
        sessionStorage.setItem('saffron_auth_user', JSON.stringify(user));
      } else {
        sessionStorage.removeItem('saffron_auth_user');
        sessionStorage.removeItem('saffron_auth_token');
      }
    } catch {
      // ignore storage errors
    }
  }

  logout(): void {
    this.setUser(null);
  }
}

export function roleGuard(requiredRole: AuthRole): CanActivateFn {
  return () => {
    const auth = inject(AuthService);
    const router = inject(Router);
    const user = auth.currentUser();
    if (user && user.role === requiredRole) {
      return true;
    }
    return router.createUrlTree([`/${requiredRole.toLowerCase()}/login`]);
  };
}
