import { Injectable, PLATFORM_ID, inject, signal, computed, effect } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { AuthService } from './auth.service';

export type CoffeeRegion = string;

export type CoffeeForm = 'Roasted Beans' | 'Ground Coffee' | 'Green Beans';
export type RoastLevel = 'Medium Roast' | 'Dark Roast' | null;
export type PackSize =
  | '50g'
  | '100g'
  | '200g'
  | '250g'
  | '300g'
  | '500g'
  | '1kg'
  | '2kg'
  | '3kg'
  | '4kg'
  | '5kg';

export interface CartItem {
  key: string;
  region: CoffeeRegion;
  coffeeForm: CoffeeForm;
  roastLevel: RoastLevel;
  packSize: PackSize;
  quantity: number;
  unitPrice: number;
  image: string;
  productName?: string;
  grade?: string;
  grindPreference?: string;
}

export interface OrderPayload {
  items: {
    region: CoffeeRegion;
    coffeeForm: CoffeeForm;
    roastLevel: RoastLevel;
    packSize: PackSize;
    quantity: number;
    unitPrice: number;
  }[];
  customer: {
    fullName: string;
    phone: string;
    email?: string;
    county: string;
    deliveryLocation: string;
    deliveryNotes?: string;
  };
  deliveryMethod: 'Doorstep Delivery' | 'Pickup Station';
  preferredDeliveryDate?: string;
  deliveryFee: number;
}

@Injectable({ providedIn: 'root' })
export class CartService {
  private http = inject(HttpClient);
  private auth = inject(AuthService);
  private platformId = inject(PLATFORM_ID);

  private readonly STORAGE_PREFIX = 'kilimo_coffee_cart_v2';

  items = signal<CartItem[]>(this.loadFromStorage());
  drawerOpen = signal<boolean>(false);

  private syncCartOnUserChange = effect(() => {
    this.auth.currentUser();
    queueMicrotask(() => {
      this.items.set(this.loadFromStorage());
    });
  });

  totalItems = computed(() =>
    this.items().reduce((sum, item) => sum + item.quantity, 0)
  );

  subtotal = computed(() =>
    this.items().reduce((sum, item) => sum + item.unitPrice * item.quantity, 0)
  );

  private getStorageKey(): string {
    const owner = this.auth.currentUser()?.email?.trim().toLowerCase() || 'guest';
    return `${this.STORAGE_PREFIX}:${owner}`;
  }

  private loadFromStorage(): CartItem[] {
    if (!isPlatformBrowser(this.platformId)) return [];
    try {
      localStorage.removeItem('kilimo_coffee_cart_v1');
      const raw = localStorage.getItem(this.getStorageKey());
      return raw ? (JSON.parse(raw) as CartItem[]) : [];
    } catch {
      return [];
    }
  }

  private saveToStorage(cart: CartItem[]): void {
    if (!isPlatformBrowser(this.platformId)) return;
    try {
      localStorage.setItem(this.getStorageKey(), JSON.stringify(cart));
    } catch {
      // Ignore storage quota errors
    }
  }

  addItem(entry: Omit<CartItem, 'key'>): void {
    const normalizedRoast: RoastLevel =
      entry.coffeeForm === 'Roasted Beans' ? entry.roastLevel || 'Medium Roast' : null;

    const key = `${entry.productName || entry.region}::${entry.coffeeForm}::${normalizedRoast ?? 'none'}::${entry.grindPreference || ''}::${entry.packSize}`;

    this.items.update((current) => {
      const existingIndex = current.findIndex((i) => i.key === key);
      let updated: CartItem[];

      if (existingIndex > -1) {
        updated = current.map((item, idx) =>
          idx === existingIndex
            ? { ...item, quantity: item.quantity + entry.quantity }
            : item
        );
      } else {
        updated = [
          ...current,
          {
            ...entry,
            roastLevel: normalizedRoast,
            key
          }
        ];
      }

      this.saveToStorage(updated);
      return updated;
    });
  }

  updateQuantity(key: string, delta: number): void {
    this.items.update((current) => {
      const updated = current
        .map((item) =>
          item.key === key ? { ...item, quantity: item.quantity + delta } : item
        )
        .filter((item) => item.quantity > 0);

      this.saveToStorage(updated);
      return updated;
    });
  }

  removeItem(key: string): void {
    this.items.update((current) => {
      const updated = current.filter((item) => item.key !== key);
      this.saveToStorage(updated);
      return updated;
    });
  }

  clearCart(): void {
    this.items.set([]);
    if (isPlatformBrowser(this.platformId)) {
      localStorage.removeItem(this.getStorageKey());
    }
  }

  placeOrder(payload: OrderPayload) {
    return this.http.post<any>(`${this.auth.getApiBase()}/orders`, payload);
  }
}
