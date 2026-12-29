/**
 * Tipos de dominio compartidos para OBDSystem (Fase 1 - MVP).
 */

export type PidCode =
  | '010C' // Engine RPM
  | '0105' // Engine Coolant Temperature
  | '010D' // Vehicle Speed
  | '0106' // Short Term Fuel Trim - Bank 1
  | '0107' // Long Term Fuel Trim - Bank 1
  | '0108' // Short Term Fuel Trim - Bank 2
  | '0109' // Long Term Fuel Trim - Bank 2
  | '010B' // Intake Manifold Absolute Pressure (MAP)
  | '010E' // Timing Advance
  | '0110' // MAF Air Flow Rate
  | '0142' // Control Module Voltage
  | '0104' // Calculated Engine Load
  | '010F' // Intake Air Temperature
  | '0111' // Throttle Position
  | '011F' // Run Time Since Engine Start
  | '0121' // Distance Traveled with MIL On
  | '012F' // Fuel Tank Level Input
  | '0131' // Distance Traveled Since Codes Cleared
  | '0133' // Barometric Pressure
  | '0146'; // Ambient Air Temperature

export type SensorCategory =
  | 'motor'
  | 'combustible'
  | 'aire'
  | 'temperatura'
  | 'electrico'
  | 'diagnostico';

export interface SensorStat {
  min: number;
  max: number;
  sum: number;
  avg: number;
  count: number;
  last: number;
}

export interface DecodedPidReading {
  pid: PidCode;
  label: string;
  value: number;
  unit: string;
  rawHex: string;
  timestamp: number;
}

export interface LiveTelemetrySnapshot {
  rpm: number | null;
  coolantTempC: number | null;
  speedKmh: number | null;
  shortTermFuelTrimPct: number | null;
  longTermFuelTrimPct: number | null;
  mafGramsPerSec: number | null;
  controlModuleVoltageV: number | null;
  engineLoadPct?: number | null;
  intakeAirTempC?: number | null;
  throttlePositionPct?: number | null;
  /** Variación pico-a-pico o desviación de RPM detectada entre muestras (útil para misfire/ralentí inestable) */
  rpmInstability?: number | null;
  capturedAt: number;
}

export type DtcStatus = 'active' | 'pending' | 'permanent';

export interface DtcRecord {
  code: string;
  status: DtcStatus;
  rawHex: string;
}

export type VehicleZone =
  | 'admision'
  | 'encendido'
  | 'distribucion_vvt'
  | 'combustible'
  | 'escape_o2'
  | 'enfriamiento'
  | 'electrico';

export const VEHICLE_ZONE_LABELS: Record<VehicleZone, string> = {
  admision: 'Admisión y Flujo de Aire',
  encendido: 'Sistema de Encendido',
  distribucion_vvt: 'Distribución y Sincronización VVT',
  combustible: 'Inyección y Combustible',
  escape_o2: 'Escape y Sensores O2 / Catalizador',
  enfriamiento: 'Sistema de Enfriamiento',
  electrico: 'Sistema Eléctrico y Carga',
};

export type UrgencyLevel = 'verde' | 'amarillo' | 'rojo';

export type SimulatorScenarioId =
  | 'healthy_idle'
  | 'lean_maf_dirty'
  | 'misfire_vvt_sync';

export interface SimulatorScenarioMetadata {
  id: SimulatorScenarioId;
  code: 'A' | 'B' | 'C';
  title: string;
  subtitle: string;
  vin: string;
}

export type ReadinessMonitorStatus = 'ready' | 'not_ready' | 'not_supported';

export interface ReadinessMonitor {
  id: string;
  label: string;
  status: ReadinessMonitorStatus;
  continuous: boolean;
}

export interface ReadinessReport {
  milOn: boolean;
  dtcCount: number;
  ignitionType: 'spark' | 'compression';
  monitors: ReadinessMonitor[];
  readyCount: number;
  incompleteCount: number;
  /** true cuando MIL está apagado y todos los monitores soportados están listos */
  smogReady: boolean;
}

export interface FreezeFrameSnapshot {
  /** Código DTC que disparó el cuadro congelado (PID 0202) */
  dtcCode: string;
  rpm: number | null;
  coolantTempC: number | null;
  speedKmh: number | null;
  engineLoadPct: number | null;
  shortTermFuelTrimPct: number | null;
  longTermFuelTrimPct: number | null;
  mafGramsPerSec: number | null;
}
