import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export interface VehicleProfile {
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
}

export interface VehicleRecall {
  campaignNumber: string;
  component: string;
  summary: string;
  consequence: string;
  remedy: string;
  reportReceivedDate: string | null;
}

export interface VehicleLookupResult {
  profile: VehicleProfile;
  recalls: VehicleRecall[];
  cached: boolean;
  fetchedAt: number;
}

export interface VehicleInfoServiceOptions {
  dbFilePath: string;
  cacheTtlMs?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

const DEFAULT_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 días
const DEFAULT_TIMEOUT_MS = 8000;
const VIN_REGEX = /^[A-HJ-NPR-Z0-9]{17}$/;

/**
 * Decodifica VINs y consulta campañas/recalls usando las APIs gratuitas oficiales
 * de la NHTSA (vPIC + Recalls), cacheando resultados en SQLite (`vin_cache`).
 */
export class VehicleInfoService {
  private readonly db: DatabaseSync;
  private readonly cacheTtlMs: number;
  private readonly timeoutMs: number;
  private readonly fetchImpl?: typeof fetch;

  constructor(options: VehicleInfoServiceOptions) {
    this.cacheTtlMs = options.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.fetchImpl = options.fetchImpl;

    mkdirSync(dirname(options.dbFilePath), { recursive: true });
    this.db = new DatabaseSync(options.dbFilePath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
    this.initSchema();
  }

  public close(): void {
    this.db.close();
  }

  public static normalizeVin(raw: string): string {
    return raw.trim().toUpperCase().replace(/\s+/g, '');
  }

  public static isValidVin(vin: string): boolean {
    return VIN_REGEX.test(VehicleInfoService.normalizeVin(vin));
  }

  public async lookupVin(rawVin: string): Promise<VehicleLookupResult> {
    const vin = VehicleInfoService.normalizeVin(rawVin);
    if (!VehicleInfoService.isValidVin(vin)) {
      throw new Error('El VIN debe tener exactamente 17 caracteres alfanuméricos válidos (sin I, O ni Q).');
    }

    const cached = this.readCache(vin);
    if (cached) {
      return cached;
    }

    const fetchFn = this.fetchImpl ?? globalThis.fetch;
    if (typeof fetchFn !== 'function') {
      throw new Error('fetch no disponible en este entorno Node.');
    }

    // 1. Decodificar VIN vía NHTSA vPIC
    const vpicUrl = `https://vpic.nhtsa.dot.gov/api/vehicles/decodevinvalues/${encodeURIComponent(vin)}?format=json`;
    const vpicData = await fetchJsonWithTimeout<{
      Results?: Array<Record<string, string | null | undefined>>;
    }>(fetchFn, vpicUrl, this.timeoutMs);

    const row = vpicData.Results?.[0] ?? {};
    const make = cleanStr(row.Make);
    const model = cleanStr(row.Model);
    const yearNum = cleanInt(row.ModelYear);
    const trim = cleanStr(row.Trim);
    const engineCylinders = cleanInt(row.EngineCylinders);
    const displacementRaw = cleanStr(row.DisplacementL);
    const displacementL = displacementRaw
      ? Number.isFinite(Number(displacementRaw))
        ? Math.round(Number(displacementRaw) * 10) / 10
        : null
      : null;
    const fuelType = cleanStr(row.FuelTypePrimary);
    const transmission = cleanStr(row.TransmissionStyle);
    const driveType = cleanStr(row.DriveType);
    const bodyClass = cleanStr(row.BodyClass);
    const plantCountry = cleanStr(row.PlantCountry);

    const titleParts = [
      yearNum ? String(yearNum) : null,
      make,
      model,
      displacementL ? `${displacementL}L` : null,
      engineCylinders ? `${engineCylinders} cil.` : null,
    ].filter(Boolean);

    const profile: VehicleProfile = {
      vin,
      make,
      model,
      year: yearNum,
      trim,
      engineCylinders,
      displacementL,
      fuelType,
      transmission,
      driveType,
      bodyClass,
      plantCountry,
      displayLabel: titleParts.length > 0 ? titleParts.join(' ') : vin,
    };

    // 2. Consultar campañas/recalls NHTSA si tenemos marca, modelo y año
    let recalls: VehicleRecall[] = [];
    if (make && model && yearNum) {
      try {
        const recallUrl =
          `https://api.nhtsa.dot.gov/recalls/recallsByVehicle?make=${encodeURIComponent(make)}` +
          `&model=${encodeURIComponent(model)}&modelYear=${encodeURIComponent(String(yearNum))}`;
        const recallData = await fetchJsonWithTimeout<{
          results?: Array<Record<string, string | null | undefined>>;
        }>(fetchFn, recallUrl, this.timeoutMs);

        recalls = (recallData.results ?? []).slice(0, 12).map((r) => ({
          campaignNumber: cleanStr(r.NHTSACampaignNumber) ?? 'N/A',
          component: cleanStr(r.Component) ?? 'Componente no especificado',
          summary: cleanStr(r.Summary) ?? '',
          consequence: cleanStr(r.Consequence) ?? '',
          remedy: cleanStr(r.Remedy) ?? '',
          reportReceivedDate: cleanStr(r.ReportReceivedDate),
        }));
      } catch {
        // Si el endpoint de recalls falla temporalmente, devolvemos igual el perfil VIN
        recalls = [];
      }
    }

    const fetchedAt = Date.now();
    this.writeCache(vin, { profile, recalls, fetchedAt });

    return { profile, recalls, cached: false, fetchedAt };
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS vin_cache (
        vin TEXT PRIMARY KEY,
        payload_json TEXT NOT NULL,
        fetched_at INTEGER NOT NULL
      );
    `);
  }

  private readCache(vin: string): VehicleLookupResult | null {
    const row = this.db
      .prepare('SELECT payload_json, fetched_at FROM vin_cache WHERE vin = ? LIMIT 1')
      .get(vin) as { payload_json: string; fetched_at: number } | undefined;
    if (!row) return null;
    if (Date.now() - row.fetched_at > this.cacheTtlMs) {
      return null;
    }
    const parsed = JSON.parse(row.payload_json) as {
      profile: VehicleProfile;
      recalls: VehicleRecall[];
      fetchedAt: number;
    };
    return {
      profile: parsed.profile,
      recalls: parsed.recalls,
      cached: true,
      fetchedAt: row.fetched_at,
    };
  }

  private writeCache(
    vin: string,
    payload: { profile: VehicleProfile; recalls: VehicleRecall[]; fetchedAt: number }
  ): void {
    this.db
      .prepare(
        `INSERT INTO vin_cache (vin, payload_json, fetched_at)
         VALUES (?, ?, ?)
         ON CONFLICT(vin) DO UPDATE SET
           payload_json = excluded.payload_json,
           fetched_at = excluded.fetched_at`
      )
      .run(vin, JSON.stringify(payload), payload.fetchedAt);
  }
}

async function fetchJsonWithTimeout<T>(
  fetchFn: typeof fetch,
  url: string,
  timeoutMs: number
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchFn(url, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} al consultar NHTSA.`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

function cleanStr(val: string | null | undefined): string | null {
  if (!val) return null;
  const trimmed = val.trim();
  if (!trimmed || trimmed === 'Not Applicable') return null;
  return trimmed;
}

function cleanInt(val: string | null | undefined): number | null {
  const s = cleanStr(val);
  if (!s) return null;
  const n = parseInt(s, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}
