import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type {
  AddMaintenanceActionInput,
  MaintenanceActionRecord,
  ScanComparisonResult,
  ScanHistoryEntry,
  ScanHistoryFilter,
} from '../../src/services/ScanHistoryService';
import {
  ScanHistoryService,
  extractAllEntryDtcCodes,
} from '../../src/services/ScanHistoryService';

export interface PersistentScanRepositoryOptions {
  dataFilePath: string;
  maxEntries?: number;
}

export interface ScanLookupResult {
  entry: ScanHistoryEntry;
  previousEntry: ScanHistoryEntry | null;
  comparison: ScanComparisonResult | null;
}

export interface ScanRepository {
  list(filter?: ScanHistoryFilter): Promise<ScanHistoryEntry[]>;
  getById(id: string): Promise<ScanLookupResult | null>;
  upsert(entry: ScanHistoryEntry): Promise<ScanHistoryEntry>;
  addMaintenanceAction(
    entryId: string,
    input: AddMaintenanceActionInput
  ): Promise<ScanHistoryEntry | null>;
  remove(entryId: string): Promise<boolean>;
}

const DEFAULT_MAX_ENTRIES = 1000;

/**
 * Repositorio persistente en disco con escritura atómica (tmp + rename)
 * para almacenar escaneos y bitácoras en un volumen Docker (`/data/scans.json`).
 * Sin dependencias nativas C++, 100% portable en Node Alpine.
 */
export class FileScanRepository implements ScanRepository {
  private readonly dataFilePath: string;
  private readonly maxEntries: number;
  private writeQueue: Promise<void> = Promise.resolve();
  private actionCounter = 0;

  constructor(options: PersistentScanRepositoryOptions) {
    this.dataFilePath = options.dataFilePath;
    this.maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES;
  }

  public async list(filter?: ScanHistoryFilter): Promise<ScanHistoryEntry[]> {
    const entries = await this.readEntries();
    if (!filter) return entries;

    const vinQuery = filter.vin?.trim().toUpperCase();
    const dtcQuery = filter.dtcCode?.trim().toUpperCase();
    const urgencyFilter = filter.urgency;

    return entries.filter((entry) => {
      if (urgencyFilter && entry.overallUrgency !== urgencyFilter) {
        return false;
      }
      if (vinQuery) {
        const v = (entry.vin ?? '').toUpperCase();
        const label = (entry.vehicleLabel ?? '').toUpperCase();
        if (!v.includes(vinQuery) && !label.includes(vinQuery)) {
          return false;
        }
      }
      if (dtcQuery) {
        const codes = extractAllEntryDtcCodes(entry);
        if (!Array.from(codes).some((c) => c.includes(dtcQuery))) {
          return false;
        }
      }
      return true;
    });
  }

  public async getById(id: string): Promise<{
    entry: ScanHistoryEntry;
    previousEntry: ScanHistoryEntry | null;
    comparison: ScanComparisonResult | null;
  } | null> {
    const entries = await this.readEntries();
    const entry = entries.find((e) => e.id === id);
    if (!entry) return null;

    const previousEntry = ScanHistoryService.findPreviousEntryInList(entries, entry);
    const comparison = previousEntry
      ? ScanHistoryService.compareScans(entry, previousEntry)
      : null;

    return { entry, previousEntry, comparison };
  }

  public async upsert(entry: ScanHistoryEntry): Promise<ScanHistoryEntry> {
    return this.enqueueWrite(async () => {
      const entries = await this.readEntries();
      const normalized: ScanHistoryEntry = {
        ...entry,
        id: entry.id || `scan_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        timestamp: entry.timestamp || Date.now(),
        vin: entry.vin ? entry.vin.trim().toUpperCase() : null,
        activeDtcs: Array.isArray(entry.activeDtcs) ? entry.activeDtcs : [],
        pendingDtcs: Array.isArray(entry.pendingDtcs) ? entry.pendingDtcs : [],
        findings: Array.isArray(entry.findings) ? entry.findings : [],
        maintenanceActions: Array.isArray(entry.maintenanceActions)
          ? entry.maintenanceActions
          : [],
      };

      const withoutDup = entries.filter((e) => e.id !== normalized.id);
      const next = [normalized, ...withoutDup]
        .sort((a, b) => b.timestamp - a.timestamp)
        .slice(0, this.maxEntries);

      await this.writeEntriesAtomic(next);
      return normalized;
    });
  }

  public async addMaintenanceAction(
    entryId: string,
    input: AddMaintenanceActionInput
  ): Promise<ScanHistoryEntry | null> {
    return this.enqueueWrite(async () => {
      const entries = await this.readEntries();
      const idx = entries.findIndex((e) => e.id === entryId);
      if (idx === -1) return null;

      const target = entries[idx]!;
      this.actionCounter += 1;
      const date = input.date ?? Date.now();
      const record: MaintenanceActionRecord = {
        id: `act_${date}_${this.actionCounter}_${Math.random().toString(36).slice(2, 6)}`,
        type: input.type,
        componente: input.componente.trim() || 'Componente general',
        zona: input.zona,
        findingId: input.findingId,
        nota: (input.nota ?? '').trim(),
        date,
      };

      const updated: ScanHistoryEntry = {
        ...target,
        maintenanceActions: [...target.maintenanceActions, record],
      };

      const next = [...entries];
      next[idx] = updated;
      await this.writeEntriesAtomic(next);
      return updated;
    });
  }

  public async remove(entryId: string): Promise<boolean> {
    return this.enqueueWrite(async () => {
      const entries = await this.readEntries();
      const filtered = entries.filter((e) => e.id !== entryId);
      if (filtered.length === entries.length) {
        return false;
      }
      await this.writeEntriesAtomic(filtered);
      return true;
    });
  }

  private enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
    const run = this.writeQueue.then(task, task);
    this.writeQueue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  private async readEntries(): Promise<ScanHistoryEntry[]> {
    try {
      const raw = await readFile(this.dataFilePath, 'utf8');
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return [];
      return (parsed as ScanHistoryEntry[]).sort((a, b) => b.timestamp - a.timestamp);
    } catch {
      return [];
    }
  }

  private async writeEntriesAtomic(entries: readonly ScanHistoryEntry[]): Promise<void> {
    await mkdir(dirname(this.dataFilePath), { recursive: true });
    const tmpPath = `${this.dataFilePath}.${Date.now()}.tmp`;
    await writeFile(tmpPath, JSON.stringify(entries, null, 2), 'utf8');
    await rename(tmpPath, this.dataFilePath);
  }
}
