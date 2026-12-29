import type { VehicleTrimSpec } from '../data/vehicleCatalog';
import type { DiagnosticReport } from '../diagnostics/DiagnosticRuleEngine';
import type { SavedVehicleUserProfile } from '../services/VehicleProfileService';
import type { DecodedPidReading, DtcRecord, PidCode } from '../types/obd';

function isWebRuntime(): boolean {
  const g = globalThis as { window?: unknown; document?: unknown };
  return typeof g.window !== 'undefined' && typeof g.document !== 'undefined';
}

export interface VehicleSummaryInput {
  trim: VehicleTrimSpec;
  profile: SavedVehicleUserProfile | null;
  vin: string | null;
  report: DiagnosticReport | null;
  permanentDtcs: readonly DtcRecord[];
  sensorReadings: Partial<Record<PidCode, DecodedPidReading>>;
  isDemoMode: boolean;
}

export function buildVehicleSummaryText(input: VehicleSummaryInput): string {
  const { trim, profile, vin, report, permanentDtcs, sensorReadings, isDemoMode } = input;
  const tankLiters = profile?.customTankLiters ?? trim.fuelTankLiters;
  const obdFuelPct = sensorReadings['012F']?.value ?? null;
  const fuelPct = obdFuelPct ?? profile?.manualFuelPct ?? null;
  const fuelLitersLeft = fuelPct !== null ? (tankLiters * fuelPct) / 100 : null;
  const estRangeCity = fuelLitersLeft !== null ? Math.round(fuelLitersLeft * trim.cityKmL) : null;
  const estRangeHwy = fuelLitersLeft !== null ? Math.round(fuelLitersLeft * trim.highwayKmL) : null;

  const distSinceClear = sensorReadings['0131']?.value ?? null;
  const distWithMil = sensorReadings['0121']?.value ?? null;

  const oilRemainingKm =
    profile?.odometerKm !== null &&
    profile?.odometerKm !== undefined &&
    profile?.lastOilChangeKm !== null &&
    profile?.lastOilChangeKm !== undefined
      ? trim.oil.intervalKm - (profile.odometerKm - profile.lastOilChangeKm)
      : null;

  const activeDtcs = report?.activeDtcs ?? [];
  const pendingDtcs = report?.pendingDtcs ?? [];
  const rpm = sensorReadings['010C']?.value ?? null;
  const coolant = sensorReadings['0105']?.value ?? null;
  const voltage = sensorReadings['0142']?.value ?? null;
  const maf = sensorReadings['0110']?.value ?? null;
  const stft = sensorReadings['0106']?.value ?? null;
  const ltft = sensorReadings['0107']?.value ?? null;

  const nowStr = new Date().toLocaleString('es-MX', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const lines: string[] = [
    '========================================',
    'OBDSYSTEM — RESUMEN TÉCNICO DEL VEHÍCULO',
    '========================================',
    `Fecha: ${nowStr}`,
    isDemoMode ? 'Origen: MODO SIMULADOR (datos de prueba)' : 'Origen: Lectura / Ficha técnica',
    '',
    '1. IDENTIFICACIÓN',
    `Vehículo: ${trim.displayName}`,
    profile?.nickname ? `Apodo: ${profile.nickname}` : null,
    `Cabina / Carrocería: ${trim.cabType} (${trim.bodyClass})`,
    `Motor: ${trim.engineLabel} · ${trim.cylinders} cil. · ${trim.displacementL} L`,
    `Potencia / Torque: ${trim.horsepower} HP · ${trim.torqueNm} Nm`,
    `Tracción / Transmisión: ${trim.drivetrain} · ${trim.transmission}`,
    `Años de referencia: ${trim.yearRange}`,
    `VIN: ${vin ?? 'No leído / sin escáner'}`,
    '',
    '2. KILOMETRAJE',
    `Odómetro (manual): ${
      profile?.odometerKm !== null && profile?.odometerKm !== undefined
        ? `${profile.odometerKm.toLocaleString('es-MX')} km`
        : 'Sin capturar'
    }`,
    distSinceClear !== null
      ? `Distancia desde último borrado (OBD 0131): ${Math.round(distSinceClear)} km`
      : null,
    distWithMil !== null
      ? `Distancia con Check Engine activo (OBD 0121): ${Math.round(distWithMil)} km`
      : null,
    '',
    '3. COMBUSTIBLE',
    `Tipo recomendado: ${trim.fuelType}`,
    `Capacidad de tanque: ${tankLiters} L`,
    fuelPct !== null && fuelLitersLeft !== null
      ? `Nivel actual (${obdFuelPct !== null ? 'OBD 012F' : 'manual'}): ${fuelPct.toFixed(0)}% (~${fuelLitersLeft.toFixed(1)} L restantes)`
      : 'Nivel actual: Sin lectura',
    estRangeCity !== null && estRangeHwy !== null
      ? `Autonomía estimada: ~${estRangeCity} km ciudad / ~${estRangeHwy} km carretera`
      : null,
    `Rendimiento ref.: ${trim.cityKmL} km/L ciudad · ${trim.highwayKmL} km/L carretera`,
    '',
    '4. ACEITE Y MANTENIMIENTO',
    `Aceite: ${trim.oil.viscosity} (${trim.oil.specStandard})`,
    `Capacidad con filtro: ${trim.oil.capacityLiters} L`,
    `Filtro ref.: ${trim.oil.filterRef}`,
    `Intervalo sugerido: cada ${trim.oil.intervalKm.toLocaleString('es-MX')} km`,
    oilRemainingKm !== null
      ? oilRemainingKm >= 0
        ? `Próximo cambio: en ${oilRemainingKm.toLocaleString('es-MX')} km`
        : `Próximo cambio: VENCIDO por ${Math.abs(oilRemainingKm).toLocaleString('es-MX')} km`
      : 'Próximo cambio: Captura odómetro y último cambio',
    `Anticongelante: ${trim.coolantSpec} (${trim.coolantLiters} L)`,
    `Presión de llantas: ${trim.tirePressurePsi}`,
    `Batería ref.: ${trim.batterySpec}`,
    '',
    '5. ESTADO OBD-II Y FALLAS',
    `RPM: ${rpm !== null ? `${Math.round(rpm)} rpm` : '—'} | Temp: ${coolant !== null ? `${Math.round(coolant)} °C` : '—'} | Voltaje: ${voltage !== null ? `${voltage.toFixed(2)} V` : '—'}`,
    `MAF: ${maf !== null ? `${maf.toFixed(2)} g/s` : '—'} | STFT: ${stft !== null ? `${stft}%` : '—'} | LTFT: ${ltft !== null ? `${ltft}%` : '—'}`,
    `Fallas activas (03): ${activeDtcs.length > 0 ? activeDtcs.map((d) => d.code).join(', ') : 'Ninguna'}`,
    `Fallas pendientes (07): ${pendingDtcs.length > 0 ? pendingDtcs.map((d) => d.code).join(', ') : 'Ninguna'}`,
    `Fallas permanentes (0A): ${permanentDtcs.length > 0 ? permanentDtcs.map((d) => d.code).join(', ') : 'Ninguna'}`,
    '',
    'Nota: Capacidades de tanque, aceite y refacciones son datos de referencia.',
    'Confirmar siempre con el manual del propietario según año exacto.',
  ].filter((l): l is string => l !== null);

  return lines.join('\n');
}

/**
 * Descarga el resumen como archivo `.txt` en Web o abre la hoja nativa para compartir en iOS/Android.
 */
export async function downloadOrShareSummaryText(
  filename: string,
  text: string
): Promise<'downloaded' | 'shared' | 'error'> {
  if (isWebRuntime()) {
    try {
      const doc = (globalThis as { document?: Document }).document;
      const BlobCtor = (globalThis as { Blob?: typeof Blob }).Blob;
      const urlApi = (globalThis as { URL?: typeof URL }).URL;
      if (!doc || !BlobCtor || !urlApi?.createObjectURL) {
        return 'error';
      }
      const blob = new BlobCtor([text], { type: 'text/plain;charset=utf-8' });
      const url = urlApi.createObjectURL(blob);
      const a = doc.createElement('a');
      a.href = url;
      a.download = filename;
      doc.body.appendChild(a);
      a.click();
      doc.body.removeChild(a);
      setTimeout(() => urlApi.revokeObjectURL(url), 1000);
      return 'downloaded';
    } catch {
      return 'error';
    }
  }

  try {
    const rn = await import('react-native');
    await rn.Share.share({ message: text, title: filename });
    return 'shared';
  } catch {
    return 'error';
  }
}

export async function copySummaryText(text: string): Promise<boolean> {
  try {
    const nav = (
      globalThis as { navigator?: { clipboard?: { writeText: (s: string) => Promise<void> } } }
    ).navigator;
    if (nav?.clipboard?.writeText) {
      await nav.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback a Share nativo
  }
  if (!isWebRuntime()) {
    try {
      const rn = await import('react-native');
      await rn.Share.share({ message: text });
      return true;
    } catch {
      return false;
    }
  }
  return false;
}
