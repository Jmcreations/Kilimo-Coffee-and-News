import { Component, OnInit, inject, signal, computed, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { HomeBrandBar } from '../home-brand-bar/home-brand-bar';
import { AuthService } from '../../services/auth.service';
import { CartService, type PackSize } from '../../services/cart-service';
import { PreventDoubleClickDirective } from '../../directives/prevent-double-click';

export interface CustomerOrderRecord {
  _id: string;
  orderNumber?: string;
  status: string;
  deliveryMethod: string;
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  createdAt: string;
  deliveredAt?: string;
  assignedRider?: {
    name: string;
    phone?: string;
  };
  customer: {
    fullName: string;
    phone: string;
    email: string;
    county: string;
    deliveryLocation: string;
    mapsUrl?: string;
  };
  items: Array<{
    grade?: string;
    region: string;
    coffeeForm: string;
    roastLevel?: string | null;
    grind?: string;
    packSize: PackSize;
    quantity: number;
    unitPrice: number;
  }>;
}

@Component({
  selector: 'app-account',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, HomeBrandBar, PreventDoubleClickDirective],
  templateUrl: './account.html'
})
export class Account implements OnInit {
  auth = inject(AuthService);
  cart = inject(CartService);
  private http = inject(HttpClient);
  private router = inject(Router);
  private platformId = inject(PLATFORM_ID);

  activeTab = signal<'ongoing' | 'history' | 'profile'>('ongoing');

  // Orders State
  orders = signal<CustomerOrderRecord[]>([]);
  loadingOrders = signal<boolean>(true);
  ordersError = signal<string>('');

  ongoingOrders = computed(() =>
    this.orders().filter((o) => !['Delivered', 'Cancelled'].includes(o.status))
  );

  previousOrders = computed(() =>
    this.orders().filter((o) => ['Delivered', 'Cancelled'].includes(o.status))
  );

  hasSavedCheckoutDraft = signal<boolean>(false);

  // Profile Edit State
  profileForm = {
    name: '',
    phone: '',
    currentPassword: '',
    newPassword: ''
  };
  savingProfile = signal<boolean>(false);
  profileSuccess = signal<string>('');
  profileError = signal<string>('');

  ngOnInit(): void {
    const user = this.auth.currentUser();
    if (user) {
      this.profileForm.name = user.name || '';
      this.profileForm.phone = user.phone || '';
    }

    if (isPlatformBrowser(this.platformId)) {
      const draft = localStorage.getItem('kilimo_checkout_draft');
      this.hasSavedCheckoutDraft.set(!!draft || this.cart.totalItems() > 0);
    }

    this.loadMyOrders();
  }

  loadMyOrders(): void {
    this.loadingOrders.set(true);
    this.ordersError.set('');

    this.http.get<CustomerOrderRecord[]>(`${this.auth.getApiBase()}/orders/my-orders`).subscribe({
      next: (data) => {
        this.orders.set(data);
        this.loadingOrders.set(false);
      },
      error: (err) => {
        this.loadingOrders.set(false);
        this.ordersError.set(err.error?.message || 'Could not load your orders.');
      }
    });
  }

  getOrderCode(order: CustomerOrderRecord): string {
    return order.orderNumber || `KLM-${order._id.slice(-6).toUpperCase()}`;
  }

  getProgressStep(status: string): number {
    const normalized = (status || '').toLowerCase();
    if (normalized === 'delivered') return 4;
    if (normalized.includes('way') || normalized.includes('dispatch') || normalized.includes('transit')) return 3;
    if (normalized.includes('prepar')) return 2;
    return 1;
  }

  reorderItems(order: CustomerOrderRecord): void {
    for (const item of order.items) {
      const isGreen = item.coffeeForm === 'Green Beans';
      const payload = {
        region: item.region,
        coffeeForm: isGreen ? 'Green Beans' as const : 'Roasted Beans' as const,
        roastLevel: isGreen
          ? null
          : item.roastLevel === 'Dark Roast'
            ? 'Dark Roast' as const
            : 'Medium Roast' as const,
        packSize: item.packSize,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        image: '/Images/grade-aa.jpg',
        productName: `${item.region} Grade ${item.grade || 'AA'}`,
        grade: item.grade || 'AA',
        grindPreference: isGreen ? 'Unroasted Green Beans' : item.grind || 'Whole Bean'
      };
      this.cart.addItem(payload);
    }
    this.router.navigate(['/purchase-coffee']);
  }

  saveProfile(): void {
    if (this.savingProfile()) return;
    this.profileSuccess.set('');
    this.profileError.set('');

    if (!this.profileForm.name.trim()) {
      this.profileError.set('Full name cannot be empty.');
      return;
    }

    this.savingProfile.set(true);
    this.auth
      .updateProfile({
        name: this.profileForm.name.trim(),
        phone: this.profileForm.phone.trim(),
        currentPassword: this.profileForm.currentPassword,
        newPassword: this.profileForm.newPassword
      })
      .subscribe({
        next: () => {
          this.savingProfile.set(false);
          this.profileForm.currentPassword = '';
          this.profileForm.newPassword = '';
          this.profileSuccess.set('Profile updated successfully.');
        },
        error: (err) => {
          this.savingProfile.set(false);
          this.profileError.set(err.error?.message || 'Failed to update profile.');
        }
      });
  }
}
