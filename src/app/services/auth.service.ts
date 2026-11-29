import { Injectable, inject, signal, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { tap } from 'rxjs';
import { environment } from '../../environments/environment';

export type UserRole = 'client' | 'delivery' | 'journalist' | 'admin' | 'super_admin' | string;

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: UserRole;
  authProvider?: string;
  isEmailVerified?: boolean;
}

export interface StaffUser {
  id: string;
  _id?: string;
  name: string;
  email: string;
  phone?: string;
  role: UserRole;
}

interface AuthResponse {
  token: string;
  user: AuthUser;
}

export interface RegisterResponse {
  requiresVerification?: boolean;
  email?: string;
  message?: string;
  token?: string;
  user?: AuthUser;
}

export interface OAuthPayload {
  provider: 'google' | 'microsoft' | 'apple';
  idToken?: string;
  accessToken?: string;
  fallbackName?: string;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);
  private platformId = inject(PLATFORM_ID);

  getApiBase(): string {
    const raw = environment.apiUrl.trim().replace(/\/+$/, '');
    return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  }

  private authUrl = `${this.getApiBase()}/auth`;
  currentUser = signal<AuthUser | null>(this.loadStoredUser());

  private loadStoredUser(): AuthUser | null {
    if (!isPlatformBrowser(this.platformId)) return null;
    try {
      const raw = localStorage.getItem('kilimo_user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  private purgeCheckoutStorage(clearAllUsers: boolean): void {
    if (!isPlatformBrowser(this.platformId)) return;
    try {
      // Always remove legacy un-scoped keys so old drafts/carts cannot bleed between accounts
      localStorage.removeItem('kilimo_checkout_draft');
      localStorage.removeItem('kilimo_coffee_cart_v1');

      if (clearAllUsers) {
        const keysToRemove: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (
            k &&
            (k.startsWith('kilimo_checkout_draft') || k.startsWith('kilimo_coffee_cart'))
          ) {
            keysToRemove.push(k);
          }
        }
        keysToRemove.forEach((k) => localStorage.removeItem(k));
      }
    } catch {}
  }

  getToken(): string | null {
    if (!isPlatformBrowser(this.platformId)) return null;
    return localStorage.getItem('kilimo_token');
  }

  isLoggedIn(): boolean {
    return !!this.getToken() && !!this.currentUser();
  }

  isSuperAdmin(): boolean {
    return (this.currentUser()?.role || '').toLowerCase() === 'super_admin';
  }

  isStaff(): boolean {
    const role = (this.currentUser()?.role || '').toLowerCase().trim();
    return !!role && role !== 'client';
  }

  hasRole(...roles: string[]): boolean {
    const currentRole = (this.currentUser()?.role || '').toLowerCase().trim();
    if (!currentRole) return false;

    if (currentRole === 'super_admin') {
      return true;
    }

    return roles.map((r) => r.toLowerCase().trim()).includes(currentRole);
  }

  getPortalRoute(role?: string): string {
    const normalizedRole = (role || this.currentUser()?.role || '').toLowerCase().trim();

    if (normalizedRole === 'super_admin' || normalizedRole === 'admin') {
      return '/admin';
    }
    if (normalizedRole === 'journalist') {
      return '/post-news';
    }
    if (normalizedRole === 'delivery') {
      return '/delivery-orders';
    }
    if (normalizedRole && normalizedRole !== 'client') {
      return '/admin';
    }
    return '/purchase-coffee';
  }

  login(email: string, password: string) {
    return this.http
      .post<AuthResponse>(`${this.authUrl}/login`, { email, password })
      .pipe(tap((res) => this.handleAuthSuccess(res)));
  }

  register(payload: { firstName: string; lastName: string; email: string; password: string }) {
    return this.http
      .post<RegisterResponse>(`${this.authUrl}/register`, payload)
      .pipe(
        tap((res) => {
          if (res.token && res.user) {
            this.handleAuthSuccess({ token: res.token, user: res.user });
          }
        })
      );
  }

  verifyEmail(email: string, code: string) {
    return this.http
      .post<AuthResponse>(`${this.authUrl}/verify-email`, { email, code })
      .pipe(tap((res) => this.handleAuthSuccess(res)));
  }

  resendVerificationCode(email: string) {
    return this.http.post<{ message: string }>(`${this.authUrl}/resend-verification`, { email });
  }

  oauthLogin(payload: OAuthPayload) {
    return this.http
      .post<AuthResponse>(`${this.authUrl}/oauth`, payload)
      .pipe(tap((res) => this.handleAuthSuccess(res)));
  }

  updateProfile(payload: {
    name: string;
    phone: string;
    currentPassword?: string;
    newPassword?: string;
  }) {
    return this.http
      .put<AuthResponse>(`${this.authUrl}/profile`, payload)
      .pipe(
        tap((res) => {
          if (isPlatformBrowser(this.platformId)) {
            localStorage.setItem('kilimo_token', res.token);
            localStorage.setItem('kilimo_user', JSON.stringify(res.user));
          }
          this.currentUser.set(res.user);
        })
      );
  }

  private handleAuthSuccess(res: AuthResponse): void {
    this.purgeCheckoutStorage(false);
    if (isPlatformBrowser(this.platformId)) {
      localStorage.setItem('kilimo_token', res.token);
      localStorage.setItem('kilimo_user', JSON.stringify(res.user));
    }
    this.currentUser.set(res.user);
    this.router.navigate([this.getPortalRoute(res.user.role)]);
  }

  logout(): void {
    if (isPlatformBrowser(this.platformId)) {
      localStorage.removeItem('kilimo_token');
      localStorage.removeItem('kilimo_user');
    }
    this.purgeCheckoutStorage(true);
    this.currentUser.set(null);
    this.router.navigate(['/']);
  }
}
