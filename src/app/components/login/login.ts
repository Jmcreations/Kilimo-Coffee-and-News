import { Component, OnInit, OnDestroy, inject, signal, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { PublicClientApplication } from '@azure/msal-browser';
import { AuthService } from '../../services/auth.service';
import { ConfigService } from '../../services/config';
import { InvalidForm, focusFirstInvalidField } from '../../directives/invalid-form';

declare const google: any;
declare const AppleID: any;

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, InvalidForm],
  templateUrl: './login.html'
})
export class Login implements OnInit, OnDestroy {
  private authService = inject(AuthService);
  private configService = inject(ConfigService);
  private route = inject(ActivatedRoute);
  private platformId = inject(PLATFORM_ID);

  mode = signal<'login' | 'signup' | 'verify'>('login');
  isAppleDevice = signal<boolean>(false);
  activeSlide = signal<number>(0);

  slides = [
    {
      image: '/Images/kirinyaga.jpg',
      caption: 'Single-Origin Highland Lots,\nDirect From Kenyan Farms'
    },
    {
      image: '/Images/farming-innovation.jpg',
      caption: 'Live NCE Auction Insights &\nVerified Market Intelligence'
    },
    {
      image: '/Images/export.jpg',
      caption: 'Freshly Roasted & Delivered\nAcross Every County in Kenya'
    }
  ];

  firstName = '';
  lastName = '';
  email = '';
  password = '';
  agreedToTerms = true;
  showPassword = signal<boolean>(false);

  pendingVerificationEmail = signal<string>('');
  verificationCode = '';
  resendingCode = signal<boolean>(false);
  resendCooldown = signal<number>(0);
  private cooldownTimer: any = null;

  loading = signal<boolean>(false);
  errorMessage = signal<string>('');
  infoMessage = signal<string>('');

  private msalInstance: PublicClientApplication | null = null;

  ngOnInit(): void {
    if (this.route.snapshot.routeConfig?.path === 'sign-up') {
      this.mode.set('signup');
    }

    if (isPlatformBrowser(this.platformId)) {
      const ua = navigator.userAgent || '';
      const platform = navigator.platform || '';
      const isApple =
        /Mac|iPhone|iPad|iPod/i.test(platform) ||
        /Macintosh|Mac OS X|iPhone|iPad|iPod/i.test(ua);
      this.isAppleDevice.set(isApple);

      this.configService.ensureLoaded();
    }
  }

  ngOnDestroy(): void {
    if (this.cooldownTimer) {
      clearInterval(this.cooldownTimer);
    }
  }

  private startResendCooldown(seconds: number = 60): void {
    if (this.cooldownTimer) {
      clearInterval(this.cooldownTimer);
    }
    this.resendCooldown.set(seconds);
    this.cooldownTimer = setInterval(() => {
      this.resendCooldown.update((prev) => {
        if (prev <= 1) {
          clearInterval(this.cooldownTimer);
          this.cooldownTimer = null;
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }

  toggleMode(target: 'login' | 'signup' | 'verify'): void {
    this.mode.set(target);
    this.errorMessage.set('');
    if (target !== 'verify') {
      this.infoMessage.set('');
    }
  }

  onCodeInput(raw: string): void {
    this.verificationCode = (raw || '').replace(/\D/g, '').slice(0, 6);
  }

  onSubmit(): void {
    this.errorMessage.set('');
    this.infoMessage.set('');
    const form = document.querySelector<HTMLFormElement>('form');

    if (this.mode() === 'signup') {
      if (!this.firstName.trim()) {
        this.errorMessage.set('Please enter your first name.');
        focusFirstInvalidField(form);
        return;
      }
      if (!this.lastName.trim()) {
        this.errorMessage.set('Please enter your last name.');
        focusFirstInvalidField(form);
        return;
      }
    }

    if (!this.email.trim()) {
      this.errorMessage.set('Please enter your email address.');
      focusFirstInvalidField(form);
      return;
    }

    if (!this.password) {
      this.errorMessage.set('Please enter your password.');
      focusFirstInvalidField(form);
      return;
    }

    if (this.mode() === 'signup' && !this.agreedToTerms) {
      this.errorMessage.set('Please agree to the Terms & Conditions to continue.');
      focusFirstInvalidField(form);
      return;
    }

    this.loading.set(true);

    if (this.mode() === 'login') {
      this.authService.login(this.email, this.password).subscribe({
        next: () => this.loading.set(false),
        error: (err) => {
          this.loading.set(false);
          if (err.status === 403 && err.error?.requiresVerification) {
            this.pendingVerificationEmail.set(
              err.error.email || this.email.trim().toLowerCase()
            );
            this.verificationCode = '';
            this.infoMessage.set(
              err.error.message || 'We sent a 6-digit verification code to your email.'
            );
            this.mode.set('verify');
            this.startResendCooldown(60);
            return;
          }
          this.errorMessage.set(err.error?.message || 'Authentication failed. Please try again.');
        }
      });
      return;
    }

    this.authService
      .register({
        firstName: this.firstName,
        lastName: this.lastName,
        email: this.email,
        password: this.password
      })
      .subscribe({
        next: (res) => {
          this.loading.set(false);
          if (res.requiresVerification) {
            this.pendingVerificationEmail.set(res.email || this.email.trim().toLowerCase());
            this.verificationCode = '';
            this.infoMessage.set(
              res.message || 'We sent a 6-digit verification code to your email.'
            );
            this.mode.set('verify');
            this.startResendCooldown(60);
          }
        },
        error: (err) => {
          this.loading.set(false);
          this.errorMessage.set(err.error?.message || 'Registration failed. Please try again.');
        }
      });
  }

  submitVerificationCode(): void {
    this.errorMessage.set('');
    this.infoMessage.set('');
    const form = document.querySelector<HTMLFormElement>('form');

    const targetEmail = this.pendingVerificationEmail() || this.email.trim().toLowerCase();
    const cleanedCode = (this.verificationCode || '').trim();

    if (!/^\d{6}$/.test(cleanedCode)) {
      this.errorMessage.set('Please enter the 6-digit numeric code sent to your email.');
      focusFirstInvalidField(form);
      return;
    }

    this.loading.set(true);
    this.authService.verifyEmail(targetEmail, cleanedCode).subscribe({
      next: () => {
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMessage.set(err.error?.message || 'Invalid or expired verification code.');
        focusFirstInvalidField(form);
      }
    });
  }

  resendCode(): void {
    if (this.resendingCode() || this.resendCooldown() > 0) return;

    const targetEmail = this.pendingVerificationEmail() || this.email.trim().toLowerCase();
    if (!targetEmail) return;

    this.errorMessage.set('');
    this.infoMessage.set('');
    this.resendingCode.set(true);

    this.authService.resendVerificationCode(targetEmail).subscribe({
      next: (res) => {
        this.resendingCode.set(false);
        this.infoMessage.set(res.message || 'A new 6-digit code has been sent to your email.');
        this.startResendCooldown(60);
      },
      error: (err) => {
        this.resendingCode.set(false);
        this.errorMessage.set(err.error?.message || 'Could not resend code. Please try again.');
      }
    });
  }

  async continueWithProvider(provider: 'google' | 'microsoft' | 'apple'): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;
    this.errorMessage.set('');
    this.infoMessage.set('');
    this.loading.set(true);

    try {
      const cfg = await this.configService.ensureLoaded();

      if (provider === 'google') {
        if (!cfg.googleClientId || typeof google === 'undefined') {
          this.loading.set(false);
          this.errorMessage.set('Google Sign-In is still initializing. Please try again in a moment.');
          return;
        }

        google.accounts.id.initialize({
          client_id: cfg.googleClientId,
          callback: (response: any) => {
            this.authService
              .oauthLogin({ provider: 'google', idToken: response.credential })
              .subscribe({
                next: () => this.loading.set(false),
                error: (err) => {
                  this.loading.set(false);
                  this.errorMessage.set(err.error?.message || 'Google sign-in failed.');
                }
              });
          }
        });

        google.accounts.id.prompt((notification: any) => {
          if (notification.isNotDisplayed() || notification.isSkippedMoment()) {
            this.loading.set(false);
          }
        });
      } else if (provider === 'microsoft') {
        if (!cfg.microsoftClientId) {
          this.loading.set(false);
          this.errorMessage.set('Microsoft Sign-In is not configured yet.');
          return;
        }

        if (!this.msalInstance) {
          this.msalInstance = new PublicClientApplication({
            auth: {
              clientId: cfg.microsoftClientId,
              redirectUri: window.location.origin
            }
          });
          await this.msalInstance.initialize();
        }

        const result = await this.msalInstance.loginPopup({ scopes: ['User.Read'] });
        this.authService
          .oauthLogin({
            provider: 'microsoft',
            accessToken: result.accessToken,
            fallbackName: result.account?.name || ''
          })
          .subscribe({
            next: () => this.loading.set(false),
            error: (err) => {
              this.loading.set(false);
              this.errorMessage.set(err.error?.message || 'Microsoft sign-in failed.');
            }
          });
      } else if (provider === 'apple') {
        if (!cfg.appleClientId || typeof AppleID === 'undefined') {
          this.loading.set(false);
          this.errorMessage.set('Apple Sign-In is not configured yet.');
          return;
        }

        AppleID.auth.init({
          clientId: cfg.appleClientId,
          scope: 'name email',
          redirectURI: window.location.origin + '/login',
          usePopup: true
        });

        const appleRes = await AppleID.auth.signIn();
        const fullName = appleRes.user?.name
          ? `${appleRes.user.name.firstName || ''} ${appleRes.user.name.lastName || ''}`.trim()
          : '';

        this.authService
          .oauthLogin({
            provider: 'apple',
            idToken: appleRes.authorization.id_token,
            fallbackName: fullName
          })
          .subscribe({
            next: () => this.loading.set(false),
            error: (err) => {
              this.loading.set(false);
              this.errorMessage.set(err.error?.message || 'Apple sign-in failed.');
            }
          });
      }
    } catch (err: any) {
      this.loading.set(false);
      this.errorMessage.set(err?.message || 'Sign-in popup was closed or blocked.');
    }
  }
}
