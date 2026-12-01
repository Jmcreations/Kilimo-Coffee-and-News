import {
  Component,
  ElementRef,
  HostListener,
  OnInit,
  computed,
  inject,
  signal
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { AuthService } from '../../services/auth.service';
import { PreventDoubleClickDirective } from '../../directives/prevent-double-click';
import { InvalidForm } from '../../directives/invalid-form';

export interface CountryOption {
  name: string;
  code: string;
}

const ISO_COUNTRY_CODES =
  'AF AL DZ AD AO AG AR AM AU AT AZ BS BH BD BB BY BE BZ BJ BT BO BA BW BR BN BG BF BI CV KH CM CA CF TD CL CN CO KM CD CG CR CI HR CU CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FJ FI FR GA GM GE DE GH GR GD GT GN GW GY HT HN HK HU IS IN ID IR IQ IE IL IT JM JP JO KZ KE KI KW KG LA LV LB LS LR LY LI LT LU MG MW MY MV ML MT MH MR MU MX FM MD MC MN ME MA MZ MM NA NR NP NL NZ NI NE NG KP MK NO OM PK PW PS PA PG PY PE PH PL PT QA RO RU RW KN LC VC WS SM ST SA SN RS SC SL SG SK SI SB SO ZA KR SS ES LK SD SR SE CH SY TW TJ TZ TH TL TG TO TT TN TR TM TV UG UA AE GB US UY UZ VU VA VE VN YE ZM ZW';

function buildCountryOptions(): CountryOption[] {
  const regionNames =
    typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function'
      ? new Intl.DisplayNames(['en'], { type: 'region' })
      : null;

  return ISO_COUNTRY_CODES.split(' ')
    .map((code) => ({
      code,
      name: regionNames?.of(code) || code
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

const COUNTRIES: CountryOption[] = buildCountryOptions();

@Component({
  selector: 'app-inquiry-page',
  standalone: true,
  imports: [CommonModule, FormsModule, PreventDoubleClickDirective, InvalidForm],
  templateUrl: './inquiry-page.html',
  styleUrl: './inquiry-page.scss'
})
export class InquiryPage implements OnInit {
  private http = inject(HttpClient);
  private auth = inject(AuthService);
  private elementRef = inject(ElementRef);

  regions = [
    'Any Highland Region',
    'Kirinyaga',
    'Nyeri',
    "Murang'a",
    'Kiambu',
    'Kericho',
    'Nandi',
    'Machakos'
  ];

  incoterms = ['FOB Mombasa', 'CIF Destination Port', 'Air Freight (JKIA Nairobi)'];

  // Country Selector State
  countryQuery = signal<string>('');
  selectedCountry = signal<CountryOption | null>(null);
  countryDropdownOpen = signal<boolean>(false);
  highlightedCountryIndex = signal<number>(0);

  filteredCountries = computed(() => {
    const q = this.countryQuery().trim().toLowerCase();
    if (!q) {
      return COUNTRIES;
    }

    const startsWith: CountryOption[] = [];
    const contains: CountryOption[] = [];

    for (const c of COUNTRIES) {
      const nameLower = c.name.toLowerCase();
      if (nameLower.startsWith(q) || c.code.toLowerCase() === q) {
        startsWith.push(c);
      } else if (nameLower.includes(q)) {
        contains.push(c);
      }
    }

    return [...startsWith, ...contains];
  });

  formData = {
    fullName: '',
    companyName: '',
    country: '',
    email: '',
    phone: '',
    beanType: 'Green Beans',
    grade: '',
    preferredRegion: 'Any Highland Region',
    volume: '',
    destination: '',
    incoterm: 'FOB Mombasa',
    message: ''
  };

  submitting = signal<boolean>(false);
  submittedReference = signal<string>('');
  errorMessage = signal<string>('');

  ngOnInit(): void {
    const user = this.auth.currentUser();
    if (user) {
      this.formData.fullName = user.name || '';
      this.formData.email = user.email || '';
      if (user.phone) {
        this.formData.phone = user.phone;
      }
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const container = this.elementRef.nativeElement.querySelector('[data-country-selector]');
    if (container && !container.contains(event.target as Node)) {
      this.countryDropdownOpen.set(false);
    }
  }

  getFlagUrl(code: string): string {
    return `https://flagcdn.com/w40/${code.toLowerCase()}.png`;
  }

  onCountryInput(value: string): void {
    this.countryQuery.set(value);
    this.countryDropdownOpen.set(true);
    this.highlightedCountryIndex.set(0);

    const exact = COUNTRIES.find(
      (c) => c.name.toLowerCase() === value.trim().toLowerCase()
    );

    if (exact) {
      this.selectedCountry.set(exact);
      this.formData.country = exact.name;
    } else {
      this.selectedCountry.set(null);
      this.formData.country = '';
    }
  }

  openCountryDropdown(): void {
    this.countryDropdownOpen.set(true);
    this.highlightedCountryIndex.set(0);
  }

  selectCountry(country: CountryOption): void {
    this.selectedCountry.set(country);
    this.countryQuery.set(country.name);
    this.formData.country = country.name;
    this.countryDropdownOpen.set(false);
  }

  clearCountrySelection(event: MouseEvent): void {
    event.stopPropagation();
    this.selectedCountry.set(null);
    this.countryQuery.set('');
    this.formData.country = '';
    this.countryDropdownOpen.set(true);
    this.highlightedCountryIndex.set(0);
  }

  onCountryKeydown(event: KeyboardEvent): void {
    const list = this.filteredCountries();

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.countryDropdownOpen.set(true);
      if (list.length > 0) {
        this.highlightedCountryIndex.update((i) => (i + 1) % list.length);
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.countryDropdownOpen.set(true);
      if (list.length > 0) {
        this.highlightedCountryIndex.update((i) => (i - 1 + list.length) % list.length);
      }
    } else if (event.key === 'Enter' && this.countryDropdownOpen() && list.length > 0) {
      event.preventDefault();
      const target = list[this.highlightedCountryIndex()] || list[0];
      if (target) {
        this.selectCountry(target);
      }
    } else if (event.key === 'Escape') {
      this.countryDropdownOpen.set(false);
    }
  }

  handleSubmit(): void {
    if (this.submitting()) return;

    if (!this.formData.country) {
      this.errorMessage.set('Please select a valid country from the dropdown list.');
      return;
    }

    this.errorMessage.set('');
    this.submittedReference.set('');
    this.submitting.set(true);

    this.http
      .post<{ referenceCode: string }>(`${this.auth.getApiBase()}/inquiries`, {
        ...this.formData,
        beanType: 'Green Beans'
      })
      .subscribe({
        next: (res) => {
          this.submitting.set(false);
          this.submittedReference.set(res.referenceCode || 'EXP-RECEIVED');

          const user = this.auth.currentUser();
          this.selectedCountry.set(null);
          this.countryQuery.set('');
          this.formData = {
            fullName: user?.name || '',
            companyName: '',
            country: '',
            email: user?.email || '',
            phone: user?.phone || '',
            beanType: 'Green Beans',
            grade: '',
            preferredRegion: 'Any Highland Region',
            volume: '',
            destination: '',
            incoterm: 'FOB Mombasa',
            message: ''
          };
        },
        error: (err) => {
          this.submitting.set(false);
          this.errorMessage.set(
            err.error?.message || 'Could not submit your export inquiry. Please try again.'
          );
        }
      });
  }

  onSubmit(): void {
    this.handleSubmit();
  }
}
