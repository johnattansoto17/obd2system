import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DTC_KNOWLEDGE_BASE,
  DiagnosticRuleEngine,
} from '../src/diagnostics';
import type { LiveTelemetrySnapshot, VehicleZone } from '../src/types/obd';

const VALID_ZONES = new Set<VehicleZone>([
  'admision',
  'encendido',
  'distribucion_vvt',
  'combustible',
  'escape_o2',
  'enfriamiento',
  'electrico',
]);

function makeHealthyTelemetry(overrides: Partial<LiveTelemetrySnapshot> = {}): LiveTelemetrySnapshot {
  return {
    rpm: 780,
    coolantTempC: 90,
    speedKmh: 0,
    shortTermFuelTrimPct: 0.5,
    longTermFuelTrimPct: 1.0,
    mafGramsPerSec: 3.2,
    controlModuleVoltageV: 14.1,
    capturedAt: Date.now(),
    ...overrides,
  };
}

test('Base de conocimiento cubre todas las familias DTC solicitadas con 7 zonas y plan de 4 niveles', () => {
  const o2Range = Array.from({ length: 32 }, (_, idx) => `P0${130 + idx}`);
  const requiredCodes = [
    // Encendido y cilindros
    'P0300',
    'P0301',
    'P0302',
    'P0303',
    'P0304',
    'P0305',
    'P0306',
    'P0307',
    'P0308',
    // Mezcla, aire, combustible, ECT y TPS
    'P0171',
    'P0172',
    'P0174',
    'P0175',
    'P0101',
    'P0102',
    'P0103',
    'P0116',
    'P0117',
    'P0118',
    'P0122',
    'P0123',
    // Sincronización / VVT / distribución
    'P0011',
    'P0012',
    'P0014',
    'P0015',
    'P0340',
    'P0335',
    // Sensores O2 (P0130–P0161) y catalizador
    ...o2Range,
    'P0420',
    'P0430',
    // Carga eléctrica y control
    'P0562',
    'P0563',
    'U0100',
  ];

  for (const code of requiredCodes) {
    const entry = DTC_KNOWLEDGE_BASE[code];
    assert.ok(entry, `Falta código DTC requerido en knowledgeBase: ${code}`);
    assert.equal(entry.code, code);
    assert.ok(VALID_ZONES.has(entry.zonaPrincipal), `Zona inválida en ${code}`);
    assert.ok(entry.planDeAccion.inspeccionarPrimero.length > 0, `Sin paso inspeccionar en ${code}`);
    assert.ok(entry.planDeAccion.sePuedeLimpiar.length > 0, `Sin paso limpiar en ${code}`);
    assert.ok(entry.planDeAccion.reemplazarSiPersiste.length > 0, `Sin paso reemplazar en ${code}`);
    assert.ok(
      ['verde', 'amarillo', 'rojo'].includes(entry.planDeAccion.urgencia),
      `Urgencia inválida en ${code}`
    );
    assert.ok(entry.planDeAccion.consejoConduccion.length > 10, `Sin consejo de conducción en ${code}`);
  }

  // Valida mapeos de zona clave
  assert.equal(DTC_KNOWLEDGE_BASE.P0308?.zonaPrincipal, 'encendido');
  assert.equal(DTC_KNOWLEDGE_BASE.P0172?.zonaPrincipal, 'combustible');
  assert.equal(DTC_KNOWLEDGE_BASE.P0118?.zonaPrincipal, 'enfriamiento');
  assert.equal(DTC_KNOWLEDGE_BASE.P0122?.zonaPrincipal, 'admision');
  assert.equal(DTC_KNOWLEDGE_BASE.P0340?.zonaPrincipal, 'distribucion_vvt');
  assert.equal(DTC_KNOWLEDGE_BASE.P0335?.zonaPrincipal, 'distribucion_vvt');
  assert.equal(DTC_KNOWLEDGE_BASE.P0155?.zonaPrincipal, 'escape_o2');
  assert.equal(DTC_KNOWLEDGE_BASE.P0430?.zonaPrincipal, 'escape_o2');
  assert.equal(DTC_KNOWLEDGE_BASE.P0563?.zonaPrincipal, 'electrico');
  assert.equal(DTC_KNOWLEDGE_BASE.U0100?.zonaPrincipal, 'electrico');
});

test('Regla de mezcla rica correlaciona P0172 + Fuel Trim negativo + MAF alto y también detecta rica severa en vivo', () => {
  const engine = new DiagnosticRuleEngine();

  // Caso 1: P0172 + Fuel Trim -21.5% + MAF alto en ralentí (5.6 g/s)
  const reportWithDtc = engine.analyze({
    vin: '1HGCM82633A004352',
    activeDtcs: [{ code: 'P0172', status: 'active', rawHex: '01 72' }],
    pendingDtcs: [],
    telemetry: makeHealthyTelemetry({
      rpm: 790,
      shortTermFuelTrimPct: -9.5,
      longTermFuelTrimPct: -12.0,
      mafGramsPerSec: 5.6,
    }),
  });

  const richFinding = reportWithDtc.findings.find((f) => f.id === 'corr-rich-mixture');
  assert.ok(richFinding);
  assert.equal(richFinding.tipo, 'correlacionado');
  assert.equal(richFinding.zonaPrincipal, 'combustible');
  assert.ok(richFinding.zonasSecundarias.includes('admision'));
  assert.equal(richFinding.planDeAccion.urgencia, 'amarillo');
  assert.ok(richFinding.evidenciaEnVivo.some((e) => e.includes('5.60 g/s')));
  assert.ok(richFinding.planDeAccion.sePuedeLimpiar.some((s) => s.toLowerCase().includes('maf')));

  // Caso 2: Sin DTC aún, pero Fuel Trim total severamente negativo (-28%) -> urgencia roja en vivo
  const reportLiveSevere = engine.analyze({
    vin: '1HGCM82633A004352',
    activeDtcs: [],
    pendingDtcs: [],
    telemetry: makeHealthyTelemetry({
      shortTermFuelTrimPct: -12.0,
      longTermFuelTrimPct: -16.0,
      mafGramsPerSec: 3.4,
    }),
  });

  const liveRich = reportLiveSevere.findings.find((f) => f.id === 'corr-rich-mixture');
  assert.ok(liveRich);
  assert.equal(liveRich.tipo, 'anomalia_en_vivo');
  assert.equal(liveRich.planDeAccion.urgencia, 'rojo');
  assert.equal(reportLiveSevere.overallUrgency, 'rojo');
});

test('Regla de catalizador P0420/P0430 advierte descartar fugas, sensores O2 y fallas previas de encendido/mezcla', () => {
  const engine = new DiagnosticRuleEngine();

  // Caso 1: P0420 aislado
  const isolatedCat = engine.analyze({
    vin: '1HGCM82633A004352',
    activeDtcs: [{ code: 'P0420', status: 'active', rawHex: '04 20' }],
    pendingDtcs: [],
    telemetry: makeHealthyTelemetry(),
  });

  const catOnly = isolatedCat.findings.find((f) => f.id === 'corr-catalyst-efficiency');
  assert.ok(catOnly);
  assert.equal(catOnly.zonaPrincipal, 'escape_o2');
  assert.equal(catOnly.planDeAccion.urgencia, 'amarillo');
  assert.ok(
    catOnly.planDeAccion.inspeccionarPrimero.some((s) => s.toLowerCase().includes('fugas'))
  );

  // Caso 2: P0420 + P0302 + P0133 -> prioriza resolver fallas de raíz antes de reemplazar catalizador
  const withUpstream = engine.analyze({
    vin: '1HGCM82633A004352',
    activeDtcs: [
      { code: 'P0420', status: 'active', rawHex: '04 20' },
      { code: 'P0302', status: 'active', rawHex: '03 02' },
    ],
    pendingDtcs: [{ code: 'P0133', status: 'pending', rawHex: '01 33' }],
    telemetry: makeHealthyTelemetry(),
  });

  const catWarn = withUpstream.findings.find((f) => f.id === 'corr-catalyst-efficiency');
  assert.ok(catWarn);
  assert.ok(catWarn.titulo.includes('NO cambiar catalizador'));
  assert.ok(catWarn.evidenciaEnVivo.some((e) => e.includes('P0302') && e.includes('P0133')));
  // Además P0302 permanece visible en el reporte con urgencia roja
  assert.equal(withUpstream.overallUrgency, 'rojo');
  assert.ok(withUpstream.findings.some((f) => f.codigosRelacionados.includes('P0302')));
});

test('Regla de múltiples cilindros identifica cilindros afectados (P0300 + P0302/P0305) y sincronización CMP/CKP', () => {
  const engine = new DiagnosticRuleEngine();

  // Caso 1: Múltiples cilindros en V6/V8 (P0300 + P0302 + P0305)
  const multiReport = engine.analyze({
    vin: '1FA6P8CF5H5200001',
    activeDtcs: [
      { code: 'P0300', status: 'active', rawHex: '03 00' },
      { code: 'P0302', status: 'active', rawHex: '03 02' },
      { code: 'P0305', status: 'active', rawHex: '03 05' },
    ],
    pendingDtcs: [],
    telemetry: makeHealthyTelemetry({ rpm: 690, rpmInstability: 95 }),
  });

  const multiFinding = multiReport.findings.find((f) => f.id === 'corr-multi-cylinder-misfire');
  assert.ok(multiFinding);
  assert.equal(multiFinding.zonaPrincipal, 'encendido');
  assert.equal(multiFinding.planDeAccion.urgencia, 'rojo');
  assert.ok(multiFinding.titulo.includes('2, 5'));
  assert.ok(
    multiFinding.planDeAccion.inspeccionarPrimero.some((s) =>
      s.toLowerCase().includes('intercambiar')
    )
  );
  assert.ok(
    multiFinding.planDeAccion.inspeccionarPrimero.some((s) =>
      s.toLowerCase().includes('presión en riel de combustible')
    )
  );

  // Caso 2: Misfire + sensor de árbol de levas P0340
  const syncReport = engine.analyze({
    vin: '1FA6P8CF5H5200001',
    activeDtcs: [
      { code: 'P0301', status: 'active', rawHex: '03 01' },
      { code: 'P0340', status: 'active', rawHex: '03 40' },
    ],
    pendingDtcs: [],
    telemetry: makeHealthyTelemetry({ rpm: 710 }),
  });

  const syncFinding = syncReport.findings.find((f) => f.id === 'corr-multi-cylinder-misfire');
  assert.ok(syncFinding);
  assert.equal(syncFinding.zonaPrincipal, 'distribucion_vvt');
  assert.ok(syncFinding.codigosRelacionados.includes('P0340'));
  assert.equal(syncFinding.planDeAccion.urgencia, 'rojo');
});

test('Regla de voltaje detecta batería débil con motor apagado (<12.2V), alternador débil encendido (<13.3V) y sobrecarga', () => {
  const engine = new DiagnosticRuleEngine();

  // 1) Motor apagado (0 RPM) + 11.9V -> batería débil (amarillo)
  const offWeak = engine.analyze({
    vin: '1HGCM82633A004352',
    activeDtcs: [],
    pendingDtcs: [],
    telemetry: makeHealthyTelemetry({ rpm: 0, controlModuleVoltageV: 11.9 }),
  });
  const offWeakFinding = offWeak.findings.find((f) => f.id === 'live-charging-voltage');
  assert.ok(offWeakFinding);
  assert.equal(offWeakFinding.zonaPrincipal, 'electrico');
  assert.equal(offWeakFinding.planDeAccion.urgencia, 'amarillo');
  assert.ok(offWeakFinding.titulo.toLowerCase().includes('batería débil'));

  // 2) Motor apagado (0 RPM) + 11.3V -> batería crítica (rojo)
  const offCritical = engine.analyze({
    vin: '1HGCM82633A004352',
    activeDtcs: [],
    pendingDtcs: [],
    telemetry: makeHealthyTelemetry({ rpm: 0, controlModuleVoltageV: 11.3 }),
  });
  assert.equal(offCritical.overallUrgency, 'rojo');

  // 3) Motor encendido (780 RPM) + 12.9V (< 13.3V) -> alternador / carga deficiente (amarillo)
  const onWeakAlt = engine.analyze({
    vin: '1HGCM82633A004352',
    activeDtcs: [],
    pendingDtcs: [],
    telemetry: makeHealthyTelemetry({ rpm: 780, controlModuleVoltageV: 12.9 }),
  });
  const altFinding = onWeakAlt.findings.find((f) => f.id === 'live-charging-voltage');
  assert.ok(altFinding);
  assert.equal(altFinding.planDeAccion.urgencia, 'amarillo');
  assert.ok(altFinding.titulo.toLowerCase().includes('carga deficiente'));

  // 4) Motor encendido + 11.9V + U0100 -> alerta crítica vinculando posible falso U0100 por bajo voltaje
  const onCriticalWithU0100 = engine.analyze({
    vin: '1HGCM82633A004352',
    activeDtcs: [{ code: 'U0100', status: 'active', rawHex: 'C1 00' }],
    pendingDtcs: [],
    telemetry: makeHealthyTelemetry({ rpm: 780, controlModuleVoltageV: 11.9 }),
  });
  const critVolt = onCriticalWithU0100.findings.find((f) => f.id === 'live-charging-voltage');
  assert.ok(critVolt);
  assert.equal(critVolt.planDeAccion.urgencia, 'rojo');
  assert.ok(critVolt.evidenciaEnVivo.some((e) => e.includes('U0100')));
  assert.ok(onCriticalWithU0100.findings.some((f) => f.codigosRelacionados.includes('U0100')));

  // 5) Sobrecarga eléctrica (> 15.5V) + P0563 -> urgencia roja
  const overCharge = engine.analyze({
    vin: '1HGCM82633A004352',
    activeDtcs: [{ code: 'P0563', status: 'active', rawHex: '05 63' }],
    pendingDtcs: [],
    telemetry: makeHealthyTelemetry({ rpm: 820, controlModuleVoltageV: 15.8 }),
  });
  const overFinding = overCharge.findings.find((f) => f.id === 'live-charging-voltage');
  assert.ok(overFinding);
  assert.equal(overFinding.planDeAccion.urgencia, 'rojo');
  assert.ok(overFinding.codigosRelacionados.includes('P0563'));
});
