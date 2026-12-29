import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BleDeviceScanner,
  MockSimulatorTransport,
  isLikelyObdBluetoothDevice,
  rssiToSignalBars,
} from '../src/transport';
import type { BleScannerDriver, ScannedObdDevice } from '../src/transport';
import { DiagnosticSessionService } from '../src/services/DiagnosticSessionService';
import {
  appendTelemetryHistory,
  buildSeriesPlot,
  computeAxisDomain,
  computeRecentSpread,
  valueToSvgY,
} from '../src/components/telemetry/chartUtils';
import type { ChartGeometry, TelemetryChartPoint } from '../src/components/telemetry/chartUtils';

test('BleDeviceScanner detecta adaptadores OBD-II, ordena por prioridad + RSSI y deduplica', async () => {
  assert.equal(isLikelyObdBluetoothDevice('Veepeak BLE+'), true);
  assert.equal(isLikelyObdBluetoothDevice('IOS-Vlink'), true);
  assert.equal(isLikelyObdBluetoothDevice('Unknown', ['0000fff0-0000-1000-8000-00805f9b34fb']), true);
  assert.equal(isLikelyObdBluetoothDevice('JBL Charge 5', ['0000180f-0000-1000-8000-00805f9b34fb']), false);

  assert.equal(rssiToSignalBars(-52), 4);
  assert.equal(rssiToSignalBars(-68), 3);
  assert.equal(rssiToSignalBars(-80), 2);
  assert.equal(rssiToSignalBars(-96), 1);

  let stopped = false;
  const mockDriver: BleScannerDriver = {
    async ensurePermissionsAndReady() {},
    startRawScan(_uuids, onDiscover) {
      // Simula múltiples periféricos cercanos + actualización de RSSI duplicada
      onDiscover({ id: '11:11', name: 'Smartwatch', rssi: -45 });
      onDiscover({ id: '22:22', name: 'Vgate iCar Pro BLE', rssi: -74 });
      onDiscover({ id: '33:33', name: 'Veepeak BLE+', rssi: -58 });
      onDiscover({ id: '22:22', name: 'Vgate iCar Pro BLE', rssi: -64, serviceUuids: ['fff0'] });
      onDiscover({ id: '44:44', name: null, rssi: -50 }); // Beacon anónimo ignorado
      return () => {
        stopped = true;
      };
    },
  };

  const scanner = new BleDeviceScanner(mockDriver);
  let latestList: ScannedObdDevice[] = [];

  await scanner.startScan(
    {
      onDevicesUpdated: (devices) => {
        latestList = devices;
      },
    },
    { durationMs: 5000, onlyLikelyObd: false }
  );

  // Debe priorizar adaptadores OBD (Veepeak -58, Vgate actualizado -64) sobre Smartwatch (-45)
  assert.equal(latestList.length, 3);
  assert.equal(latestList[0]?.id, '33:33');
  assert.equal(latestList[0]?.isRecommendedObd, true);
  assert.equal(latestList[0]?.signalBars, 4);
  assert.equal(latestList[1]?.id, '22:22');
  assert.equal(latestList[1]?.rssi, -64);
  assert.equal(latestList[2]?.id, '11:11');
  assert.equal(latestList[2]?.isRecommendedObd, false);

  scanner.stopScan();
  assert.equal(stopped, true);
  assert.equal(scanner.isScanning(), false);

  // Modo filtro estricto: solo OBD
  let obdOnlyList: ScannedObdDevice[] = [];
  await scanner.startScan(
    {
      onDevicesUpdated: (devices) => {
        obdOnlyList = devices;
      },
    },
    { durationMs: 5000, onlyLikelyObd: true }
  );
  assert.equal(obdOnlyList.length, 2);
  assert.ok(obdOnlyList.every((d) => d.isRecommendedObd));
  scanner.stopScan();
});

test('chartUtils genera paths SVG válidos, buffer circular y escala dual STFT/LTFT', () => {
  const geom: ChartGeometry = {
    width: 300,
    height: 100,
    paddingTop: 10,
    paddingBottom: 10,
    paddingLeft: 30,
    paddingRight: 10,
  };

  // Buffer circular respetando límite
  let history: TelemetryChartPoint[] = [];
  for (let i = 0; i < 6; i += 1) {
    history = appendTelemetryHistory(
      history,
      {
        rpm: 750 + i * 10,
        coolantTempC: 90,
        speedKmh: 0,
        shortTermFuelTrimPct: 12 + i,
        longTermFuelTrimPct: 21,
        mafGramsPerSec: 1.35,
        controlModuleVoltageV: 14.0,
        capturedAt: 1000 + i * 1000,
      },
      4
    );
  }
  assert.equal(history.length, 4);
  assert.equal(history[0]?.rpm, 770);
  assert.equal(history[3]?.rpm, 800);

  // Dominio con serie dual STFT + LTFT
  const trimDomain = computeAxisDomain(
    [
      [14, 15, 16],
      [21, 21, 21],
    ],
    { floorMin: -10, ceilMax: 15 }
  );
  assert.ok(trimDomain.min < -10);
  assert.ok(trimDomain.max > 21);

  // Coordenada Y invertida (valor mayor = Y más pequeño arriba)
  const yHigh = valueToSvgY(20, trimDomain, geom);
  const yLow = valueToSvgY(-5, trimDomain, geom);
  assert.ok(yHigh < yLow);

  // Path con hueco null divide en 2 sub-trazos M ...
  const plot = buildSeriesPlot([780, 790, null, 810, 805], { min: 700, max: 900 }, geom);
  assert.equal(plot.points.length, 4);
  assert.equal(plot.linePath.split('M ').length - 1, 2);
  assert.ok(plot.areaPath.includes(' Z'));
  assert.equal(plot.lastPoint?.value, 805);

  // Dispersión de estabilidad
  assert.equal(computeRecentSpread([780, 790, 775, 785]), 15);
  assert.equal(computeRecentSpread([660, 810, 690, 780]), 150);
});

test('Flujo de polling en vivo diferencia ralentí estable (Escenario A) vs inestable (Escenario C)', async () => {
  const transport = new MockSimulatorTransport({
    initialScenario: 'healthy_idle',
    simulatedLatencyMs: 0,
    deterministic: false,
  });

  const session = new DiagnosticSessionService();
  await session.connectAndInitialize(transport);

  let healthyHistory: TelemetryChartPoint[] = [];
  for (let i = 0; i < 8; i += 1) {
    const snap = await session.pollLiveTelemetry();
    healthyHistory = appendTelemetryHistory(healthyHistory, snap);
  }

  const healthySpread = computeRecentSpread(healthyHistory.map((p) => p.rpm));
  assert.ok(healthySpread !== null && healthySpread < 45);

  // Cambia en caliente a Escenario C (P0301 + P0015 con jitter elevado de RPM)
  session.setSimulatorScenario('misfire_vvt_sync');
  let misfireHistory: TelemetryChartPoint[] = [];
  for (let i = 0; i < 8; i += 1) {
    const snap = await session.pollLiveTelemetry();
    misfireHistory = appendTelemetryHistory(misfireHistory, snap);
  }

  const misfireSpread = computeRecentSpread(misfireHistory.map((p) => p.rpm));
  assert.ok(misfireSpread !== null && misfireSpread >= 50);

  await session.disconnect();
});
