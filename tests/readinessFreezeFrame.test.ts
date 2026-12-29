import assert from 'node:assert/strict';
import test from 'node:test';
import { ObdProtocolEngine } from '../src/protocol/ObdProtocolEngine';
import { MockSimulatorTransport } from '../src/transport/MockSimulatorTransport';

test('ObdProtocolEngine.decodeReadinessResponse decodifica SAE J1979 (MIL, DTCs y monitores)', () => {
  // MIL ON (0x80) + 2 DTCs = 0x82
  // Spark + misfire/fuel/components soportados y completos = 0x07
  // Catalyst/EVAP/O2/O2Heater/EGR soportados = 0xE5
  // Catalyst + O2 pendientes = 0x21
  const report = ObdProtocolEngine.decodeReadinessResponse('41 01 82 07 E5 21');
  assert.equal(report.milOn, true);
  assert.equal(report.dtcCount, 2);
  assert.equal(report.ignitionType, 'spark');
  assert.equal(report.smogReady, false);

  const cat = report.monitors.find((m) => m.id === 'catalyst');
  assert.equal(cat?.status, 'not_ready');
  const evap = report.monitors.find((m) => m.id === 'evap');
  assert.equal(evap?.status, 'ready');
  const o2 = report.monitors.find((m) => m.id === 'o2_sensor');
  assert.equal(o2?.status, 'not_ready');
});

test('Simulador Escenarios A, B y borrado Modo 04: Readiness y Freeze Frame', async () => {
  const transport = new MockSimulatorTransport({
    initialScenario: 'healthy_idle',
    simulatedLatencyMs: 0,
    deterministic: true,
    simulateBusSearch: false,
  });
  await transport.connect();
  const engine = new ObdProtocolEngine(transport);
  await engine.initialize();

  // Escenario A sano: listo para verificación y sin freeze frame
  const readyA = await engine.readReadinessStatus();
  assert.ok(readyA);
  assert.equal(readyA.milOn, false);
  assert.equal(readyA.smogReady, true);
  assert.equal(readyA.incompleteCount, 0);
  const ffA = await engine.readFreezeFrame();
  assert.equal(ffA, null);

  // Escenario B (P0171): MIL encendido, no listo, freeze frame presente
  transport.setScenario('lean_maf_dirty');
  const readyB = await engine.readReadinessStatus();
  assert.ok(readyB);
  assert.equal(readyB.milOn, true);
  assert.equal(readyB.smogReady, false);
  assert.ok(readyB.incompleteCount > 0);

  const ffB = await engine.readFreezeFrame();
  assert.ok(ffB);
  assert.equal(ffB.dtcCode, 'P0171');
  assert.ok(ffB.rpm !== null && ffB.rpm > 1500);
  assert.ok(ffB.mafGramsPerSec !== null && ffB.mafGramsPerSec > 0);

  // Tras borrar DTCs (Modo 04): MIL apagado, sin freeze frame, pero monitores pendientes (como ECU real)
  const cleared = await engine.clearDtcs();
  assert.equal(cleared, true);
  const readyAfterClear = await engine.readReadinessStatus();
  assert.ok(readyAfterClear);
  assert.equal(readyAfterClear.milOn, false);
  assert.equal(readyAfterClear.smogReady, false);
  assert.ok(readyAfterClear.incompleteCount > 0);
  assert.equal(await engine.readFreezeFrame(), null);

  await transport.disconnect();
});
