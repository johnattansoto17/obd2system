import test from 'node:test';
import assert from 'node:assert/strict';

import { DiagnosticRuleEngine } from '../src/diagnostics';
import { DiagnosticSessionService } from '../src/services/DiagnosticSessionService';
import {
  InMemoryStorageAdapter,
  ResilientAsyncStorageAdapter,
  ScanHistoryService,
} from '../src/services/ScanHistoryService';
import {
  WorkshopReportService,
  formatReportAsHtml,
  formatReportAsText,
} from '../src/services/WorkshopReportService';
import { MockSimulatorTransport } from '../src/transport';

test('ScanHistoryService guarda, recupera, ordena y filtra por VIN, DTC y urgencia', async () => {
  // Verifica también el adaptador por defecto con fallback en memoria en Node
  const resilientStorage = new ResilientAsyncStorageAdapter();
  const history = new ScanHistoryService({ storage: resilientStorage });

  const simB = new MockSimulatorTransport({
    initialScenario: 'lean_maf_dirty',
    simulatedLatencyMs: 0,
    deterministic: true,
  });
  const session = new DiagnosticSessionService();
  await session.connectAndInitialize(simB);
  const reportB = await session.runFullDiagnosticScan();

  const savedB = await history.saveScan({
    report: reportB,
    transportType: 'mock_simulator',
    scenarioId: 'lean_maf_dirty',
    vehicleLabel: 'Nissan Sentra 2019',
    timestamp: 1_700_000_000_000,
  });

  // Cambia a Escenario C (otro VIN, urgencia roja, P0301 + P0015 + P0300 pendiente)
  session.setSimulatorScenario('misfire_vvt_sync');
  const reportC = await session.runFullDiagnosticScan();
  const savedC = await history.saveScan({
    report: reportC,
    transportType: 'wifi_tcp',
    vehicleLabel: 'Mazda 3 2020',
    timestamp: 1_700_000_060_000,
  });

  const all = await history.getEntries();
  assert.equal(all.length, 2);
  // Más reciente primero
  assert.equal(all[0]?.id, savedC.id);
  assert.equal(all[1]?.id, savedB.id);
  assert.equal(savedB.activeDtcs[0]?.code, 'P0171');
  assert.deepEqual(
    savedC.activeDtcs.map((d) => d.code),
    ['P0301', 'P0015']
  );

  // Filtrar por VIN
  const byVin = await history.getEntries({ vin: '3N1AB7AP7KY248910' });
  assert.equal(byVin.length, 1);
  assert.equal(byVin[0]?.id, savedB.id);

  // Filtrar por DTC (incluyendo pendiente P0300)
  const byActiveDtc = await history.getEntries({ dtcCode: 'p0171' });
  assert.equal(byActiveDtc.length, 1);
  assert.equal(byActiveDtc[0]?.id, savedB.id);

  const byPendingDtc = await history.getEntries({ dtcCode: 'P0300' });
  assert.equal(byPendingDtc.length, 1);
  assert.equal(byPendingDtc[0]?.id, savedC.id);

  // Filtrar por urgencia
  const redOnly = await history.getEntries({ urgency: 'rojo' });
  assert.equal(redOnly.length, 1);
  assert.equal(redOnly[0]?.id, savedC.id);

  // Borrado de un registro
  const deleted = await history.deleteEntry(savedC.id);
  assert.equal(deleted, true);
  assert.equal((await history.getEntries()).length, 1);

  await session.disconnect();
});

test('ScanHistoryService registra acciones de bitácora (inspeccionado, limpiado, reemplazado)', async () => {
  const history = new ScanHistoryService({ storage: new InMemoryStorageAdapter() });
  const engine = new DiagnosticRuleEngine();

  const report = engine.analyze({
    vin: '3N1AB7AP7KY248910',
    activeDtcs: [{ code: 'P0171', status: 'active', rawHex: '01 71' }],
    pendingDtcs: [],
    telemetry: {
      rpm: 835,
      coolantTempC: 91,
      speedKmh: 0,
      shortTermFuelTrimPct: 14.8,
      longTermFuelTrimPct: 21.1,
      mafGramsPerSec: 1.35,
      controlModuleVoltageV: 13.95,
      capturedAt: 1_700_000_000_000,
    },
  });

  const entry = await history.saveScan({
    report,
    transportType: 'bluetooth_ble',
    vehicleLabel: 'Sentra Trabajo',
  });

  await history.addMaintenanceAction(entry.id, {
    type: 'inspeccionado',
    componente: 'Ducto de admisión',
    zona: 'admision',
    findingId: report.findings[0]?.id,
    nota: 'Sin grietas visibles ni abrazaderas sueltas',
    date: 1_700_000_010_000,
  });

  const afterClean = await history.addMaintenanceAction(entry.id, {
    type: 'limpiado',
    componente: 'Sensor MAF',
    zona: 'admision',
    findingId: report.findings[0]?.id,
    nota: 'Limpieza con spray dieléctrico específico para MAF',
    date: 1_700_000_020_000,
  });

  assert.equal(afterClean.maintenanceActions.length, 2);
  assert.equal(afterClean.maintenanceActions[0]?.type, 'inspeccionado');
  assert.equal(afterClean.maintenanceActions[1]?.type, 'limpiado');
  assert.equal(afterClean.maintenanceActions[1]?.componente, 'Sensor MAF');

  const persisted = await history.getEntryById(entry.id);
  assert.equal(persisted?.maintenanceActions.length, 2);

  await assert.rejects(
    () =>
      history.addMaintenanceAction('inexistente', {
        type: 'reemplazado',
        componente: 'Bujías',
        nota: 'No existe',
      }),
    /No se encontró el escaneo/
  );
});

test('Comparativa Antes vs. Después (mismo VIN): tras borrado de DTCs y tras reparación completa', async () => {
  const history = new ScanHistoryService({ storage: new InMemoryStorageAdapter() });

  // 1) Flujo real con simulador: Escenario B -> guardar -> borrar DTCs (04) -> re-escanear -> guardar
  const sim = new MockSimulatorTransport({
    initialScenario: 'lean_maf_dirty',
    simulatedLatencyMs: 0,
    deterministic: true,
  });
  const session = new DiagnosticSessionService();
  await session.connectAndInitialize(sim);

  const reportBeforeClear = await session.runFullDiagnosticScan();
  const entryBefore = await history.saveScan({
    report: reportBeforeClear,
    transportType: 'mock_simulator',
    scenarioId: 'lean_maf_dirty',
    vehicleLabel: 'Sentra 2019',
    timestamp: 1_700_100_000_000,
  });

  await session.clearFaultCodes();
  const reportAfterClear = await session.runFullDiagnosticScan();
  const entryAfterClear = await history.saveScan({
    report: reportAfterClear,
    transportType: 'mock_simulator',
    scenarioId: 'lean_maf_dirty',
    vehicleLabel: 'Sentra 2019',
    timestamp: 1_700_100_300_000,
  });

  const previousFound = await history.getPreviousEntryForVin(entryAfterClear);
  assert.equal(previousFound?.id, entryBefore.id);

  const clearComparison = history.compareScans(entryAfterClear, entryBefore);
  assert.deepEqual(clearComparison.resolvedDtcs, ['P0171']);
  assert.deepEqual(clearComparison.persistingDtcs, []);
  assert.deepEqual(clearComparison.newDtcs, []);

  // 2) Escaneo posterior tras limpiar MAF con éxito (mismo VIN, 0 DTCs, Fuel Trim normal y MAF 3.25 g/s)
  const ruleEngine = new DiagnosticRuleEngine();
  const reportFixed = ruleEngine.analyze({
    vin: entryBefore.vin,
    activeDtcs: [],
    pendingDtcs: [],
    telemetry: {
      rpm: 780,
      coolantTempC: 89,
      speedKmh: 0,
      shortTermFuelTrimPct: 0.8,
      longTermFuelTrimPct: 1.6,
      mafGramsPerSec: 3.25,
      controlModuleVoltageV: 14.1,
      capturedAt: 1_700_103_600_000,
    },
  });

  const entryFixed = await history.saveScan({
    report: reportFixed,
    transportType: 'mock_simulator',
    vehicleLabel: 'Sentra 2019',
    timestamp: 1_700_103_600_000,
  });

  const fullFixComparison = history.compareScans(entryFixed, entryBefore);
  assert.deepEqual(fullFixComparison.resolvedDtcs, ['P0171']);
  assert.equal(fullFixComparison.previousUrgency, 'amarillo');
  assert.equal(fullFixComparison.currentUrgency, 'verde');
  assert.equal(fullFixComparison.urgencyChanged, true);
  assert.ok(fullFixComparison.healthScoreDelta > 15);
  assert.ok(
    fullFixComparison.telemetryDeltas.totalFuelTrimDeltaPct !== null &&
      fullFixComparison.telemetryDeltas.totalFuelTrimDeltaPct < -30
  );
  assert.ok(
    fullFixComparison.telemetryDeltas.mafDeltaGramsPerSec !== null &&
      fullFixComparison.telemetryDeltas.mafDeltaGramsPerSec > 1.5
  );
  assert.equal(fullFixComparison.telemetryDeltas.rpmDelta, -55);

  await session.disconnect();
});

test('WorkshopReportService genera texto completo para taller, comparte, copia y prepara gancho PDF', async () => {
  const history = new ScanHistoryService({ storage: new InMemoryStorageAdapter() });
  const ruleEngine = new DiagnosticRuleEngine();

  const beforeReport = ruleEngine.analyze({
    vin: 'JM1BPAMM5L1164208',
    activeDtcs: [
      { code: 'P0301', status: 'active', rawHex: '03 01' },
      { code: 'P0015', status: 'active', rawHex: '00 15' },
    ],
    pendingDtcs: [{ code: 'P0300', status: 'pending', rawHex: '03 00' }],
    telemetry: {
      rpm: 710,
      coolantTempC: 92,
      speedKmh: 0,
      shortTermFuelTrimPct: 8.6,
      longTermFuelTrimPct: 7.8,
      mafGramsPerSec: 3.85,
      controlModuleVoltageV: 13.75,
      rpmInstability: 90,
      capturedAt: 1_700_200_000_000,
    },
  });

  const prevEntry = await history.saveScan({
    report: beforeReport,
    transportType: 'wifi_tcp',
    vehicleLabel: 'Mazda 3 Hatchback',
    timestamp: 1_700_200_000_000,
  });

  const afterReport = ruleEngine.analyze({
    vin: 'JM1BPAMM5L1164208',
    activeDtcs: [{ code: 'P0015', status: 'active', rawHex: '00 15' }],
    pendingDtcs: [],
    telemetry: {
      rpm: 765,
      coolantTempC: 90,
      speedKmh: 0,
      shortTermFuelTrimPct: 2.4,
      longTermFuelTrimPct: 3.1,
      mafGramsPerSec: 3.4,
      controlModuleVoltageV: 14.0,
      capturedAt: 1_700_207_200_000,
    },
  });

  let currentEntry = await history.saveScan({
    report: afterReport,
    transportType: 'wifi_tcp',
    vehicleLabel: 'Mazda 3 Hatchback',
    timestamp: 1_700_207_200_000,
  });

  currentEntry = await history.addMaintenanceAction(currentEntry.id, {
    type: 'reemplazado',
    componente: 'Bobina Cilindro 1 y bujías',
    zona: 'encendido',
    nota: 'Se eliminó el misfire P0301; queda pendiente revisar solenoide VVT',
    date: 1_700_205_000_000,
  });

  const textReport = formatReportAsText(currentEntry, prevEntry);
  assert.ok(textReport.includes('OBDSYSTEM - REPORTE DE DIAGNÓSTICO PARA TALLER'));
  assert.ok(textReport.includes('JM1BPAMM5L1164208'));
  assert.ok(textReport.includes('Mazda 3 Hatchback'));
  assert.ok(textReport.includes('P0015'));
  assert.ok(textReport.includes('[1] Inspeccionar primero:'));
  assert.ok(textReport.includes('[2] Se puede limpiar antes de reemplazar:'));
  assert.ok(textReport.includes('[3] Reemplazar si persiste:'));
  assert.ok(textReport.includes('[REEMPLAZADO]'));
  assert.ok(textReport.includes('Bobina Cilindro 1 y bujías'));
  assert.ok(textReport.includes('COMPARATIVA ANTES VS. DESPUÉS'));
  assert.ok(textReport.includes('P0300, P0301')); // Resueltos
  assert.ok(textReport.includes('Persisten: P0015') || textReport.includes('persisten: P0015'));

  const htmlReport = formatReportAsHtml(currentEntry, prevEntry);
  assert.ok(htmlReport.includes('<!DOCTYPE html>'));
  assert.ok(htmlReport.includes('JM1BPAMM5L1164208'));

  // Prueba adapters de Share, Clipboard y PDF hook
  let sharedPayload: { title: string; message: string } | null = null;
  let copiedText = '';
  let printedUri = '';

  const reportService = new WorkshopReportService({
    shareAdapter: {
      async share(payload) {
        sharedPayload = payload;
        return { action: 'sharedAction' };
      },
    },
    clipboardAdapter: {
      async setStringAsync(text) {
        copiedText = text;
      },
    },
    pdfDriver: {
      async printToFileAsync({ html }) {
        assert.ok(html.includes('OBDSYSTEM'));
        return { uri: 'file:///tmp/obdsystem-report.pdf' };
      },
      async shareFileAsync(uri) {
        printedUri = uri;
      },
    },
  });

  const shareRes = await reportService.shareWorkshopReport(currentEntry, prevEntry);
  assert.equal(shareRes.shared, true);
  assert.equal(shareRes.channel, 'native_share');
  assert.ok(sharedPayload !== null);

  const copyRes = await reportService.copyWorkshopReportToClipboard(currentEntry, prevEntry);
  assert.equal(copyRes.copied, true);
  assert.equal(copiedText, textReport);

  const pdfRes = await reportService.exportReportAsPdf(currentEntry, prevEntry);
  assert.equal(pdfRes.exported, true);
  assert.equal(pdfRes.uri, 'file:///tmp/obdsystem-report.pdf');
  assert.equal(printedUri, 'file:///tmp/obdsystem-report.pdf');

  // Fallback limpio cuando expo-print no está instalado
  const defaultReportService = new WorkshopReportService();
  const fallbackPdf = await defaultReportService.exportReportAsPdf(currentEntry, prevEntry);
  assert.equal(fallbackPdf.exported, false);
  assert.equal(fallbackPdf.reason, 'EXPO_PRINT_NOT_INSTALLED');
  assert.ok(fallbackPdf.html.includes('<pre>'));
});
