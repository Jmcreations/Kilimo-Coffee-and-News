import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

export interface PublicAppConfig {
  googleClientId: string;
  microsoftClientId: string;
  appleClientId: string;
}

@Injectable({ providedIn: 'root' })
export class ConfigService {
  private http = inject(HttpClient);

  private getApiBase(): string {
    const raw = environment.apiUrl.trim().replace(/\/+$/, '');
    return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  }

  config = signal<PublicAppConfig>({
    googleClientId: '',
    microsoftClientId: '',
    appleClientId: ''
  });

  private loaded = false;

  async ensureLoaded(): Promise<PublicAppConfig> {
    if (this.loaded) return this.config();
    try {
      const data = await firstValueFrom(
        this.http.get<PublicAppConfig>(`${this.getApiBase()}/config/public`)
      );
      this.config.set(data);
      this.loaded = true;
      return data;
    } catch {
      return this.config();
    }
  }
}
