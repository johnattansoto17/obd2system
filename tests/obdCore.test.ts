import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BluetoothTransport,
  MockSimulatorTransport,
  WifiTcpTransport,
  asciiToBase64,
  base64ToAscii,
} from '../src/transport';
import type {
  BluetoothLinkDriver,
  TcpSocketFactory,
  TcpSocketLike,
  TransportStatus,
} from '../src/transport';
import { ObdProtocolEngine } from '../src/protocol';
import { DiagnosticRuleEngine } from '../src/diagnostics';
import { DiagnosticSessionService } from '../src/services/DiagnosticSessionService';

test('Escenario A (Motor sano): inicialización ELM327, PIDs, VIN y diagnóstico VERDE', async () => {
  const transport = new MockSimulatorTransport({
    initialScenario: 'healthy_idle',
    simulatedLatencyMs: 0,
    deterministic: true,
  });

  const statusHistory: TransportStatus[] = [];
  const unsubscribe = transport.onStatusChange((evt) => statusHistory.push(evt.status));

  const session = new DiagnosticSessionService();
  const { initInfo } = await session.connectAndInitialize(transport);

  assert.equal(initInfo.adapterVersion, 'ELM327 v1.5');
  assert.equal(initInfo.ecuConnected, true);
  assert.deepEqual(initInfo.commandsExecuted.slice(0, 5), [
    'ATZ',
    'ATE0',
    'ATL0',
    'ATS0',
    'ATSP0',
  ]);
  assert.deepEqual(statusHistory, ['connecting', 'connected']);

  const report = await session.runFullDiagnosticScan();
  assert.equal(report.vin, '1HGCM82633A004352');
  assert.equal(report.overallUrgency, 'verde');
  assert.equal(report.rawCounts.activeDtcs, 0);
  assert.equal(report.rawCounts.pendingDtcs, 0);
  assert.equal(report.telemetrySnapshot.rpm, 780);
  assert.equal(report.telemetrySnapshot.coolantTempC, 89);
  assert.equal(report.telemetrySnapshot.speedKmh, 0);
  assert.equal(report.telemetrySnapshot.mafGramsPerSec, 3.25);
  assert.equal(report.telemetrySnapshot.controlModuleVoltageV, 14.15);

  for (const zone of Object.values(report.vehicleZoneMap)) {
    assert.equal(zone.status, 'verde');
  }

  unsubscribe();
  await session.disconnect();
  assert.equal(transport.getStatus(), 'disconnected');
});

test('Escenario B (Mezcla pobre / MAF sucio): correlaciona P0171 + Fuel Trim alto + MAF bajo', async () => {
  const transport = new MockSimulatorTransport({
    initialScenario: 'lean_maf_dirty',
    simulatedLatencyMs: 0,
    deterministic: true,
  });

  const session = new DiagnosticSessionService();
  await session.connectAndInitialize(transport);

  const report = await session.runFullDiagnosticScan();
  assert.equal(report.vin, '3N1AB7AP7KY248910');
  assert.equal(report.rawCounts.activeDtcs, 1);
  assert.equal(report.overallUrgency, 'amarillo');

  const mainFinding = report.findings[0];
  assert.ok(mainFinding);
  assert.equal(mainFinding.id, 'corr-lean-maf-dirty');
  assert.equal(mainFinding.tipo, 'correlacionado');
  assert.equal(mainFinding.zonaPrincipal, 'admision');
  assert.equal(mainFinding.planDeAccion.urgencia, 'amarillo');
  assert.ok(mainFinding.codigosRelacionados.includes('P0171'));
  assert.ok(
    mainFinding.planDeAccion.sePuedeLimpiar.some((step) => step.toLowerCase().includes('maf'))
  );

  assert.equal(report.vehicleZoneMap.admision.status, 'amarillo');
  assert.equal(report.vehicleZoneMap.combustible.status, 'amarillo');
  assert.equal(report.vehicleZoneMap.enfriamiento.status, 'verde');

  // Prueba borrado de DTCs (Modo 04)
  const cleared = await session.clearFaultCodes();
  assert.equal(cleared, true);
  const postClearReport = await session.runFullDiagnosticScan();
  assert.equal(postClearReport.rawCounts.activeDtcs, 0);
  // Aunque se borre el DTC, el motor detecta la deriva de Fuel Trim en vivo como alerta temprana
  assert.equal(postClearReport.findings[0]?.id, 'live-early-fuel-trim-drift');

  await session.disconnect();
});

test('Escenario C (Encendido y VVT): correlaciona P0301 + P0015 + P0300 pendiente en urgencia ROJA', async () => {
  const transport = new MockSimulatorTransport({
    initialScenario: 'misfire_vvt_sync',
    simulatedLatencyMs: 0,
    deterministic: true,
  });

  const session = new DiagnosticSessionService();
  await session.connectAndInitialize(transport);

  const report = await session.runFullDiagnosticScan();
  assert.equal(report.vin, 'JM1BPAMM5L1164208');
  assert.equal(report.rawCounts.activeDtcs, 2);
  assert.equal(report.rawCounts.pendingDtcs, 1);
  assert.equal(report.overallUrgency, 'rojo');

  const mainFinding = report.findings[0];
  assert.ok(mainFinding);
  assert.equal(mainFinding.id, 'corr-misfire-vvt-sync');
  assert.equal(mainFinding.tipo, 'correlacionado');
  assert.equal(mainFinding.zonaPrincipal, 'distribucion_vvt');
  assert.ok(mainFinding.zonasSecundarias.includes('encendido'));
  assert.ok(mainFinding.codigosRelacionados.includes('P0301'));
  assert.ok(mainFinding.codigosRelacionados.includes('P0015'));
  assert.equal(mainFinding.planDeAccion.urgencia, 'rojo');

  assert.equal(report.vehicleZoneMap.distribucion_vvt.status, 'rojo');
  assert.equal(report.vehicleZoneMap.encendido.status, 'amarillo');

  await session.disconnect();
});

test('ObdProtocolEngine parsers puros: CAN headers, legado 6-bytes, multi-trama y prefijos C/B/U', () => {
  // PID con banner SEARCHING y cabecera CAN 7E8
  const rpmReading = ObdProtocolEngine.decodePidResponse('010C', 'SEARCHING...\r7E8 04 41 0C 0C 30');
  assert.equal(rpmReading.value, 780);

  // DTCs en formato legado (6 bytes sin contador)
  const legacyDtcs = ObdProtocolEngine.parseDtcResponse('43 01 71 00 00 00 00', 0x43, 'active');
  assert.deepEqual(
    legacyDtcs.map((d) => d.code),
    ['P0171']
  );

  // DTCs en formato CAN multi-trama ISO-TP (3 códigos: P0171, P0301, P0015)
  const multiFrameDtcs = ObdProtocolEngine.parseDtcResponse(
    '008\r0:430301710301\r1:00150000000000',
    0x43,
    'active'
  );
  assert.deepEqual(
    multiFrameDtcs.map((d) => d.code),
    ['P0171', 'P0301', 'P0015']
  );

  // Prefijos SAE J2012: C, B, U
  assert.equal(ObdProtocolEngine.decodeDtcPair(0x40, 0x35), 'C0035');
  assert.equal(ObdProtocolEngine.decodeDtcPair(0x81, 0x00), 'B0100');
  assert.equal(ObdProtocolEngine.decodeDtcPair(0xc1, 0x00), 'U0100');

  // VIN formato legado 5 líneas
  const legacyVin = ObdProtocolEngine.parseVinResponse(
    [
      '49 02 01 00 00 00 31',
      '49 02 02 48 47 43 4D',
      '49 02 03 38 32 36 33',
      '49 02 04 33 41 30 30',
      '49 02 05 34 33 35 32',
    ].join('\r')
  );
  assert.equal(legacyVin, '1HGCM82633A004352');
});

test('DiagnosticRuleEngine detecta anomalías críticas en vivo sin DTC y fallback de código desconocido', () => {
  const engine = new DiagnosticRuleEngine();
  const report = engine.analyze({
    vin: '1HGCM82633A004352',
    activeDtcs: [{ code: 'P0442', status: 'active', rawHex: '04 42' }],
    pendingDtcs: [],
    telemetry: {
      rpm: 820,
      coolantTempC: 112, // Sobrecalentamiento crítico
      speedKmh: 0,
      shortTermFuelTrimPct: 1.0,
      longTermFuelTrimPct: 1.5,
      mafGramsPerSec: 3.1,
      controlModuleVoltageV: 11.6, // Alternador no carga
      capturedAt: Date.now(),
    },
  });

  assert.equal(report.overallUrgency, 'rojo');
  assert.equal(report.vehicleZoneMap.enfriamiento.status, 'rojo');
  assert.equal(report.vehicleZoneMap.electrico.status, 'rojo');
  assert.equal(report.vehicleZoneMap.escape_o2.status, 'amarillo');
});

test('WifiTcpTransport y BluetoothTransport: framing parcial hasta ">", terminación \\r y cola FIFO', async () => {
  const writtenPayloads: string[] = [];
  let dataHandler: ((chunk: string | Uint8Array) => void) | null = null;

  const mockFactory: TcpSocketFactory = {
    createConnection(_opts, onConnect) {
      const socket: TcpSocketLike = {
        on(event, listener) {
          if (event === 'data') {
            dataHandler = listener as (chunk: string | Uint8Array) => void;
          }
        },
        write(data) {
          writtenPayloads.push(data);
          // Simula respuesta fragmentada en dos paquetes TCP
          queueMicrotask(() => {
            if (data === 'ATZ\r') {
              dataHandler?.('ELM327 ');
              dataHandler?.('v1.5\r>');
            } else {
              dataHandler?.('OK\r>');
            }
          });
        },
        destroy() {
          // noop
        },
      };
      queueMicrotask(onConnect);
      return socket;
    },
  };

  const wifi = new WifiTcpTransport({
    host: '192.168.0.10',
    port: 35000,
    socketFactory: mockFactory,
  });

  await wifi.connect();
  // Encola dos comandos simultáneos para validar ejecución FIFO sin colisión
  const [r1, r2] = await Promise.all([wifi.sendCommand('ATZ'), wifi.sendCommand('ATE0')]);
  assert.equal(r1, 'ELM327 v1.5');
  assert.equal(r2, 'OK');
  assert.deepEqual(writtenPayloads, ['ATZ\r', 'ATE0\r']);
  await wifi.disconnect();

  // Verifica Base64 puro JS y BluetoothTransport con driver mock
  assert.equal(base64ToAscii(asciiToBase64('410C0C30\r>')), '410C0C30\r>');

  let btDataCb: ((chunk: string) => void) | null = null;
  const mockBtDriver: BluetoothLinkDriver = {
    mode: 'ble',
    async connectDevice() {},
    async disconnectDevice() {},
    async writeText(_id, payload) {
      assert.equal(payload, '010C\r');
      queueMicrotask(() => {
        btDataCb?.('410C');
        btDataCb?.('0C30\r>');
      });
    },
    async subscribeData(_id, onData) {
      btDataCb = onData;
      return () => {
        btDataCb = null;
      };
    },
  };

  const bt = new BluetoothTransport({
    deviceId: 'AA:BB:CC:11:22:33',
    deviceName: 'Veepeak BLE+',
    driver: mockBtDriver,
  });
  await bt.connect();
  const btRaw = await bt.sendCommand('010C');
  assert.equal(btRaw, '410C0C30');
  await bt.disconnect();
});
