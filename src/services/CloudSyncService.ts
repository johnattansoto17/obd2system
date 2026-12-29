import type {
  AddMaintenanceActionInput,
  ScanHistoryEntry,
  ScanHistoryFilter,
} from './ScanHistoryService';

export interface CloudSyncOptions {
  /** URL base de la VPS (ej. https://obd.tudominio.com). Por defecto usa EXPO_PUBLIC_API_URL */
  baseUrl?: string | null;
  /** Clave opcional que coincide con API_KEY en la VPS */
  apiKey?: string | null;
  /** Timeout por petición HTTP en ms */
  timeoutMs?: number;
  /** Implementación fetch opcional para pruebas */
  fetchImpl?: typeof fetch;
}

export interface PushScanResponse {
  entry: ScanHistoryEntry;
  sharePath: string;
  shareUrl: string;
}

export interface CloudUser {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'taller';
  createdAt: number;
}

export interface AuthStatusResponse {
  hasUsers: boolean;
  authenticated: boolean;
  user: CloudUser | null;
}

export interface AuthSessionResponse {
  token: string;
  user: CloudUser;
}

export interface VehicleLookupResult {
  profile: {
    vin: string;
    make: string | null;
    model: string | null;
    year: number | null;
    trim: string | null;
    engineCylinders: number | null;
    displacementL: number | null;
    fuelType: string | null;
    transmission: string | null;
    driveType: string | null;
    bodyClass: string | null;
    plantCountry: string | null;
    displayLabel: string;
  };
  recalls: Array<{
    campaignNumber: string;
    component: string;
    summary: string;
    consequence: string;
    remedy: string;
    reportReceivedDate: string | null;
  }>;
  cached: boolean;
  fetchedAt: number;
}

const DEFAULT_TIMEOUT_MS = 8000;
const AUTH_TOKEN_STORAGE_KEY = 'obdsystem_auth_token';
let inMemoryAuthToken: string | null = null;

/**
 * Cliente HTTP offline-first para sincronizar escaneos, bitácoras y reportes
 * entre la app móvil/web y el backend de OBDSYSTEM desplegado en tu VPS.
 */
export class CloudSyncService {
  private readonly explicitBaseUrl?: string | null;
  private readonly explicitApiKey?: string | null;
  private readonly timeoutMs: number;
  private readonly fetchImpl?: typeof fetch;

  constructor(options: CloudSyncOptions = {}) {
    this.explicitBaseUrl = options.baseUrl;
    this.explicitApiKey = options.apiKey;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.fetchImpl = options.fetchImpl;
  }

  public getBaseUrl(): string | null {
    if (this.explicitBaseUrl !== undefined) {
      return normalizeBaseUrl(this.explicitBaseUrl);
    }

    const envUrl =
      typeof process !== 'undefined' ? process.env?.EXPO_PUBLIC_API_URL : undefined;
    const normalizedEnv = normalizeBaseUrl(envUrl);
    if (normalizedEnv) {
      return normalizedEnv;
    }

    // En Expo Web servido desde la propia VPS (no Metro :8081), usa mismo origen automáticamente
    const win = (
      globalThis as { window?: { location?: { origin?: string; port?: string } } }
    ).window;
    if (win?.location?.origin && win.location.port !== '8081') {
      return normalizeBaseUrl(win.location.origin);
    }

    return null;
  }

  public isConfigured(): boolean {
    return this.getBaseUrl() !== null;
  }

  public getPublicReportUrl(entryId: string): string | null {
    const base = this.getBaseUrl();
    if (!base) return null;
    return `${base}/r/${encodeURIComponent(entryId)}`;
  }

  public async checkHealth(): Promise<boolean> {
    const base = this.getBaseUrl();
    if (!base) return false;
    try {
      const data = await this.requestJson<{ status?: string }>(`${base}/api/health`, {
        method: 'GET',
      });
      return data.status === 'ok';
    } catch {
      return false;
    }
  }

  public async pushScan(entry: ScanHistoryEntry): Promise<PushScanResponse> {
    const base = this.requireBaseUrl();
    const res = await this.requestJson<{ entry: ScanHistoryEntry; sharePath: string }>(
      `${base}/api/scans`,
      {
        method: 'POST',
        body: JSON.stringify(entry),
      }
    );

    const sharePath = res.sharePath || `/r/${encodeURIComponent(res.entry.id)}`;
    return {
      entry: res.entry,
      sharePath,
      shareUrl: `${base}${sharePath}`,
    };
  }

  public async pushMaintenanceAction(
    entryId: string,
    action: AddMaintenanceActionInput
  ): Promise<ScanHistoryEntry> {
    const base = this.requireBaseUrl();
    const res = await this.requestJson<{ entry: ScanHistoryEntry }>(
      `${base}/api/scans/${encodeURIComponent(entryId)}/actions`,
      {
        method: 'POST',
        body: JSON.stringify(action),
      }
    );
    return res.entry;
  }

  public async fetchScans(filter?: ScanHistoryFilter): Promise<ScanHistoryEntry[]> {
    const base = this.requireBaseUrl();
    const params = new URLSearchParams();
    if (filter?.vin) params.set('vin', filter.vin);
    if (filter?.dtcCode) params.set('dtcCode', filter.dtcCode);
    if (filter?.urgency) params.set('urgency', filter.urgency);

    const qs = params.toString();
    const url = `${base}/api/scans${qs ? `?${qs}` : ''}`;
    const res = await this.requestJson<{ entries: ScanHistoryEntry[] }>(url, {
      method: 'GET',
    });
    return Array.isArray(res.entries) ? res.entries : [];
  }

  public async deleteScan(entryId: string): Promise<boolean> {
    const base = this.requireBaseUrl();
    const res = await this.requestJson<{ deleted?: boolean }>(
      `${base}/api/scans/${encodeURIComponent(entryId)}`,
      {
        method: 'DELETE',
      }
    );
    return Boolean(res.deleted);
  }

  public getStoredToken(): string | null {
    if (inMemoryAuthToken) return inMemoryAuthToken;
    try {
      const ls = (globalThis as { localStorage?: Storage }).localStorage;
      const saved = ls?.getItem(AUTH_TOKEN_STORAGE_KEY);
      if (saved) {
        inMemoryAuthToken = saved;
        return saved;
      }
    } catch {
      // Ignorar si localStorage no está disponible
    }
    return null;
  }

  public setStoredToken(token: string | null): void {
    inMemoryAuthToken = token;
    try {
      const ls = (globalThis as { localStorage?: Storage }).localStorage;
      if (token) ls?.setItem(AUTH_TOKEN_STORAGE_KEY, token);
      else ls?.removeItem(AUTH_TOKEN_STORAGE_KEY);
    } catch {
      // Ignorar si localStorage no está disponible
    }
  }

  public async getAuthStatus(): Promise<AuthStatusResponse> {
    const base = this.requireBaseUrl();
    return this.requestJson<AuthStatusResponse>(`${base}/api/auth/status`, {
      method: 'GET',
    });
  }

  public async login(email: string, password: string): Promise<AuthSessionResponse> {
    const base = this.requireBaseUrl();
    const res = await this.requestJson<AuthSessionResponse>(`${base}/api/auth/login`, {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    if (res.token) this.setStoredToken(res.token);
    return res;
  }

  public async register(
    name: string,
    email: string,
    password: string
  ): Promise<AuthSessionResponse> {
    const base = this.requireBaseUrl();
    const res = await this.requestJson<AuthSessionResponse>(`${base}/api/auth/register`, {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    });
    if (res.token) this.setStoredToken(res.token);
    return res;
  }

  public async logout(): Promise<void> {
    const base = this.getBaseUrl();
    if (base) {
      await this.requestJson<{ ok?: boolean }>(`${base}/api/auth/logout`, {
        method: 'POST',
      }).catch(() => undefined);
    }
    this.setStoredToken(null);
  }

  public async lookupVin(vin: string): Promise<VehicleLookupResult> {
    const base = this.requireBaseUrl();
    return this.requestJson<VehicleLookupResult>(
      `${base}/api/vehicle/vin/${encodeURIComponent(vin.trim().toUpperCase())}`,
      { method: 'GET' }
    );
  }

  private getApiKey(): string | null {
    if (this.explicitApiKey !== undefined) {
      return this.explicitApiKey?.trim() || null;
    }
    const envKey =
      typeof process !== 'undefined' ? process.env?.EXPO_PUBLIC_API_KEY : undefined;
    return envKey?.trim() || null;
  }

  private requireBaseUrl(): string {
    const base = this.getBaseUrl();
    if (!base) {
      throw new Error(
        'URL de la VPS no configurada. Define EXPO_PUBLIC_API_URL en tu .env o eas.json.'
      );
    }
    return base;
  }

  private async requestJson<T>(url: string, init: RequestInit): Promise<T> {
    const fetchFn = this.fetchImpl ?? globalThis.fetch;
    if (typeof fetchFn !== 'function') {
      throw new Error('API fetch no disponible en este entorno.');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    const apiKey = this.getApiKey();
    if (apiKey) {
      headers['x-api-key'] = apiKey;
    }
    const token = this.getStoredToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    try {
      const response = await fetchFn(url, {
        ...init,
        credentials: 'same-origin',
        headers: {
          ...headers,
          ...(init.headers as Record<string, string> | undefined),
        },
        signal: controller.signal,
      });

      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? `Error HTTP ${response.status} al contactar la VPS.`);
      }
      return payload as T;
    } finally {
      clearTimeout(timer);
    }
  }
}

function normalizeBaseUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(trimmed)) {
    return null;
  }
  return trimmed;
}
