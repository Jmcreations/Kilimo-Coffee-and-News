import {
  Component,
  OnInit,
  OnDestroy,
  inject,
  signal,
  computed,
  PLATFORM_ID
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { HomeBrandBar } from '../home-brand-bar/home-brand-bar';
import { CartItem, CartService } from '../../services/cart-service';
import { AuthService } from '../../services/auth.service';
import { PreventDoubleClickDirective } from '../../directives/prevent-double-click';
import { environment } from '../../../environments/environment';

const CHECKOUT_DRAFT_KEY = 'kilimo_checkout_draft';

export type CoffeeGradeCode = 'AA' | 'AB' | 'PB' | 'C' | 'E' | 'TT';
export type CoffeePrepOption = 'Green Beans' | 'Medium Roast' | 'Dark Roast';
export type PackSizeOption =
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
  image: string;
}

export interface PackSizeDefinition {
  label: PackSizeOption;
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

  // All Kenya Coffee Directorate / NCE Grades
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
      image: '/Images/export.jpg'
    },
    {
      code: 'C',
      name: 'Grade C',
      screenSize: 'Screen 12–14',
      cupProfile: 'Smaller dense beans offering a smooth, approachable, and clean daily cup',
      baseRoastedKgPrice: 3200,
      image: '/Images/kirinyaga.jpg'
    },
    {
      code: 'TT',
      name: 'Grade TT',
      screenSize: 'Light-Density AA/AB Separation',
      cupProfile: 'Air-separated lighter beans from AA/AB lots with lively floral and citrus notes',
      baseRoastedKgPrice: 3400,
      image: '/Images/muranga.jpg'
    }
  ];

  // All Listed Coffee-Growing Regions
  regions: RegionCatalogItem[] = [
    {
      name: 'Nyeri',
      altitude: '1,850 – 1,950 MASL',
      notes: 'Volcanic red loam soils; blackcurrant, vibrant citrus, and wine-like complexity',
      image: '/Images/grade-aa.jpg'
    },
    {
      name: 'Kirinyaga',
      altitude: '1,750 – 1,900 MASL',
      notes: 'Southern Mount Kenya slopes; floral jasmine, blood orange, and cane sugar',
      image: '/Images/kirinyaga.jpg'
    },
    {
      name: 'Murang\'a',
      altitude: '1,800 – 1,920 MASL',
      notes: 'Aberdare foothills; sweet stone fruit, caramel body, and lingering finish',
      image: '/Images/muranga.jpg'
    },
    {
      name: 'Kiambu',
      altitude: '1,700 – 1,850 MASL',
      notes: 'Highland estates; roasted hazelnut, dark chocolate, and heavy crema',
      image: '/Images/grade-pb.jpg'
    },
    {
      name: 'Embu',
      altitude: '1,650 – 1,850 MASL',
      notes: 'Eastern Mount Kenya slopes; red plum, honeyed sweetness, and clean finish',
      image: '/Images/grade-ab.jpg'
    },
    {
      name: 'Meru',
      altitude: '1,650 – 1,880 MASL',
      notes: 'Rich volcanic soils; balanced cocoa, mild berry brightness, and silky body',
      image: '/Images/export.jpg'
    }
  ];

  // Preparation / Roast Options (For Local Sales)
  prepOptions: Array<{
    value: CoffeePrepOption;
    title: string;
    subtitle: string;
    badge: string;
  }> = [
    {
      value: 'Green Beans',
      title: 'Green Beans (Unroasted)',
      subtitle: 'Raw, export-standard dried green coffee beans ready for your own roaster',
      badge: 'Unroasted'
    },
    {
      value: 'Medium Roast',
      title: 'Medium Roast',
      subtitle: 'Balanced caramelization highlighting bright Kenyan acidity and origin character',
      badge: 'Fresh Roast'
    },
    {
      value: 'Dark Roast',
      title: 'Dark Roast',
      subtitle: 'Bold, low-acid roast with deep dark chocolate, smoky molasses, and full body',
      badge: 'Bold Roast'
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
  selectedRegion = signal<string>('Nyeri');
  selectedPrep = signal<CoffeePrepOption>('Medium Roast');
  selectedGrind = signal<string>('Whole Bean');
  selectedPackSize = signal<PackSizeOption>('500g');
  selectedQuantity = signal<number>(1);
  addedToCartFeedback = signal<boolean>(false);

  currentGradeInfo = computed(
    () => this.grades.find((g) => g.code === this.selectedGrade()) || this.grades[0]
  );

  currentRegionInfo = computed(
    () => this.regions.find((r) => r.name === this.selectedRegion()) || this.regions[0]
  );

  currentPackInfo = computed(
    () => this.packSizes.find((p) => p.label === this.selectedPackSize()) || this.packSizes[5]
  );

  configuredUnitPrice = computed(() => {
    const baseKg = this.currentGradeInfo().baseRoastedKgPrice;
    // Green unroasted beans carry a 20% discount compared to roasted beans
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

  // Leaflet & Geoapify State
  mapsReady = signal<boolean>(false);
  addressSuggestions = signal<GeoapifySuggestion[]>([]);
  searchingAddress = signal<boolean>(false);
  locatingGps = signal<boolean>(false);
  addressSearchError = signal<string>('');
  private leafletModule: any = null;
  private leafletMap: any = null;
  private leafletMarker: any = null;
  private searchDebounceTimer: any = null;
  private activeSearchController: AbortController | null = null;

  counties = [
    'Nairobi',
    'Kiambu',
    'Murang\'a',
    'Nyeri',
    'Kirinyaga',
    'Embu',
    'Meru',
    'Nakuru',
    'Uasin Gishu',
    'Mombasa',
    'Kisumu',
    'Machakos'
  ];

  deliveryForm = {
    fullName: '',
    phone: '',
    email: '',
    deliveryMethod: 'Doorstep Delivery' as 'Doorstep Delivery' | 'Pickup Station',
    county: 'Nairobi',
    deliveryLocation: '',
    notes: '',
    latitude: -1.286389 as number | null,
    longitude: 36.817223 as number | null,
    mapsUrl: ''
  };

  subtotal = computed(() =>
    this.cart.items().reduce((sum, item) => sum + item.unitPrice * item.quantity, 0)
  );

  deliveryFee = computed(() => {
    if (this.cart.items().length === 0) return 0;
    return this.deliveryForm.deliveryMethod === 'Doorstep Delivery' ? 350 : 150;
  });

  grandTotal = computed(() => this.subtotal() + this.deliveryFee());

  ngOnInit(): void {
    this.restoreCheckoutDraft();

    const user = this.auth.currentUser();
    if (user) {
      if (!this.deliveryForm.fullName) this.deliveryForm.fullName = user.name || '';
      if (!this.deliveryForm.email) this.deliveryForm.email = user.email || '';
      if (!this.deliveryForm.phone && user.phone) this.deliveryForm.phone = user.phone;
    }
  }

  ngOnDestroy(): void {
    if (this.searchDebounceTimer) {
      clearTimeout(this.searchDebounceTimer);
    }
    this.activeSearchController?.abort();
    this.destroyLeafletMap();
  }

  private destroyLeafletMap(): void {
    if (this.leafletMap) {
      this.leafletMap.remove();
      this.leafletMap = null;
      this.leafletMarker = null;
    }
  }

  // Navigate to Home page #inquiry section for International Export (Green Beans Only)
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
    if (prep === 'Green Beans') {
      this.selectedGrind.set('Unroasted Green Beans');
    } else if (this.selectedGrind() === 'Unroasted Green Beans') {
      this.selectedGrind.set('Whole Bean');
    }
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
    const grind = isGreen ? 'Unroasted Green Beans' : this.selectedGrind();
    const packSize = this.selectedPackSize();
    const unitPrice = this.configuredUnitPrice();
    const quantity = this.selectedQuantity();

    const payload: Omit<CartItem, 'key'> = {
      grade,
      region,
      coffeeForm: isGreen ? 'Green Beans' : 'Roasted Beans',
      roastLevel: prep === 'Green Beans' ? null : prep,
      packSize,
      unitPrice,
      image: this.currentGradeInfo().image,
      productName: `${region} Grade ${grade}`,
      grindPreference: grind,
      quantity
    };

    this.cart.addItem(payload);

    this.saveCheckoutDraft();
    this.selectedQuantity.set(1);
    this.addedToCartFeedback.set(true);
    setTimeout(() => this.addedToCartFeedback.set(false), 1600);
  }

  saveCheckoutDraft(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    try {
      localStorage.setItem(
        CHECKOUT_DRAFT_KEY,
        JSON.stringify({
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
      const raw = localStorage.getItem(CHECKOUT_DRAFT_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed.deliveryForm) {
        this.deliveryForm = { ...this.deliveryForm, ...parsed.deliveryForm };
        if (
          this.deliveryForm.latitude !== null &&
          this.deliveryForm.longitude !== null
        ) {
          this.deliveryForm.mapsUrl = this.getOpenStreetMapUrl(
            this.deliveryForm.latitude,
            this.deliveryForm.longitude
          );
        } else {
          this.deliveryForm.mapsUrl = '';
        }
      }
      if (parsed.step && ['cart', 'delivery', 'confirm'].includes(parsed.step)) {
        this.checkoutStep.set(parsed.step);
      }
      this.draftSavedAt.set('Restored saved progress');
    } catch {}
  }

  private clearCheckoutDraft(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    localStorage.removeItem(CHECKOUT_DRAFT_KEY);
    this.draftSavedAt.set('');
  }

  changeItemQuantity(item: CartItem, delta: number): void {
    const nextQty = item.quantity + delta;
    if (nextQty <= 0) {
      this.removeCartItem(item);
      return;
    }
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

  // --- GEOAPIFY AUTOCOMPLETE & LEAFLET MAP ---

  onDeliveryLocationInput(query: string): void {
    this.deliveryForm.latitude = null;
    this.deliveryForm.longitude = null;
    this.deliveryForm.mapsUrl = '';
    this.leafletMarker?.setOpacity(0);
    this.addressSearchError.set('');
    this.addressSuggestions.set([]);
    this.saveCheckoutDraft();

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
      const params = new URLSearchParams({ text: query });
      if (this.deliveryForm.latitude !== null && this.deliveryForm.longitude !== null) {
        params.set('lat', String(this.deliveryForm.latitude));
        params.set('lon', String(this.deliveryForm.longitude));
      }

      const response = await fetch(
        `${this.getApiBase()}/config/geocode/autocomplete?${params.toString()}`,
        { signal: this.activeSearchController.signal }
      );
      if (!response.ok) {
        const error = await response.json().catch(() => null);
        this.addressSearchError.set(
          error?.message || 'Address search is temporarily unavailable.'
        );
        this.searchingAddress.set(false);
        return;
      }

      const data = await response.json();
      this.addressSuggestions.set(Array.isArray(data.results) ? data.results : []);
      this.searchingAddress.set(false);
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        this.addressSearchError.set('Could not reach address search. Please try again.');
        this.searchingAddress.set(false);
      }
    }
  }

  selectAddressSuggestion(suggestion: GeoapifySuggestion): void {
    this.addressSuggestions.set([]);
    this.addressSearchError.set('');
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
      const params = new URLSearchParams({ lat: String(lat), lon: String(lng) });
      const res = await fetch(
        `${this.getApiBase()}/config/geocode/reverse?${params.toString()}`
      );
      if (!res.ok) {
        this.addressSearchError.set('Address lookup is unavailable; the pin coordinates were saved.');
        return;
      }

      const data = await res.json();
      const first: GeoapifySuggestion | undefined = data.results?.[0];
      if (first) {
        this.syncCountyFromGeoapify(first);
        if (first.formatted) {
          this.deliveryForm.deliveryLocation = first.formatted;
          this.saveCheckoutDraft();
        }
      }
    } catch {
      this.addressSearchError.set('Address lookup is unavailable; the pin coordinates were saved.');
    }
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
    this.deliveryForm.mapsUrl = this.getOpenStreetMapUrl(roundedLat, roundedLng, zoom);
    if (formattedAddress) {
      this.deliveryForm.deliveryLocation = formattedAddress;
    }

    if (this.leafletMarker) {
      this.leafletMarker.setOpacity(1);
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

  private getOpenStreetMapUrl(lat: number, lon: number, zoom = 16): string {
    return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=${zoom}/${lat}/${lon}`;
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
        const initialLat = this.deliveryForm.latitude ?? -1.286389;
        const initialLng = this.deliveryForm.longitude ?? 36.817223;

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
            <div style="width:32px;height:32px;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 3px 5px rgba(0,0,0,0.35));">
              <svg viewBox="0 0 24 24" width="32" height="32" fill="#2E7D32" stroke="#FFFFFF" stroke-width="1.8">
                <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z"/>
              </svg>
            </div>
          `,
          iconSize: [32, 32],
          iconAnchor: [16, 32]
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
      return;
    }

    if (
      !this.deliveryForm.mapsUrl &&
      this.deliveryForm.latitude !== null &&
      this.deliveryForm.longitude !== null
    ) {
      this.deliveryForm.mapsUrl = this.getOpenStreetMapUrl(
        this.deliveryForm.latitude,
        this.deliveryForm.longitude
      );
    }

    this.goToStep('confirm');
  }

  submitOrder(): void {
    if (this.submittingOrder() || this.cart.items().length === 0) return;

    this.submittingOrder.set(true);
    this.orderError.set('');

    const mappedItems = this.cart.items().map((item: any) => {
      const isGreen =
        item.coffeeForm === 'Green Beans' ||
        item.roastLevel === 'Green Beans' ||
        item.grind === 'Unroasted Green Beans';

      return {
        grade: item.grade || 'AA',
        region: item.region || item.name || 'Nyeri',
        coffeeForm: isGreen ? 'Green Beans' : 'Roasted Beans',
        roastLevel: isGreen ? null : item.roastLevel || 'Medium Roast',
        grind: isGreen ? 'Unroasted Green Beans' : item.grind || 'Whole Bean',
        packSize: item.packSize || item.size || '500g',
        quantity: Number(item.quantity) || 1,
        unitPrice: Number(item.unitPrice ?? item.price) || 0
      };
    });

    const payload = {
      saleType: 'Local Sale',
      deliveryMethod: this.deliveryForm.deliveryMethod,
      customer: {
        fullName: this.deliveryForm.fullName.trim(),
        phone: this.deliveryForm.phone.trim(),
        email: this.deliveryForm.email.trim(),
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
        const cartAny = this.cart as any;
        if (typeof cartAny.clearCart === 'function') {
          cartAny.clearCart();
        }
      },
      error: (err) => {
        this.submittingOrder.set(false);
        this.orderError.set(err.error?.message || 'Could not place order. Please try again.');
      }
    });
  }
}
