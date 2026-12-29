import assert from 'node:assert/strict';
import test from 'node:test';
import { ObdProtocolEngine, ALL_STANDARD_PIDS } from '../src/protocol/ObdProtocolEngine';
import { MockSimulatorTransport } from '../src/transport/MockSimulatorTransport';

test('ObdProtocolEngine.readAllSensors lee los 20 PIDs estándar en el simulador', async () => {
  const transport = new MockSimulatorTransport({
    initialScenario: 'lean_maf_dirty',
    simulatedLatencyMs: 0,
    deterministic: true,
    simulateBusSearch: false,
  });
  const engine = new ObdProtocolEngine(transport);
  await engine.initialize();

  const { readings, unsupportedPids } = await engine.readAllSensors();
  assert.equal(unsupportedPids.length, 0);
  assert.equal(readings.length, ALL_STANDARD_PIDS.length);

  const byPid = new Map(readings.map((r) => [r.pid, r]));
  assert.equal(byPid.get('010B')?.value, 41); // MAP kPa
  assert.equal(byPid.get('010E')?.value, 14); // Timing advance deg
  assert.equal(byPid.get('0133')?.value, 99); // Barometric kPa
  assert.equal(byPid.get('0146')?.value, 26); // Ambient temp C
  assert.equal(byPid.get('0121')?.value, 128); // Dist with MIL on km
  assert.ok((byPid.get('012F')?.value ?? 0) > 60); // Fuel level %
});

test('ObdProtocolEngine lee DTCs permanentes (Modo 0A) con y sin cabecera CAN 7E8', async () => {
  const parsed = ObdProtocolEngine.parseDtcResponse('7E8044A010171', 0x4a, 'permanent');
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0]?.code, 'P0171');
  assert.equal(parsed[0]?.status, 'permanent');

  const transport = new MockSimulatorTransport({
    initialScenario: 'misfire_vvt_sync',
    simulatedLatencyMs: 0,
    deterministic: true,
    simulateBusSearch: false,
  });
  const engine = new ObdProtocolEngine(transport);
  await engine.initialize();

  const all = await engine.readAllDtcs();
  assert.ok(all.active.some((d) => d.code === 'P0301'));
  assert.ok(all.pending.some((d) => d.code === 'P0300'));
  assert.ok(all.permanent.some((d) => d.code === 'P0301'));
  assert.equal(all.permanent[0]?.status, 'permanent');

  // Tras borrar con Modo 04, activos y pendientes quedan vacíos
  await engine.clearDtcs();
  const afterClear = await engine.readAllDtcs();
  assert.equal(afterClear.active.length, 0);
  assert.equal(afterClear.pending.length, 0);
});
