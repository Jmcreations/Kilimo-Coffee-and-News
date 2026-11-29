import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { AuthService } from '../../services/auth.service';
import { PreventDoubleClickDirective } from '../../directives/prevent-double-click';

@Component({
  selector: 'app-inquiry-page',
  standalone: true,
  imports: [CommonModule, FormsModule, PreventDoubleClickDirective],
  templateUrl: './inquiry-page.html',
  styleUrl: './inquiry-page.scss'
})
export class InquiryPage implements OnInit {
  private http = inject(HttpClient);
  private auth = inject(AuthService);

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

  handleSubmit(): void {
    if (this.submitting()) return;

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
