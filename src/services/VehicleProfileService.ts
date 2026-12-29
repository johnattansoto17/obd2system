import { DEFAULT_TRIM_ID } from '../data/vehicleCatalog';
import { ResilientAsyncStorageAdapter } from './ScanHistoryService';
import type { KeyValueStorageAdapter } from './ScanHistoryService';

export interface SavedVehicleUserProfile {
  /** Identificador de llave: VIN normalizado o 'default' cuando no hay VIN */
  key: string;
  trimId: string;
  nickname: string;
  /** Kilometraje capturado por el usuario (OBD-II estándar no reporta odómetro) */
  odometerKm: number | null;
  lastOilChangeKm: number | null;
  /** Nivel de tanque opcional si el usuario desea estimar litros sin conexión OBD */
  manualFuelPct: number | null;
  /** Sobrescritura opcional de capacidad de tanque en litros */
  customTankLiters: number | null;
  updatedAt: number;
}

export interface VehicleProfilesStoreMap {
  activeKey: string;
  profiles: Record<string, SavedVehicleUserProfile>;
}

const STORAGE_KEY = '@obdsystem/vehicle_profiles_v1';

export class VehicleProfileService {
  private readonly storage: KeyValueStorageAdapter;

  constructor(storage?: KeyValueStorageAdapter) {
    this.storage = storage ?? new ResilientAsyncStorageAdapter();
  }

  public async loadAll(): Promise<VehicleProfilesStoreMap> {
    const raw = await this.storage.getItem(STORAGE_KEY);
    if (!raw) {
      return { activeKey: 'default', profiles: {} };
    }
    try {
      const parsed = JSON.parse(raw) as Partial<VehicleProfilesStoreMap>;
      return {
        activeKey: typeof parsed.activeKey === 'string' ? parsed.activeKey : 'default',
        profiles:
          parsed.profiles && typeof parsed.profiles === 'object' ? parsed.profiles : {},
      };
    } catch {
      return { activeKey: 'default', profiles: {} };
    }
  }

  public async saveProfile(
    patch: Partial<SavedVehicleUserProfile> & { key: string }
  ): Promise<SavedVehicleUserProfile> {
    const all = await this.loadAll();
    const existing = all.profiles[patch.key];
    const next: SavedVehicleUserProfile = {
      key: patch.key,
      trimId: patch.trimId ?? existing?.trimId ?? DEFAULT_TRIM_ID,
      nickname: patch.nickname ?? existing?.nickname ?? '',
      odometerKm:
        patch.odometerKm !== undefined ? patch.odometerKm : (existing?.odometerKm ?? null),
      lastOilChangeKm:
        patch.lastOilChangeKm !== undefined
          ? patch.lastOilChangeKm
          : (existing?.lastOilChangeKm ?? null),
      manualFuelPct:
        patch.manualFuelPct !== undefined
          ? patch.manualFuelPct
          : (existing?.manualFuelPct ?? null),
      customTankLiters:
        patch.customTankLiters !== undefined
          ? patch.customTankLiters
          : (existing?.customTankLiters ?? null),
      updatedAt: Date.now(),
    };
    all.profiles[patch.key] = next;
    all.activeKey = patch.key;
    await this.storage.setItem(STORAGE_KEY, JSON.stringify(all));
    return next;
  }

  public async clearAll(): Promise<void> {
    await this.storage.removeItem(STORAGE_KEY);
  }
}
