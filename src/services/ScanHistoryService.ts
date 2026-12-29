import type {
  DiagnosticFinding,
  DiagnosticReport,
} from '../diagnostics/DiagnosticRuleEngine';
import type { TransportType } from '../transport/ObdTransport';
import type {
  DtcRecord,
  LiveTelemetrySnapshot,
  SimulatorScenarioId,
  UrgencyLevel,
  VehicleZone,
} from '../types/obd';

export type MaintenanceActionType = 'inspeccionado' | 'limpiado' | 'reemplazado';

export interface MaintenanceActionRecord {
  id: string;
  type: MaintenanceActionType;
  componente: string;
  zona?: VehicleZone;
  findingId?: string;
  nota: string;
  date: number;
}

export interface ScanHistoryEntry {
  id: string;
  timestamp: number;
  vin: string | null;
  vehicleLabel?: string;
  transportType: TransportType;
  scenarioId?: SimulatorScenarioId | null;
  overallUrgency: UrgencyLevel;
  healthScore: number;
  resumenEjecutivo: string;
  activeDtcs: readonly DtcRecord[];
  pendingDtcs: readonly DtcRecord[];
  telemetrySnapshot: LiveTelemetrySnapshot;
  findings: readonly DiagnosticFinding[];
  maintenanceActions: readonly MaintenanceActionRecord[];
}

export interface SaveScanInput {
  report: DiagnosticReport;
  transportType: TransportType;
  scenarioId?: SimulatorScenarioId | null;
  vehicleLabel?: string;
  timestamp?: number;
  maintenanceActions?: readonly MaintenanceActionRecord[];
}

export interface AddMaintenanceActionInput {
  type: MaintenanceActionType;
  componente: string;
  zona?: VehicleZone;
  findingId?: string;
  nota: string;
  date?: number;
}

export interface ScanHistoryFilter {
  vin?: string;
  dtcCode?: string;
  urgency?: UrgencyLevel;
}

export interface TelemetryComparisonDeltas {
  rpmDelta: number | null;
  stftDeltaPct: number | null;
  ltftDeltaPct: number | null;
  totalFuelTrimBeforePct: number | null;
  totalFuelTrimAfterPct: number | null;
  totalFuelTrimDeltaPct: number | null;
  mafDeltaGramsPerSec: number | null;
  coolantDeltaC: number | null;
  voltageDeltaV: number | null;
}

export interface ScanComparisonResult {
  currentEntryId: string;
  previousEntryId: string;
  vin: string | null;
  timeDeltaMs: number;
  resolvedDtcs: readonly string[];
  persistingDtcs: readonly string[];
  newDtcs: readonly string[];
  healthScoreBefore: number;
  healthScoreAfter: number;
  healthScoreDelta: number;
  previousUrgency: UrgencyLevel;
  currentUrgency: UrgencyLevel;
  urgencyChanged: boolean;
  telemetryDeltas: TelemetryComparisonDeltas;
  summaryLines: readonly string[];
}

/**
 * Adaptador genérico clave-valor para desacoplar persistencia local
 * (`@react-native-async-storage/async-storage` en móvil vs memoria en Node/tests).
 */
export interface KeyValueStorageAdapter {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

/**
 * Fallback en memoria 100% determinista para pruebas unitarias o entornos sin AsyncStorage.
 */
export class InMemoryStorageAdapter implements KeyValueStorageAdapter {
  private readonly store = new Map<string, string>();

  public async getItem(key: string): Promise<string | null> {
    return this.store.get(key) ?? null;
  }

  public async setItem(key: string, value: string): Promise<void> {
    this.store.set(key, value);
  }

  public async removeItem(key: string): Promise<void> {
    this.store.delete(key);
  }
}

/**
 * Adaptador resiliente: intenta usar `@react-native-async-storage/async-storage`
 * de forma perezosa y cae de manera transparente a memoria si no está disponible.
 */
export class ResilientAsyncStorageAdapter implements KeyValueStorageAdapter {
  private resolved: KeyValueStorageAdapter | null = null;
  private readonly memoryFallback = new InMemoryStorageAdapter();

  public async getItem(key: string): Promise<string | null> {
    const adapter = await this.getAdapter();
    return adapter.getItem(key);
  }

  public async setItem(key: string, value: string): Promise<void> {
    const adapter = await this.getAdapter();
    await adapter.setItem(key, value);
  }

  public async removeItem(key: string): Promise<void> {
    const adapter = await this.getAdapter();
    await adapter.removeItem(key);
  }

  private async getAdapter(): Promise<KeyValueStorageAdapter> {
    if (this.resolved) {
      return this.resolved;
    }

    // 1. En navegador (Expo Web), usa localStorage persistente directamente
    const hasBrowserWindow =
      typeof (globalThis as { window?: unknown }).window !== 'undefined';
    const webStorage = hasBrowserWindow
      ? (
          globalThis as {
            localStorage?: {
              getItem(k: string): string | null;
              setItem(k: string, v: string): void;
              removeItem(k: string): void;
            };
          }
        ).localStorage
      : undefined;
    if (
      webStorage &&
      typeof webStorage.getItem === 'function' &&
      typeof webStorage.setItem === 'function' &&
      typeof webStorage.removeItem === 'function'
    ) {
      this.resolved = {
        getItem: async (k) => webStorage.getItem(k),
        setItem: async (k, v) => webStorage.setItem(k, v),
        removeItem: async (k) => webStorage.removeItem(k),
      };
      return this.resolved;
    }

    // 2. En móvil (iOS / Android), carga AsyncStorage con import estático válido para Metro
    try {
      const mod = (await import('@react-native-async-storage/async-storage')) as unknown as {
        default?: KeyValueStorageAdapter;
        getItem?: KeyValueStorageAdapter['getItem'];
        setItem?: KeyValueStorageAdapter['setItem'];
        removeItem?: KeyValueStorageAdapter['removeItem'];
      };
      const candidate = mod.default ?? mod;
      if (
        typeof candidate?.getItem === 'function' &&
        typeof candidate?.setItem === 'function' &&
        typeof candidate?.removeItem === 'function'
      ) {
        this.resolved = candidate as KeyValueStorageAdapter;
        return this.resolved;
      }
    } catch {
      // Entorno Node/tests sin runtime React Native: usa fallback en memoria
    }

    this.resolved = this.memoryFallback;
    return this.resolved;
  }
}

export interface ScanHistoryServiceOptions {
  storage?: KeyValueStorageAdapter;
  storageKey?: string;
  maxEntries?: number;
}

const DEFAULT_STORAGE_KEY = '@obdsystem/scan_history_v1';
const DEFAULT_MAX_ENTRIES = 100;

/**
 * Servicio de Historial Persistente de Escaneos y Bitácora de Mantenimiento.
 *
 * Responsabilidades:
 * - Guardar y recuperar escaneos completos (`ScanHistoryEntry`) con orden cronológico inverso.
 * - Filtrar historial por VIN, código DTC o nivel de urgencia.
 * - Registrar acciones de mantenimiento (`inspeccionado`, `limpiado`, `reemplazado`).
 * - Comparar antes vs. después entre escaneos del mismo VIN (DTCs resueltos/activos,
 *   cambio en puntaje de salud, Fuel Trims, MAF y RPM).
 */
export class ScanHistoryService {
  private readonly storage: KeyValueStorageAdapter;
  private readonly storageKey: string;
  private readonly maxEntries: number;
  private idCounter = 0;

  constructor(options: ScanHistoryServiceOptions = {}) {
    this.storage = options.storage ?? new ResilientAsyncStorageAdapter();
    this.storageKey = options.storageKey ?? DEFAULT_STORAGE_KEY;
    this.maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES;
  }

  public async saveScan(input: SaveScanInput): Promise<ScanHistoryEntry> {
    const entries = await this.readAllRaw();
    const timestamp = input.timestamp ?? input.report.generatedAt ?? Date.now();

    const entry: ScanHistoryEntry = {
      id: this.generateId('scan', timestamp),
      timestamp,
      vin: input.report.vin ? input.report.vin.trim().toUpperCase() : null,
      vehicleLabel: input.vehicleLabel?.trim() || undefined,
      transportType: input.transportType,
      scenarioId: input.scenarioId ?? null,
      overallUrgency: input.report.overallUrgency,
      healthScore: input.report.healthScore,
      resumenEjecutivo: input.report.resumenEjecutivo,
      activeDtcs: [...input.report.activeDtcs],
      pendingDtcs: [...input.report.pendingDtcs],
      telemetrySnapshot: { ...input.report.telemetrySnapshot },
      findings: input.report.findings.map((f) => ({ ...f })),
      maintenanceActions: input.maintenanceActions ? [...input.maintenanceActions] : [],
    };

    const next = [entry, ...entries]
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, this.maxEntries);

    await this.writeAllRaw(next);
    return entry;
  }

  public async getEntries(filter?: ScanHistoryFilter): Promise<ScanHistoryEntry[]> {
    const entries = await this.readAllRaw();
    if (!filter) {
      return entries;
    }

    const vinQuery = filter.vin?.trim().toUpperCase();
    const dtcQuery = filter.dtcCode?.trim().toUpperCase();
    const urgencyFilter = filter.urgency;

    return entries.filter((entry) => {
      if (urgencyFilter && entry.overallUrgency !== urgencyFilter) {
        return false;
      }

      if (vinQuery) {
        const entryVin = (entry.vin ?? '').toUpperCase();
        const entryLabel = (entry.vehicleLabel ?? '').toUpperCase();
        if (!entryVin.includes(vinQuery) && !entryLabel.includes(vinQuery)) {
          return false;
        }
      }

      if (dtcQuery) {
        const codes = extractAllEntryDtcCodes(entry);
        const matchesCode = Array.from(codes).some((code) => code.includes(dtcQuery));
        if (!matchesCode) {
          return false;
        }
      }

      return true;
    });
  }

  public async getEntryById(entryId: string): Promise<ScanHistoryEntry | null> {
    const entries = await this.readAllRaw();
    return entries.find((e) => e.id === entryId) ?? null;
  }

  /**
   * Busca el escaneo inmediatamente anterior para el mismo VIN.
   * Si el escaneo no tiene VIN, retorna `null` para evitar comparaciones cruzadas erróneas.
   */
  public async getPreviousEntryForVin(
    currentEntry: ScanHistoryEntry
  ): Promise<ScanHistoryEntry | null> {
    const entries = await this.readAllRaw();
    return ScanHistoryService.findPreviousEntryInList(entries, currentEntry);
  }

  /**
   * Variante síncrona pura para buscar el escaneo anterior dentro de una lista en memoria (útil en Zustand/UI).
   */
  public static findPreviousEntryInList(
    entries: readonly ScanHistoryEntry[],
    currentEntry: ScanHistoryEntry
  ): ScanHistoryEntry | null {
    if (!currentEntry.vin) {
      return null;
    }
    const targetVin = currentEntry.vin.trim().toUpperCase();

    const sameVinOlder = entries
      .filter(
        (candidate) =>
          candidate.id !== currentEntry.id &&
          candidate.vin?.trim().toUpperCase() === targetVin &&
          candidate.timestamp <= currentEntry.timestamp
      )
      .sort((a, b) => b.timestamp - a.timestamp);

    return sameVinOlder[0] ?? null;
  }

  /**
   * Registra una acción de mantenimiento (`inspeccionado` | `limpiado` | `reemplazado`)
   * sobre un escaneo del historial y persiste el cambio.
   */
  public async addMaintenanceAction(
    entryId: string,
    input: AddMaintenanceActionInput
  ): Promise<ScanHistoryEntry> {
    const entries = await this.readAllRaw();
    const index = entries.findIndex((e) => e.id === entryId);
    if (index === -1) {
      throw new Error(`No se encontró el escaneo con id "${entryId}" en el historial.`);
    }

    const target = entries[index]!;
    const actionDate = input.date ?? Date.now();
    const newAction: MaintenanceActionRecord = {
      id: this.generateId('act', actionDate),
      type: input.type,
      componente: input.componente.trim() || 'Componente general',
      zona: input.zona,
      findingId: input.findingId,
      nota: input.nota.trim(),
      date: actionDate,
    };

    const updated: ScanHistoryEntry = {
      ...target,
      maintenanceActions: [...target.maintenanceActions, newAction],
    };

    const nextEntries = [...entries];
    nextEntries[index] = updated;
    await this.writeAllRaw(nextEntries);
    return updated;
  }

  public async updateVehicleLabel(
    entryId: string,
    vehicleLabel: string
  ): Promise<ScanHistoryEntry> {
    const entries = await this.readAllRaw();
    const index = entries.findIndex((e) => e.id === entryId);
    if (index === -1) {
      throw new Error(`No se encontró el escaneo con id "${entryId}".`);
    }

    const updated: ScanHistoryEntry = {
      ...entries[index]!,
      vehicleLabel: vehicleLabel.trim() || undefined,
    };
    const nextEntries = [...entries];
    nextEntries[index] = updated;
    await this.writeAllRaw(nextEntries);
    return updated;
  }

  public async deleteEntry(entryId: string): Promise<boolean> {
    const entries = await this.readAllRaw();
    const filtered = entries.filter((e) => e.id !== entryId);
    if (filtered.length === entries.length) {
      return false;
    }
    await this.writeAllRaw(filtered);
    return true;
  }

  public async clearHistory(): Promise<void> {
    await this.storage.removeItem(this.storageKey);
  }

  /**
   * Compara un escaneo actual contra uno previo del mismo vehículo,
   * detallando DTCs resueltos, persistentes, nuevos y deltas de salud/sensores clave.
   */
  public static compareScans(
    current: ScanHistoryEntry,
    previous: ScanHistoryEntry
  ): ScanComparisonResult {
    const prevCodes = extractAllEntryDtcCodes(previous);
    const currCodes = extractAllEntryDtcCodes(current);

    const resolvedDtcs = Array.from(prevCodes)
      .filter((code) => !currCodes.has(code))
      .sort();
    const persistingDtcs = Array.from(currCodes)
      .filter((code) => prevCodes.has(code))
      .sort();
    const newDtcs = Array.from(currCodes)
      .filter((code) => !prevCodes.has(code))
      .sort();

    const healthScoreDelta = current.healthScore - previous.healthScore;

    const prevTel = previous.telemetrySnapshot;
    const currTel = current.telemetrySnapshot;

    const totalFuelTrimBeforePct = computeTotalFuelTrim(
      prevTel.shortTermFuelTrimPct,
      prevTel.longTermFuelTrimPct
    );
    const totalFuelTrimAfterPct = computeTotalFuelTrim(
      currTel.shortTermFuelTrimPct,
      currTel.longTermFuelTrimPct
    );

    const telemetryDeltas: TelemetryComparisonDeltas = {
      rpmDelta: diffNullable(currTel.rpm, prevTel.rpm, 1),
      stftDeltaPct: diffNullable(currTel.shortTermFuelTrimPct, prevTel.shortTermFuelTrimPct, 1),
      ltftDeltaPct: diffNullable(currTel.longTermFuelTrimPct, prevTel.longTermFuelTrimPct, 1),
      totalFuelTrimBeforePct,
      totalFuelTrimAfterPct,
      totalFuelTrimDeltaPct: diffNullable(totalFuelTrimAfterPct, totalFuelTrimBeforePct, 1),
      mafDeltaGramsPerSec: diffNullable(currTel.mafGramsPerSec, prevTel.mafGramsPerSec, 2),
      coolantDeltaC: diffNullable(currTel.coolantTempC, prevTel.coolantTempC, 1),
      voltageDeltaV: diffNullable(currTel.controlModuleVoltageV, prevTel.controlModuleVoltageV, 2),
    };

    const summaryLines: string[] = [];

    if (healthScoreDelta > 0) {
      summaryLines.push(
        `Salud del vehículo mejoró +${healthScoreDelta} pts (${previous.healthScore} → ${current.healthScore}/100).`
      );
    } else if (healthScoreDelta < 0) {
      summaryLines.push(
        `Salud del vehículo bajó ${healthScoreDelta} pts (${previous.healthScore} → ${current.healthScore}/100).`
      );
    } else {
      summaryLines.push(`Puntaje de salud sin cambio (${current.healthScore}/100).`);
    }

    if (resolvedDtcs.length > 0) {
      summaryLines.push(`Códigos desaparecidos/resueltos: ${resolvedDtcs.join(', ')}.`);
    }
    if (persistingDtcs.length > 0) {
      summaryLines.push(`Códigos que persisten: ${persistingDtcs.join(', ')}.`);
    }
    if (newDtcs.length > 0) {
      summaryLines.push(`Códigos nuevos detectados: ${newDtcs.join(', ')}.`);
    }
    if (resolvedDtcs.length === 0 && persistingDtcs.length === 0 && newDtcs.length === 0) {
      summaryLines.push('Sin códigos DTC registrados en ambos escaneos.');
    }

    if (
      telemetryDeltas.totalFuelTrimBeforePct !== null &&
      telemetryDeltas.totalFuelTrimAfterPct !== null &&
      telemetryDeltas.totalFuelTrimDeltaPct !== null
    ) {
      summaryLines.push(
        `Fuel Trim total: ${formatSigned(telemetryDeltas.totalFuelTrimBeforePct)}% → ${formatSigned(
          telemetryDeltas.totalFuelTrimAfterPct
        )}% (Δ ${formatSigned(telemetryDeltas.totalFuelTrimDeltaPct)}%).`
      );
    }

    if (telemetryDeltas.rpmDelta !== null && prevTel.rpm !== null && currTel.rpm !== null) {
      summaryLines.push(
        `RPM: ${prevTel.rpm} → ${currTel.rpm} rpm (Δ ${formatSigned(telemetryDeltas.rpmDelta)} rpm).`
      );
    }

    if (
      telemetryDeltas.mafDeltaGramsPerSec !== null &&
      prevTel.mafGramsPerSec !== null &&
      currTel.mafGramsPerSec !== null
    ) {
      summaryLines.push(
        `MAF: ${prevTel.mafGramsPerSec.toFixed(2)} → ${currTel.mafGramsPerSec.toFixed(2)} g/s (Δ ${formatSigned(
          telemetryDeltas.mafDeltaGramsPerSec
        )} g/s).`
      );
    }

    return {
      currentEntryId: current.id,
      previousEntryId: previous.id,
      vin: current.vin ?? previous.vin ?? null,
      timeDeltaMs: Math.max(0, current.timestamp - previous.timestamp),
      resolvedDtcs,
      persistingDtcs,
      newDtcs,
      healthScoreBefore: previous.healthScore,
      healthScoreAfter: current.healthScore,
      healthScoreDelta,
      previousUrgency: previous.overallUrgency,
      currentUrgency: current.overallUrgency,
      urgencyChanged: previous.overallUrgency !== current.overallUrgency,
      telemetryDeltas,
      summaryLines,
    };
  }

  public compareScans(
    current: ScanHistoryEntry,
    previous: ScanHistoryEntry
  ): ScanComparisonResult {
    return ScanHistoryService.compareScans(current, previous);
  }

  private async readAllRaw(): Promise<ScanHistoryEntry[]> {
    const raw = await this.storage.getItem(this.storageKey);
    if (!raw) {
      return [];
    }
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) {
        return [];
      }
      return (parsed as ScanHistoryEntry[]).sort((a, b) => b.timestamp - a.timestamp);
    } catch {
      return [];
    }
  }

  private async writeAllRaw(entries: readonly ScanHistoryEntry[]): Promise<void> {
    await this.storage.setItem(this.storageKey, JSON.stringify(entries));
  }

  private generateId(prefix: string, timestamp: number): string {
    this.idCounter += 1;
    const rand = Math.random().toString(36).slice(2, 7);
    return `${prefix}_${timestamp}_${this.idCounter}_${rand}`;
  }
}

export function extractAllEntryDtcCodes(entry: ScanHistoryEntry): Set<string> {
  const set = new Set<string>();
  for (const dtc of entry.activeDtcs) {
    set.add(dtc.code.toUpperCase());
  }
  for (const dtc of entry.pendingDtcs) {
    set.add(dtc.code.toUpperCase());
  }
  // Fallback por si una entrada heredada solo tuviera códigos dentro de findings
  if (set.size === 0) {
    for (const f of entry.findings) {
      for (const code of f.codigosRelacionados) {
        set.add(code.toUpperCase());
      }
    }
  }
  return set;
}

function computeTotalFuelTrim(stft: number | null, ltft: number | null): number | null {
  if (stft !== null && ltft !== null) {
    return roundTo(stft + ltft, 1);
  }
  return ltft ?? stft ?? null;
}

function diffNullable(
  after: number | null | undefined,
  before: number | null | undefined,
  decimals: number
): number | null {
  if (
    after === null ||
    after === undefined ||
    before === null ||
    before === undefined ||
    !Number.isFinite(after) ||
    !Number.isFinite(before)
  ) {
    return null;
  }
  return roundTo(after - before, decimals);
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function formatSigned(value: number): string {
  return `${value >= 0 ? '+' : ''}${value}`;
}
