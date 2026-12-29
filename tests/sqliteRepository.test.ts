import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { SqliteScanRepository } from '../server/src/sqliteRepository';
import { DiagnosticRuleEngine } from '../src/diagnostics';
import type { ScanHistoryEntry } from '../src/services/ScanHistoryService';
import type { DtcRecord } from '../src/types/obd';

function crearEntrada(params: {
  id: string;
  vin: string;
  vehicleLabel?: string;
  timestamp: number;
  activeDtcs: DtcRecord[];
  stft: number;
  ltft: number;
  maf: number;
  maintenanceActions?: ScanHistoryEntry['maintenanceActions'];
}): ScanHistoryEntry {
  const engine = new DiagnosticRuleEngine();
  const report = engine.analyze({
    vin: params.vin,
    activeDtcs: params.activeDtcs,
    pendingDtcs: [],
    telemetry: {
      rpm: 800,
      coolantTempC: 90,
      speedKmh: 0,
      shortTermFuelTrimPct: params.stft,
      longTermFuelTrimPct: params.ltft,
      mafGramsPerSec: params.maf,
      controlModuleVoltageV: 14.0,
      capturedAt: params.timestamp,
    },
  });

  return {
    id: params.id,
    timestamp: params.timestamp,
    vin: report.vin,
    vehicleLabel: params.vehicleLabel ?? 'Nissan Sentra 2019',
    transportType: 'wifi_tcp',
    overallUrgency: report.overallUrgency,
    healthScore: report.healthScore,
    resumenEjecutivo: report.resumenEjecutivo,
    activeDtcs: report.activeDtcs,
    pendingDtcs: report.pendingDtcs,
    telemetrySnapshot: report.telemetrySnapshot,
    findings: report.findings,
    maintenanceActions: params.maintenanceActions ?? [],
  };
}

test('SqliteScanRepository: CRUD, filtros, acciones de mantenimiento, comparativa y migración JSON', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'obd-sqlite-test-'));
  const jsonPath = join(dir, 'scans.json');
  const dbPath = join(dir, 'obdsystem.db');

  try {
    // 1. Preparar scans.json legado para probar migración automática
    const legado = crearEntrada({
      id: 'scan_legacy',
      timestamp: 1700000000000,
      vin: '3N1AB7AP7KY248910',
      activeDtcs: [{ code: 'P0171', status: 'active', rawHex: '0171' }],
      stft: 14.2,
      ltft: 18.5,
      maf: 1.4,
      maintenanceActions: [
        {
          id: 'act_legacy_1',
          type: 'limpiado',
          componente: 'Sensor MAF',
          nota: 'Limpieza con spray especial',
          date: 1700000010000,
        },
      ],
    });
    await writeFile(jsonPath, JSON.stringify([legado]), 'utf8');

    const repo = new SqliteScanRepository({ dbFilePath: dbPath });
    try {
      // Migra desde scans.json cuando la BD está vacía
      const migrated = await repo.migrateFromJsonIfNeeded(jsonPath);
      assert.equal(migrated, 1);

      // No duplica si se llama de nuevo
      const migratedAgain = await repo.migrateFromJsonIfNeeded(jsonPath);
      assert.equal(migratedAgain, 0);

      // 2. Inserta segundo escaneo mismo VIN (ya reparado)
      const nuevo = crearEntrada({
        id: 'scan_after',
        timestamp: 1700000099000,
        vin: '3N1AB7AP7KY248910',
        activeDtcs: [],
        stft: 0.8,
        ltft: 1.6,
        maf: 3.25,
      });
      await repo.upsert(nuevo);

      // Inserta otro VIN para probar filtros
      await repo.upsert(
        crearEntrada({
          id: 'scan_other',
          timestamp: 1700000050000,
          vin: 'JM1BPAMM5L1164208',
          vehicleLabel: 'Mazda 3',
          activeDtcs: [
            { code: 'P0301', status: 'active', rawHex: '0301' },
            { code: 'P0015', status: 'active', rawHex: '0015' },
          ],
          stft: 4.0,
          ltft: 5.0,
          maf: 2.9,
        })
      );

      // 3. Listados y filtros
      const todos = await repo.list();
      assert.equal(todos.length, 3);
      assert.equal(todos[0]?.id, 'scan_after');

      const porDtc = await repo.list({ dtcCode: 'P0301' });
      assert.equal(porDtc.length, 1);
      assert.equal(porDtc[0]?.id, 'scan_other');

      const porUrgencia = await repo.list({ urgency: 'rojo' });
      assert.equal(porUrgencia.length, 1);

      // 4. Comparativa automática Antes vs. Después
      const detalle = await repo.getById('scan_after');
      assert.ok(detalle);
      assert.equal(detalle.previousEntry?.id, 'scan_legacy');
      assert.ok(detalle.comparison);
      assert.deepEqual(detalle.comparison.resolvedDtcs, ['P0171']);
      assert.ok(detalle.comparison.healthScoreDelta > 0);

      // 5. Acción de mantenimiento persistida en tabla hija
      const actualizado = await repo.addMaintenanceAction('scan_after', {
        type: 'inspeccionado',
        componente: 'Filtro de aire',
        nota: 'Verificado limpio',
      });
      assert.ok(actualizado);
      assert.equal(actualizado.maintenanceActions.length, 1);
      assert.equal(actualizado.maintenanceActions[0]?.componente, 'Filtro de aire');

      // 6. Eliminación con cascada
      const eliminado = await repo.remove('scan_legacy');
      assert.equal(eliminado, true);
      const restante = await repo.list();
      assert.equal(restante.length, 2);
    } finally {
      repo.close();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
