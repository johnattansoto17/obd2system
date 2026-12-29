import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';

import { DiagnosticRuleEngine } from '../src/diagnostics';
import { CloudSyncService } from '../src/services/CloudSyncService';
import type { ScanHistoryEntry } from '../src/services/ScanHistoryService';
import { createObdVpsServer } from '../server/src/app';
import { FileScanRepository } from '../server/src/repository';

function buildEntry(params: {
  id: string;
  vin: string;
  timestamp: number;
  activeDtcs: Array<{ code: string; status: 'active'; rawHex: string }>;
  stft: number;
  ltft: number;
  maf: number;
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
    vehicleLabel: 'Sentra Prueba VPS',
    transportType: 'wifi_tcp',
    scenarioId: null,
    overallUrgency: report.overallUrgency,
    healthScore: report.healthScore,
    resumenEjecutivo: report.resumenEjecutivo,
    activeDtcs: report.activeDtcs,
    pendingDtcs: report.pendingDtcs,
    telemetrySnapshot: report.telemetrySnapshot,
    findings: report.findings,
    maintenanceActions: [],
  };
}

test('Servidor VPS + CloudSyncService: CRUD persistente, API key, comparativa y reporte público /r/:id', async () => {
  const workDir = await mkdtemp(join(tmpdir(), 'obdsystem-vps-test-'));
  const dataFile = join(workDir, 'scans.json');
  const webDir = join(workDir, 'dist-web');
  await writeFile(join(workDir, 'README.tmp'), 'noop');

  const { mkdir } = await import('node:fs/promises');
  await mkdir(webDir, { recursive: true });
  await writeFile(join(webDir, 'index.html'), '<!DOCTYPE html><html><body>OBDSystem Web</body></html>');

  const repository = new FileScanRepository({ dataFilePath: dataFile });
  const apiKey = 'super-secret-vps-key';
  const server = createObdVpsServer({
    repository,
    webDistDir: webDir,
    apiKey,
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Healthcheck público (sin API key) y hosting SPA Web
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = (await healthRes.json()) as { status: string };
    assert.equal(healthJson.status, 'ok');

    const webRes = await fetch(`${baseUrl}/`);
    assert.equal(webRes.status, 200);
    assert.ok((await webRes.text()).includes('OBDSystem Web'));

    // 2. Bloqueo 401 sin x-api-key en /api/scans
    const unauthorizedRes = await fetch(`${baseUrl}/api/scans`);
    assert.equal(unauthorizedRes.status, 401);

    // 3. Cliente CloudSyncService autenticado
    const sync = new CloudSyncService({ baseUrl, apiKey });
    assert.equal(sync.isConfigured(), true);
    assert.equal(await sync.checkHealth(), true);

    const beforeEntry = buildEntry({
      id: 'scan_vps_before',
      vin: '3N1AB7AP7KY248910',
      timestamp: 1_700_300_000_000,
      activeDtcs: [{ code: 'P0171', status: 'active', rawHex: '01 71' }],
      stft: 14.8,
      ltft: 21.1,
      maf: 1.35,
    });

    const pushedBefore = await sync.pushScan(beforeEntry);
    assert.equal(pushedBefore.entry.id, 'scan_vps_before');
    assert.equal(pushedBefore.shareUrl, `${baseUrl}/r/scan_vps_before`);

    // 4. Registrar acción de limpieza vía API
    const updatedWithAction = await sync.pushMaintenanceAction('scan_vps_before', {
      type: 'limpiado',
      componente: 'Sensor MAF',
      zona: 'admision',
      nota: 'Limpiado con spray dieléctrico específico',
      date: 1_700_301_000_000,
    });
    assert.equal(updatedWithAction.maintenanceActions.length, 1);
    assert.equal(updatedWithAction.maintenanceActions[0]?.type, 'limpiado');

    // 5. Subir escaneo posterior reparado del mismo VIN
    const afterEntry = buildEntry({
      id: 'scan_vps_after',
      vin: '3N1AB7AP7KY248910',
      timestamp: 1_700_305_000_000,
      activeDtcs: [],
      stft: 0.8,
      ltft: 1.6,
      maf: 3.25,
    });
    await sync.pushScan(afterEntry);

    // 6. Filtrado por VIN y código DTC
    const allForVin = await sync.fetchScans({ vin: '3N1AB7AP7KY248910' });
    assert.equal(allForVin.length, 2);
    const onlyLean = await sync.fetchScans({ dtcCode: 'P0171' });
    assert.equal(onlyLean.length, 1);
    assert.equal(onlyLean[0]?.id, 'scan_vps_before');

    // 7. Endpoint detalle incluye comparativa automática Antes vs. Después
    const detailRes = await fetch(`${baseUrl}/api/scans/scan_vps_after`, {
      headers: { 'x-api-key': apiKey },
    });
    assert.equal(detailRes.status, 200);
    const detailJson = (await detailRes.json()) as {
      comparison: { resolvedDtcs: string[]; healthScoreDelta: number } | null;
    };
    assert.ok(detailJson.comparison);
    assert.deepEqual(detailJson.comparison.resolvedDtcs, ['P0171']);
    assert.ok(detailJson.comparison.healthScoreDelta > 15);

    // 8. Enlace público compartible /r/:id (sin API key) en HTML y texto plano
    const publicHtmlRes = await fetch(`${baseUrl}/r/scan_vps_after`);
    assert.equal(publicHtmlRes.status, 200);
    const html = await publicHtmlRes.text();
    assert.ok(html.includes('3N1AB7AP7KY248910'));
    assert.ok(html.includes('COMPARATIVA ANTES VS. DESPUÉS'));
    assert.ok(html.includes('P0171'));

    const publicTextRes = await fetch(`${baseUrl}/r/scan_vps_before?format=text`);
    assert.equal(publicTextRes.status, 200);
    const txt = await publicTextRes.text();
    assert.ok(txt.includes('[LIMPIADO]'));
    assert.ok(txt.includes('Sensor MAF'));

    // 9. Borrado vía CloudSyncService y 404 posterior
    assert.equal(await sync.deleteScan('scan_vps_after'), true);
    const missingRes = await fetch(`${baseUrl}/r/scan_vps_after`);
    assert.equal(missingRes.status, 404);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(workDir, { recursive: true, force: true });
  }
});
