import {
  Component,
  OnInit,
  OnDestroy,
  inject,
  signal,
  computed,
  effect,
  PLATFORM_ID
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { HomeBrandBar } from '../home-brand-bar/home-brand-bar';
import {
  CartService,
  CartItem,
  CoffeeForm,
  RoastLevel,
  PackSize
} from '../../services/cart-service';
import { AuthService } from '../../services/auth.service';
import { PreventDoubleClickDirective } from '../../directives/prevent-double-click';
import { environment } from '../../../environments/environment';
import { focusFirstInvalidField } from '../../directives/invalid-form';

const CHECKOUT_DRAFT_PREFIX = 'kilimo_checkout_draft';

export type CoffeeGradeCode = 'AA' | 'AB' | 'PB' | 'C' | 'E' | 'TT';
export type CoffeePrepOption = 'Green Beans' | 'Medium Roast' | 'Dark Roast';

export interface GradeCatalogItem {
  code: CoffeeGradeCode;
  name: string;
  screenSize: string;
  cupProfile: string;
  baseRoastedKgPrice: number;
  image: string;
}

export interface RegionCatalogItem {
  name: string;
  altitude: string;
  notes: string;
}

export interface PackSizeDefinition {
  label: PackSize;
  kgEquivalent: number;
  multiplier: number;
}

export interface GeoapifySuggestion {
  formatted: string;
  address_line1?: string;
  address_line2?: string;
  county?: string;
  state?: string;
  city?: string;
  lat: number;
  lon: number;
}

@Component({
  selector: 'app-purchase-coffee',
  standalone: true,
  imports: [CommonModule, FormsModule, HomeBrandBar, PreventDoubleClickDirective],
  templateUrl: './purchase-coffee.html'
})
export class PurchaseCoffee implements OnInit, OnDestroy {
  cart = inject(CartService);
  auth = inject(AuthService);
  private http = inject(HttpClient);
  private router = inject(Router);
  private platformId = inject(PLATFORM_ID);

  private getApiBase(): string {
    const raw = environment.apiUrl.trim().replace(/\/+$/, '');
    return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  }

  // All Kenya Coffee Grades
  grades: GradeCatalogItem[] = [
    {
      code: 'AA',
      name: 'Grade AA',
      screenSize: 'Screen 18+ (7.2mm)',
      cupProfile: 'Flagship bold beans with bright berry acidity, full body, and rich aroma',
      baseRoastedKgPrice: 4000,
      image: '/Images/grade-aa.jpg'
    },
    {
      code: 'AB',
      name: 'Grade AB',
      screenSize: 'Screen 15–16 (6.2–6.8mm)',
      cupProfile: 'Classic Kenyan balance combining A and B screen lots with crisp sweetness',
      baseRoastedKgPrice: 3700,
      image: '/Images/grade-ab.jpg'
    },
    {
      code: 'PB',
      name: 'Grade PB (Peaberry)',
      screenSize: 'Single Round Bean',
      cupProfile: 'Rare single-seed cherry lot prized for concentrated fruit & caramel sweetness',
      baseRoastedKgPrice: 4400,
      image: '/Images/grade-pb.jpg'
    },
    {
      code: 'E',
      name: 'Grade E (Elephant)',
      screenSize: 'Screen 20+ Extra Large',
      cupProfile: 'Extra-large twin-seed beans delivering deep cocoa, spice, and velvety body',
      baseRoastedKgPrice: 3900,
      image: '/Images/grade-e.jpg'
    },
    {
      code: 'C',
      name: 'Grade C',
      screenSize: 'Screen 12–14',
      cupProfile: 'Smaller dense beans offering a smooth, approachable, and clean daily cup',
      baseRoastedKgPrice: 3200,
      image: '/Images/grade-c.jpg'
    },
    {
      code: 'TT',
      name: 'Grade TT',
      screenSize: 'Light-Density AA/AB Separation',
      cupProfile: 'Air-separated lighter beans from AA/AB lots with lively floral and citrus notes',
      baseRoastedKgPrice: 3400,
      image: '/Images/grade-tt.jpg'
    }
  ];

  // Exact 7 Listed Coffee-Growing Regions
  regions: RegionCatalogItem[] = [
    {
      name: 'Kirinyaga',
      altitude: '1,600 – 2,000 MASL',
      notes: 'Southern Mount Kenya slopes; floral aromatics, cranberry, and blackcurrant sweetness'
    },
    {
      name: 'Nyeri',
      altitude: '1,700 – 2,100 MASL',
      notes: 'Volcanic red loam soils; vibrant citrus acidity, blackcurrant, and wine-like complexity'
    },
    {
      name: "Murang'a",
      altitude: '1,500 – 1,950 MASL',
      notes: 'Aberdare foothills; floral aroma, bright berry notes, and balanced medium body'
    },
    {
      name: 'Kiambu',
      altitude: '1,500 – 2,100 MASL',
      notes: 'Central highlands; round cocoa richness, tropical fruit, and full velvety body'
    },
    {
      name: 'Kericho',
      altitude: '1,700 – 2,150 MASL',
      notes: 'Rift Valley highland plateau; crisp acidity, sweet berry brightness, and clean finish'
    },
    {
      name: 'Nandi',
      altitude: '1,700 – 2,100 MASL',
      notes: 'Nandi Hills volcanic loam; lively citrus, cane sugar sweetness, and floral clarity'
    },
    {
      name: 'Machakos',
      altitude: '1,400 – 1,900 MASL',
      notes: 'Ukambani hills; smooth chocolate, roasted nuts, gentle acidity, and sweet finish'
    }
  ];

  // Preparation / Roast Options (Whole Beans Only)
  prepOptions: Array<{
    value: CoffeePrepOption;
    title: string;
    subtitle: string;
    badge: string;
  }> = [
    {
      value: 'Green Beans',
      title: 'Green Beans (Unroasted)',
      subtitle: 'Raw, export-standard whole green coffee beans ready for your own roaster',
      badge: 'Unroasted Whole Beans'
    },
    {
      value: 'Medium Roast',
      title: 'Medium Roast',
      subtitle: 'Freshly roasted whole beans highlighting bright Kenyan acidity and origin character',
      badge: 'Roasted Whole Beans'
    },
    {
      value: 'Dark Roast',
      title: 'Dark Roast',
      subtitle: 'Bold whole-bean roast with deep dark chocolate, smoky molasses, and full body',
      badge: 'Roasted Whole Beans'
    }
  ];

  // Local Pack Sizes from 50g to 5kg
  packSizes: PackSizeDefinition[] = [
    { label: '50g', kgEquivalent: 0.05, multiplier: 0.06 },
    { label: '100g', kgEquivalent: 0.1, multiplier: 0.115 },
    { label: '200g', kgEquivalent: 0.2, multiplier: 0.22 },
    { label: '250g', kgEquivalent: 0.25, multiplier: 0.27 },
    { label: '300g', kgEquivalent: 0.3, multiplier: 0.32 },
    { label: '500g', kgEquivalent: 0.5, multiplier: 0.52 },
    { label: '1kg', kgEquivalent: 1, multiplier: 1.0 },
    { label: '2kg', kgEquivalent: 2, multiplier: 1.94 },
    { label: '3kg', kgEquivalent: 3, multiplier: 2.85 },
    { label: '4kg', kgEquivalent: 4, multiplier: 3.72 },
    { label: '5kg', kgEquivalent: 5, multiplier: 4.5 }
  ];

  // Active Custom Coffee Selections
  selectedGrade = signal<CoffeeGradeCode>('AA');
  selectedRegion = signal<string>('Kirinyaga');
  selectedPrep = signal<CoffeePrepOption>('Medium Roast');
  selectedPackSize = signal<PackSize>('500g');
  selectedQuantity = signal<number>(1);
  addedToCartFeedback = signal<boolean>(false);

  currentGradeInfo = computed(
    () => this.grades.find((g) => g.code === this.selectedGrade()) || this.grades[0]
  );

  currentPackInfo = computed(
    () => this.packSizes.find((p) => p.label === this.selectedPackSize()) || this.packSizes[5]
  );

  configuredUnitPrice = computed(() => {
    const baseKg = this.currentGradeInfo().baseRoastedKgPrice;
    const prepAdjustedKg = this.selectedPrep() === 'Green Beans' ? baseKg * 0.8 : baseKg;
    const rawTotal = prepAdjustedKg * this.currentPackInfo().multiplier;
    return Math.max(100, Math.round(rawTotal / 10) * 10);
  });

  configuredLineTotal = computed(() => this.configuredUnitPrice() * this.selectedQuantity());

  // Cart & Checkout Drawer State
  drawerOpen = signal<boolean>(false);
  checkoutStep = signal<'cart' | 'delivery' | 'confirm'>('cart');
  submittingOrder = signal<boolean>(false);
  orderSuccessNumber = signal<string | null>(null);
  orderError = signal<string>('');
  draftSavedAt = signal<string>('');

  // Leaflet & Backend-Proxied Geoapify State
  mapsReady = signal<boolean>(false);
  addressSuggestions = signal<GeoapifySuggestion[]>([]);
  searchingAddress = signal<boolean>(false);
  locatingGps = signal<boolean>(false);
  geocodeNotice = signal<string>('');
  private leafletModule: any = null;
  private leafletMap: any = null;
  private leafletMarker: any = null;
  private searchDebounceTimer: any = null;
  private activeSearchController: AbortController | null = null;
  private lastSyncedOwner = '';

  counties = [
    'Nairobi',
    'Kiambu',
    "Murang'a",
    'Nyeri',
    'Kirinyaga',
    'Kericho',
    'Nandi',
    'Machakos',
    'Nakuru',
    'Uasin Gishu',
    'Mombasa',
    'Kisumu'
  ];

  deliveryForm = this.createEmptyDeliveryForm();

  subtotal = this.cart.subtotal;

  deliveryFee = computed(() => {
    if (this.cart.items().length === 0) return 0;
    return this.deliveryForm.deliveryMethod === 'Doorstep Delivery' ? 350 : 150;
  });

  grandTotal = computed(() => this.subtotal() + this.deliveryFee());

  private syncFormOnUserChange = effect(() => {
    const owner = this.getActiveOwnerKey();
    if (owner !== this.lastSyncedOwner) {
      queueMicrotask(() => this.syncDeliveryStateForCurrentUser());
    }
  });

  ngOnInit(): void {
    this.syncDeliveryStateForCurrentUser();
  }

  ngOnDestroy(): void {
    if (this.searchDebounceTimer) {
      clearTimeout(this.searchDebounceTimer);
    }
    this.activeSearchController?.abort();
    this.destroyLeafletMap();
  }

  private createEmptyDeliveryForm() {
    return {
      fullName: '',
      phone: '',
      email: '',
      deliveryMethod: 'Doorstep Delivery' as 'Doorstep Delivery' | 'Pickup Station',
      county: 'Nairobi',
      deliveryLocation: '',
      notes: '',
      latitude: -1.286389,
      longitude: 36.817223,
      mapsUrl: ''
    };
  }

  private getActiveOwnerKey(): string {
    return this.auth.currentUser()?.email?.trim().toLowerCase() || 'guest';
  }

  private getDraftStorageKey(): string {
    return `${CHECKOUT_DRAFT_PREFIX}:${this.getActiveOwnerKey()}`;
  }

  private syncDeliveryStateForCurrentUser(): void {
    const owner = this.getActiveOwnerKey();
    this.lastSyncedOwner = owner;

    // Reset to a clean slate before restoring user-scoped draft
    this.deliveryForm = this.createEmptyDeliveryForm();
    this.checkoutStep.set('cart');
    this.draftSavedAt.set('');

    this.restoreCheckoutDraft();

    const user = this.auth.currentUser();
    if (user) {
      if (!this.deliveryForm.fullName) this.deliveryForm.fullName = user.name || '';
      if (!this.deliveryForm.phone && user.phone) this.deliveryForm.phone = user.phone;
      // Always bind logged-in checkout orders to the signed-in account's email
      this.deliveryForm.email = user.email || '';
    }
  }

  private destroyLeafletMap(): void {
    if (this.leafletMap) {
      this.leafletMap.remove();
      this.leafletMap = null;
      this.leafletMarker = null;
    }
  }

  goToExportInquiry(): void {
    this.router.navigate(['/'], { fragment: 'inquiry' }).then(() => {
      if (isPlatformBrowser(this.platformId)) {
        setTimeout(() => {
          const el = document.getElementById('inquiry');
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        }, 150);
      }
    });
  }

  selectPreparation(prep: CoffeePrepOption): void {
    this.selectedPrep.set(prep);
  }

  adjustConfiguredQuantity(delta: number): void {
    this.selectedQuantity.update((q) => Math.max(1, q + delta));
  }

  getPackPricePreview(pack: PackSizeDefinition): number {
    const baseKg = this.currentGradeInfo().baseRoastedKgPrice;
    const prepAdjustedKg = this.selectedPrep() === 'Green Beans' ? baseKg * 0.8 : baseKg;
    return Math.max(100, Math.round((prepAdjustedKg * pack.multiplier) / 10) * 10);
  }

  addConfiguredLotToCart(): void {
    const grade = this.selectedGrade();
    const region = this.selectedRegion();
    const prep = this.selectedPrep();
    const isGreen = prep === 'Green Beans';
    const coffeeForm: CoffeeForm = isGreen ? 'Green Beans' : 'Roasted Beans';
    const roastLevel: RoastLevel = isGreen ? null : prep;
    const packSize = this.selectedPackSize();
    const unitPrice = this.configuredUnitPrice();
    const quantity = this.selectedQuantity();

    this.cart.addItem({
      region,
      coffeeForm,
      roastLevel,
      packSize,
      quantity,
      unitPrice,
      image: this.currentGradeInfo().image,
      productName: `${region} Grade ${grade}`,
      grade
    });

    this.saveCheckoutDraft();
    this.selectedQuantity.set(1);
    this.addedToCartFeedback.set(true);
    setTimeout(() => this.addedToCartFeedback.set(false), 1600);
  }

  saveCheckoutDraft(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    try {
      localStorage.removeItem('kilimo_checkout_draft');
      const owner = this.getActiveOwnerKey();
      const user = this.auth.currentUser();
      if (user?.email) {
        this.deliveryForm.email = user.email;
      }

      localStorage.setItem(
        this.getDraftStorageKey(),
        JSON.stringify({
          ownerEmail: owner,
          deliveryForm: this.deliveryForm,
          step: this.checkoutStep()
        })
      );
      this.draftSavedAt.set('Progress saved');
    } catch {}
  }

  private restoreCheckoutDraft(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    try {
      // Purge any legacy un-scoped draft from older sessions
      localStorage.removeItem('kilimo_checkout_draft');

      const expectedOwner = this.getActiveOwnerKey();
      const raw = localStorage.getItem(this.getDraftStorageKey());
      if (!raw) return;

      const parsed = JSON.parse(raw);
      if (parsed.ownerEmail !== expectedOwner) {
        localStorage.removeItem(this.getDraftStorageKey());
        return;
      }

      if (parsed.deliveryForm) {
        this.deliveryForm = { ...this.deliveryForm, ...parsed.deliveryForm };
      }
      if (parsed.step && ['cart', 'delivery', 'confirm'].includes(parsed.step)) {
        this.checkoutStep.set(parsed.step);
      }
      this.draftSavedAt.set('Restored saved progress');
    } catch {}
  }

  private clearCheckoutDraft(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    localStorage.removeItem('kilimo_checkout_draft');
    localStorage.removeItem(this.getDraftStorageKey());
    this.draftSavedAt.set('');
  }

  changeItemQuantity(item: CartItem, delta: number): void {
    this.cart.updateQuantity(item.key, delta);
    this.saveCheckoutDraft();
  }

  removeCartItem(item: CartItem): void {
    this.cart.removeItem(item.key);
    this.saveCheckoutDraft();
  }

  openCartDrawer(step?: 'cart' | 'delivery' | 'confirm'): void {
    this.orderError.set('');
    this.orderSuccessNumber.set(null);
    this.drawerOpen.set(true);
    this.goToStep(step || this.checkoutStep());
  }

  closeCartDrawer(): void {
    this.saveCheckoutDraft();
    this.addressSuggestions.set([]);
    this.destroyLeafletMap();
    this.drawerOpen.set(false);
  }

  goToStep(step: 'cart' | 'delivery' | 'confirm'): void {
    this.orderError.set('');
    this.addressSuggestions.set([]);
    if (step !== 'delivery') {
      this.destroyLeafletMap();
    }
    this.checkoutStep.set(step);
    this.saveCheckoutDraft();
    if (step === 'delivery') {
      this.initDeliveryMap();
    }
  }

  // --- BACKEND-PROXIED GEOAPIFY AUTOCOMPLETE & LEAFLET MAP ---

  onDeliveryLocationInput(query: string): void {
    this.saveCheckoutDraft();
    this.geocodeNotice.set('');

    if (this.searchDebounceTimer) {
      clearTimeout(this.searchDebounceTimer);
    }

    const trimmed = (query || '').trim();
    if (trimmed.length < 3) {
      this.addressSuggestions.set([]);
      this.searchingAddress.set(false);
      return;
    }

    this.searchDebounceTimer = setTimeout(() => {
      this.fetchGeoapifySuggestions(trimmed);
    }, 250);
  }

  private async fetchGeoapifySuggestions(query: string): Promise<void> {
    this.activeSearchController?.abort();
    this.activeSearchController = new AbortController();
    this.searchingAddress.set(true);

    try {
      const biasLat = this.deliveryForm.latitude || -1.286389;
      const biasLon = this.deliveryForm.longitude || 36.817223;
      const url =
        `${this.getApiBase()}/config/geocode/autocomplete` +
        `?text=${encodeURIComponent(query)}` +
        `&lat=${encodeURIComponent(String(biasLat))}` +
        `&lon=${encodeURIComponent(String(biasLon))}`;

      const response = await fetch(url, { signal: this.activeSearchController.signal });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        this.searchingAddress.set(false);
        this.addressSuggestions.set([]);
        if (data?.message) {
          this.geocodeNotice.set(data.message);
        }
        return;
      }

      this.geocodeNotice.set('');
      this.addressSuggestions.set(Array.isArray(data.results) ? data.results : []);
      this.searchingAddress.set(false);
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        this.searchingAddress.set(false);
      }
    }
  }

  selectAddressSuggestion(suggestion: GeoapifySuggestion): void {
    this.addressSuggestions.set([]);
    this.geocodeNotice.set('');
    this.syncCountyFromGeoapify(suggestion);
    this.setPinnedCoordinates(suggestion.lat, suggestion.lon, suggestion.formatted, 16);
  }

  useCurrentGpsLocation(): void {
    if (!isPlatformBrowser(this.platformId) || !navigator.geolocation) {
      this.orderError.set('GPS location is not supported by your browser.');
      return;
    }

    this.locatingGps.set(true);
    this.orderError.set('');

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        this.locatingGps.set(false);
        await this.reverseGeocodeAndPin(lat, lng, 16);
      },
      () => {
        this.locatingGps.set(false);
        this.orderError.set(
          'Could not read GPS location. Please allow location permission or drag the map pin manually.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  private async reverseGeocodeAndPin(lat: number, lng: number, zoom?: number): Promise<void> {
    this.setPinnedCoordinates(lat, lng, undefined, zoom);

    try {
      const url =
        `${this.getApiBase()}/config/geocode/reverse` +
        `?lat=${encodeURIComponent(String(lat))}` +
        `&lon=${encodeURIComponent(String(lng))}`;
      const res = await fetch(url);
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        if (data?.message) {
          this.geocodeNotice.set(data.message);
        }
        return;
      }

      this.geocodeNotice.set('');
      const first: GeoapifySuggestion | undefined = data.results?.[0];
      if (first) {
        this.syncCountyFromGeoapify(first);
        if (first.formatted) {
          this.deliveryForm.deliveryLocation = first.formatted;
          this.saveCheckoutDraft();
        }
      }
    } catch {}
  }

  private syncCountyFromGeoapify(place: GeoapifySuggestion): void {
    const rawRegion = `${place.county || ''} ${place.state || ''} ${place.city || ''}`.toLowerCase();
    const matchedCounty = this.counties.find((c) => rawRegion.includes(c.toLowerCase()));
    if (matchedCounty) {
      this.deliveryForm.county = matchedCounty;
    }
  }

  private setPinnedCoordinates(
    lat: number,
    lng: number,
    formattedAddress?: string,
    zoom?: number
  ): void {
    const roundedLat = Number(lat.toFixed(6));
    const roundedLng = Number(lng.toFixed(6));

    this.deliveryForm.latitude = roundedLat;
    this.deliveryForm.longitude = roundedLng;
    this.deliveryForm.mapsUrl = `https://www.google.com/maps?q=${roundedLat},${roundedLng}`;
    if (formattedAddress) {
      this.deliveryForm.deliveryLocation = formattedAddress;
    }

    if (this.leafletMarker) {
      this.leafletMarker.setLatLng([roundedLat, roundedLng]);
    }
    if (this.leafletMap) {
      if (zoom) {
        this.leafletMap.setView([roundedLat, roundedLng], zoom);
      } else {
        this.leafletMap.panTo([roundedLat, roundedLng]);
      }
    }

    this.saveCheckoutDraft();
  }

  async initDeliveryMap(): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;

    try {
      if (!this.leafletModule) {
        const imported = await import('leaflet');
        this.leafletModule = imported.default || imported;
      }

      setTimeout(() => {
        const mapEl = document.getElementById('delivery-map');
        if (!mapEl || !this.leafletModule) return;

        this.destroyLeafletMap();

        const L = this.leafletModule;
        const initialLat = this.deliveryForm.latitude || -1.286389;
        const initialLng = this.deliveryForm.longitude || 36.817223;

        this.leafletMap = L.map(mapEl, {
          center: [initialLat, initialLng],
          zoom: 14,
          zoomControl: true
        });

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '&copy; OpenStreetMap contributors'
        }).addTo(this.leafletMap);

        const pinIcon = L.divIcon({
          className: 'kilimo-map-pin',
          html: `
            <div style="width:34px;height:34px;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 3px 5px rgba(0,0,0,0.4));">
              <svg viewBox="0 0 24 24" width="34" height="34" fill="#2E7D32" stroke="#FFFFFF" stroke-width="1.8">
                <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z"/>
              </svg>
            </div>
          `,
          iconSize: [34, 34],
          iconAnchor: [17, 34]
        });

        this.leafletMarker = L.marker([initialLat, initialLng], {
          draggable: true,
          icon: pinIcon
        }).addTo(this.leafletMap);

        this.leafletMarker.on('dragend', () => {
          const pos = this.leafletMarker.getLatLng();
          this.reverseGeocodeAndPin(pos.lat, pos.lng);
        });

        this.leafletMap.on('click', (e: any) => {
          this.reverseGeocodeAndPin(e.latlng.lat, e.latlng.lng);
        });

        this.mapsReady.set(true);
        setTimeout(() => this.leafletMap?.invalidateSize(), 150);
      }, 80);
    } catch {
      this.mapsReady.set(false);
    }
  }

  proceedToConfirm(): void {
    this.orderError.set('');
    if (
      !this.deliveryForm.fullName.trim() ||
      !this.deliveryForm.phone.trim() ||
      !this.deliveryForm.deliveryLocation.trim()
    ) {
      this.orderError.set('Please enter your full name, phone number, and delivery location.');
      setTimeout(() => {
        const drawerBody = document.getElementById('checkout-drawer-body');
        focusFirstInvalidField(drawerBody);
      }, 0);
      return;
    }

    if (!this.deliveryForm.mapsUrl && this.deliveryForm.latitude && this.deliveryForm.longitude) {
      this.deliveryForm.mapsUrl = `https://www.google.com/maps?q=${this.deliveryForm.latitude},${this.deliveryForm.longitude}`;
    }

    this.goToStep('confirm');
  }

  submitOrder(): void {
    if (this.submittingOrder() || this.cart.items().length === 0) return;

    this.submittingOrder.set(true);
    this.orderError.set('');

    const activeUser = this.auth.currentUser();
    const boundEmail = activeUser?.email?.trim() || this.deliveryForm.email.trim();

    const mappedItems = this.cart.items().map((item: CartItem) => {
      const isGreen = item.coffeeForm === 'Green Beans';

      return {
        grade: item.grade || 'AA',
        region: item.region || 'Kirinyaga',
        coffeeForm: isGreen ? 'Green Beans' : 'Roasted Beans',
        roastLevel: isGreen ? null : item.roastLevel || 'Medium Roast',
        beanFormat: 'Whole Beans',
        packSize: item.packSize,
        quantity: item.quantity,
        unitPrice: item.unitPrice
      };
    });

    const payload = {
      saleType: 'Local Sale',
      deliveryMethod: this.deliveryForm.deliveryMethod,
      customer: {
        fullName: this.deliveryForm.fullName.trim(),
        phone: this.deliveryForm.phone.trim(),
        email: boundEmail,
        deliveryMethod: this.deliveryForm.deliveryMethod,
        county: this.deliveryForm.county,
        deliveryLocation: this.deliveryForm.deliveryLocation.trim(),
        notes: this.deliveryForm.notes.trim(),
        latitude: this.deliveryForm.latitude,
        longitude: this.deliveryForm.longitude,
        mapsUrl: this.deliveryForm.mapsUrl
      },
      items: mappedItems,
      subtotal: this.subtotal(),
      deliveryFee: this.deliveryFee(),
      totalAmount: this.grandTotal()
    };

    this.http.post<any>(`${this.getApiBase()}/orders`, payload).subscribe({
      next: (res) => {
        this.submittingOrder.set(false);
        this.orderSuccessNumber.set(res.order?.orderNumber || res.orderNumber || 'KLM-ORDER');
        this.clearCheckoutDraft();
        this.cart.clearCart();
      },
      error: (err) => {
        this.submittingOrder.set(false);
        this.orderError.set(err.error?.message || 'Could not place order. Please try again.');
      }
    });
  }
}
