import { mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  AddMaintenanceActionInput,
  MaintenanceActionRecord,
  ScanHistoryEntry,
  ScanHistoryFilter,
} from '../../src/services/ScanHistoryService';
import {
  ScanHistoryService,
  extractAllEntryDtcCodes,
} from '../../src/services/ScanHistoryService';
import type { ScanLookupResult, ScanRepository } from './repository';

export interface SqliteScanRepositoryOptions {
  dbFilePath: string;
  maxEntries?: number;
  legacyJsonPath?: string | null;
}

const DEFAULT_MAX_ENTRIES = 5000;

/**
 * Repositorio persistente SQLite nativo (`node:sqlite`, sin dependencias externas).
 * Usa WAL mode para soportar lecturas/escrituras concurrentes de forma segura,
 * índices por VIN / fecha / urgencia y tabla hija `maintenance_actions`.
 */
export class SqliteScanRepository implements ScanRepository {
  private readonly db: DatabaseSync;
  private readonly dbFilePath: string;
  private readonly maxEntries: number;
  private actionCounter = 0;

  constructor(options: SqliteScanRepositoryOptions) {
    this.dbFilePath = options.dbFilePath;
    this.maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES;

    mkdirSync(dirname(this.dbFilePath), { recursive: true });
    this.db = new DatabaseSync(this.dbFilePath);

    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
    this.db.exec('PRAGMA foreign_keys = ON;');

    this.initSchema();
  }

  public getDatabasePath(): string {
    return this.dbFilePath;
  }

  public close(): void {
    this.db.close();
  }

  /**
   * Importa automáticamente registros previos de `scans.json` únicamente si
   * la tabla `scans` está vacía.
   */
  public async migrateFromJsonIfNeeded(legacyJsonPath?: string | null): Promise<number> {
    if (!legacyJsonPath) return 0;

    const countRow = this.db.prepare('SELECT COUNT(*) AS total FROM scans').get() as
      | { total: number }
      | undefined;
    if ((countRow?.total ?? 0) > 0) {
      return 0;
    }

    let entries: ScanHistoryEntry[] = [];
    try {
      const raw = await readFile(legacyJsonPath, 'utf8');
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed) || parsed.length === 0) return 0;
      entries = parsed as ScanHistoryEntry[];
    } catch {
      return 0;
    }

    let migrated = 0;
    this.db.exec('BEGIN;');
    try {
      for (const entry of entries) {
        this.upsertSync(entry);
        migrated += 1;
      }
      this.db.exec('COMMIT;');
    } catch (error) {
      this.db.exec('ROLLBACK;');
      throw error;
    }

    return migrated;
  }

  public async list(filter?: ScanHistoryFilter): Promise<ScanHistoryEntry[]> {
    const clauses: string[] = [];
    const params: Array<string | number> = [];

    if (filter?.urgency) {
      clauses.push('overall_urgency = ?');
      params.push(filter.urgency);
    }

    const vinQuery = filter?.vin?.trim().toUpperCase();
    if (vinQuery) {
      clauses.push('(UPPER(COALESCE(vin, \'\')) LIKE ? OR UPPER(COALESCE(vehicle_label, \'\')) LIKE ?)');
      params.push(`%${vinQuery}%`, `%${vinQuery}%`);
    }

    const dtcQuery = filter?.dtcCode?.trim().toUpperCase();
    if (dtcQuery) {
      clauses.push('UPPER(dtc_codes_json) LIKE ?');
      params.push(`%${dtcQuery}%`);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = this.db
      .prepare(`SELECT id, payload_json FROM scans ${whereSql} ORDER BY timestamp DESC`)
      .all(...params) as Array<{ id: string; payload_json: string }>;

    if (rows.length === 0) return [];

    const actionsByScan = this.loadActionsMap(rows.map((r) => r.id));
    return rows.map((row) => this.hydrateEntry(row.id, row.payload_json, actionsByScan.get(row.id) ?? []));
  }

  public async getById(id: string): Promise<ScanLookupResult | null> {
    const row = this.db
      .prepare('SELECT id, payload_json, vin, timestamp FROM scans WHERE id = ? LIMIT 1')
      .get(id) as
      | { id: string; payload_json: string; vin: string | null; timestamp: number }
      | undefined;

    if (!row) return null;

    const actions = this.loadActionsMap([row.id]).get(row.id) ?? [];
    const entry = this.hydrateEntry(row.id, row.payload_json, actions);

    // Buscar escaneos del mismo VIN (o recientes si no hay VIN) para comparativa Antes vs. Después
    const candidateRows = row.vin
      ? (this.db
          .prepare('SELECT id, payload_json FROM scans WHERE UPPER(vin) = UPPER(?) ORDER BY timestamp DESC')
          .all(row.vin) as Array<{ id: string; payload_json: string }>)
      : (this.db
          .prepare('SELECT id, payload_json FROM scans ORDER BY timestamp DESC LIMIT 50')
          .all() as Array<{ id: string; payload_json: string }>);

    const candActions = this.loadActionsMap(candidateRows.map((r) => r.id));
    const candidates = candidateRows.map((r) =>
      this.hydrateEntry(r.id, r.payload_json, candActions.get(r.id) ?? [])
    );

    const previousEntry = ScanHistoryService.findPreviousEntryInList(candidates, entry);
    const comparison = previousEntry
      ? ScanHistoryService.compareScans(entry, previousEntry)
      : null;

    return { entry, previousEntry, comparison };
  }

  public async upsert(entry: ScanHistoryEntry): Promise<ScanHistoryEntry> {
    this.db.exec('BEGIN;');
    try {
      const saved = this.upsertSync(entry);
      this.enforceMaxEntries();
      this.db.exec('COMMIT;');
      return saved;
    } catch (error) {
      this.db.exec('ROLLBACK;');
      throw error;
    }
  }

  public async addMaintenanceAction(
    entryId: string,
    input: AddMaintenanceActionInput
  ): Promise<ScanHistoryEntry | null> {
    const existing = this.db
      .prepare('SELECT id, payload_json FROM scans WHERE id = ? LIMIT 1')
      .get(entryId) as { id: string; payload_json: string } | undefined;

    if (!existing) return null;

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

    this.db
      .prepare(
        `INSERT INTO maintenance_actions (id, scan_id, type, componente, zona, finding_id, nota, date)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        record.id,
        entryId,
        record.type,
        record.componente,
        record.zona ?? null,
        record.findingId ?? null,
        record.nota,
        record.date
      );

    this.db
      .prepare('UPDATE scans SET updated_at = ? WHERE id = ?')
      .run(Date.now(), entryId);

    const actions = this.loadActionsMap([entryId]).get(entryId) ?? [];
    return this.hydrateEntry(existing.id, existing.payload_json, actions);
  }

  public async remove(entryId: string): Promise<boolean> {
    const result = this.db.prepare('DELETE FROM scans WHERE id = ?').run(entryId);
    return Number(result.changes ?? 0) > 0;
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS scans (
        id TEXT PRIMARY KEY,
        timestamp INTEGER NOT NULL,
        vin TEXT,
        vehicle_label TEXT,
        overall_urgency TEXT NOT NULL,
        health_score INTEGER,
        dtc_codes_json TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_scans_timestamp ON scans (timestamp DESC);
      CREATE INDEX IF NOT EXISTS idx_scans_vin ON scans (vin);
      CREATE INDEX IF NOT EXISTS idx_scans_urgency ON scans (overall_urgency);

      CREATE TABLE IF NOT EXISTS maintenance_actions (
        id TEXT PRIMARY KEY,
        scan_id TEXT NOT NULL,
        type TEXT NOT NULL,
        componente TEXT NOT NULL,
        zona TEXT,
        finding_id TEXT,
        nota TEXT NOT NULL,
        date INTEGER NOT NULL,
        FOREIGN KEY (scan_id) REFERENCES scans(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_maint_scan_id ON maintenance_actions (scan_id, date ASC);
    `);
  }

  private upsertSync(entry: ScanHistoryEntry): ScanHistoryEntry {
    const now = Date.now();
    const normalized: ScanHistoryEntry = {
      ...entry,
      id: entry.id || `scan_${now}_${Math.random().toString(36).slice(2, 8)}`,
      timestamp: entry.timestamp || now,
      vin: entry.vin ? entry.vin.trim().toUpperCase() : null,
      activeDtcs: Array.isArray(entry.activeDtcs) ? entry.activeDtcs : [],
      pendingDtcs: Array.isArray(entry.pendingDtcs) ? entry.pendingDtcs : [],
      findings: Array.isArray(entry.findings) ? entry.findings : [],
      maintenanceActions: Array.isArray(entry.maintenanceActions)
        ? entry.maintenanceActions
        : [],
    };

    const dtcCodes = Array.from(extractAllEntryDtcCodes(normalized));
    const { maintenanceActions: actions, ...payloadSinAcciones } = normalized;

    this.db
      .prepare(
        `INSERT INTO scans (
           id, timestamp, vin, vehicle_label, overall_urgency, health_score,
           dtc_codes_json, payload_json, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           timestamp = excluded.timestamp,
           vin = excluded.vin,
           vehicle_label = excluded.vehicle_label,
           overall_urgency = excluded.overall_urgency,
           health_score = excluded.health_score,
           dtc_codes_json = excluded.dtc_codes_json,
           payload_json = excluded.payload_json,
           updated_at = excluded.updated_at`
      )
      .run(
        normalized.id,
        normalized.timestamp,
        normalized.vin,
        normalized.vehicleLabel ?? null,
        normalized.overallUrgency,
        typeof normalized.healthScore === 'number' ? normalized.healthScore : null,
        JSON.stringify(dtcCodes),
        JSON.stringify(payloadSinAcciones),
        now,
        now
      );

    // Sincronizar acciones enviadas sin perder las ya guardadas
    const insertAction = this.db.prepare(
      `INSERT OR IGNORE INTO maintenance_actions (id, scan_id, type, componente, zona, finding_id, nota, date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const act of actions) {
      if (!act.id) continue;
      insertAction.run(
        act.id,
        normalized.id,
        act.type,
        act.componente || 'Componente general',
        act.zona ?? null,
        act.findingId ?? null,
        act.nota ?? '',
        act.date || now
      );
    }

    const hydratedActions = this.loadActionsMap([normalized.id]).get(normalized.id) ?? [];
    return {
      ...normalized,
      maintenanceActions: hydratedActions,
    };
  }

  private enforceMaxEntries(): void {
    const row = this.db.prepare('SELECT COUNT(*) AS total FROM scans').get() as
      | { total: number }
      | undefined;
    const excess = (row?.total ?? 0) - this.maxEntries;
    if (excess <= 0) return;

    this.db
      .prepare(
        `DELETE FROM scans WHERE id IN (
           SELECT id FROM scans ORDER BY timestamp ASC LIMIT ?
         )`
      )
      .run(excess);
  }

  private loadActionsMap(scanIds: readonly string[]): Map<string, MaintenanceActionRecord[]> {
    const map = new Map<string, MaintenanceActionRecord[]>();
    if (scanIds.length === 0) return map;

    const placeholders = scanIds.map(() => '?').join(',');
    const rows = this.db
      .prepare(
        `SELECT id, scan_id, type, componente, zona, finding_id, nota, date
         FROM maintenance_actions
         WHERE scan_id IN (${placeholders})
         ORDER BY date ASC`
      )
      .all(...scanIds) as Array<{
      id: string;
      scan_id: string;
      type: MaintenanceActionRecord['type'];
      componente: string;
      zona: MaintenanceActionRecord['zona'];
      finding_id: string | null;
      nota: string;
      date: number;
    }>;

    for (const r of rows) {
      const list = map.get(r.scan_id) ?? [];
      list.push({
        id: r.id,
        type: r.type,
        componente: r.componente,
        zona: r.zona ?? undefined,
        findingId: r.finding_id ?? undefined,
        nota: r.nota,
        date: r.date,
      });
      map.set(r.scan_id, list);
    }

    return map;
  }

  private hydrateEntry(
    _id: string,
    payloadJson: string,
    actions: MaintenanceActionRecord[]
  ): ScanHistoryEntry {
    const base = JSON.parse(payloadJson) as ScanHistoryEntry;
    return {
      ...base,
      activeDtcs: Array.isArray(base.activeDtcs) ? base.activeDtcs : [],
      pendingDtcs: Array.isArray(base.pendingDtcs) ? base.pendingDtcs : [],
      findings: Array.isArray(base.findings) ? base.findings : [],
      maintenanceActions: actions,
    };
  }
}
