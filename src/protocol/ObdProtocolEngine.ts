import type {
  DecodedPidReading,
  DtcRecord,
  DtcStatus,
  FreezeFrameSnapshot,
  LiveTelemetrySnapshot,
  PidCode,
  ReadinessMonitor,
  ReadinessReport,
  SensorCategory,
} from '../types/obd';
import type { ObdTransport } from '../transport/ObdTransport';

export type ObdProtocolErrorCode =
  | 'INIT_FAILED'
  | 'NO_DATA'
  | 'UNABLE_TO_CONNECT'
  | 'BUS_ERROR'
  | 'ECU_NEGATIVE_RESPONSE'
  | 'PARSE_ERROR'
  | 'UNSUPPORTED_PID';

export class ObdProtocolError extends Error {
  public readonly code: ObdProtocolErrorCode;
  public readonly command?: string;
  public readonly rawResponse?: string;

  constructor(
    code: ObdProtocolErrorCode,
    message: string,
    options?: { command?: string; rawResponse?: string }
  ) {
    super(message);
    this.name = 'ObdProtocolError';
    this.code = code;
    this.command = options?.command;
    this.rawResponse = options?.rawResponse;
  }
}

export interface ObdInitResult {
  adapterVersion: string;
  protocolDescription: string;
  ecuConnected: boolean;
  commandsExecuted: readonly string[];
}

export interface PidDefinition {
  pid: PidCode;
  label: string;
  unit: string;
  category: SensorCategory;
  normalHint?: string;
  expectedMin?: number;
  expectedMax?: number;
  expectedDataBytes: number;
  decode: (bytes: readonly number[]) => number;
}

/**
 * Registro de PIDs estándar SAE J1979 (Modo 01) con sus fórmulas exactas de decodificación.
 */
export const STANDARD_PID_REGISTRY: Record<PidCode, PidDefinition> = {
  '010C': {
    pid: '010C',
    label: 'RPM del motor',
    unit: 'rpm',
    category: 'motor',
    normalHint: 'Ralentí: 600–950 rpm',
    expectedMin: 550,
    expectedMax: 5500,
    expectedDataBytes: 2,
    decode: (b) => roundTo(((b[0]! * 256) + b[1]!) / 4, 1),
  },
  '0105': {
    pid: '0105',
    label: 'Temperatura de refrigerante',
    unit: '°C',
    category: 'temperatura',
    normalHint: 'Óptimo: 85–102 °C',
    expectedMin: 70,
    expectedMax: 105,
    expectedDataBytes: 1,
    decode: (b) => b[0]! - 40,
  },
  '010D': {
    pid: '010D',
    label: 'Velocidad del vehículo',
    unit: 'km/h',
    category: 'motor',
    normalHint: 'Sensor VSS',
    expectedMin: 0,
    expectedMax: 180,
    expectedDataBytes: 1,
    decode: (b) => b[0]!,
  },
  '0106': {
    pid: '0106',
    label: 'Ajuste combustible corto plazo (STFT B1)',
    unit: '%',
    category: 'combustible',
    normalHint: 'Normal: -10% a +10%',
    expectedMin: -10,
    expectedMax: 10,
    expectedDataBytes: 1,
    decode: (b) => roundTo(((b[0]! - 128) * 100) / 128, 2),
  },
  '0107': {
    pid: '0107',
    label: 'Ajuste combustible largo plazo (LTFT B1)',
    unit: '%',
    category: 'combustible',
    normalHint: 'Normal: -10% a +10%',
    expectedMin: -10,
    expectedMax: 10,
    expectedDataBytes: 1,
    decode: (b) => roundTo(((b[0]! - 128) * 100) / 128, 2),
  },
  '0108': {
    pid: '0108',
    label: 'Ajuste combustible corto plazo (STFT B2)',
    unit: '%',
    category: 'combustible',
    normalHint: 'Motores V6/V8: -10% a +10%',
    expectedMin: -10,
    expectedMax: 10,
    expectedDataBytes: 1,
    decode: (b) => roundTo(((b[0]! - 128) * 100) / 128, 2),
  },
  '0109': {
    pid: '0109',
    label: 'Ajuste combustible largo plazo (LTFT B2)',
    unit: '%',
    category: 'combustible',
    normalHint: 'Motores V6/V8: -10% a +10%',
    expectedMin: -10,
    expectedMax: 10,
    expectedDataBytes: 1,
    decode: (b) => roundTo(((b[0]! - 128) * 100) / 128, 2),
  },
  '010B': {
    pid: '010B',
    label: 'Presión múltiple de admisión (MAP)',
    unit: 'kPa',
    category: 'aire',
    normalHint: 'Ralentí: 25–45 kPa',
    expectedMin: 20,
    expectedMax: 105,
    expectedDataBytes: 1,
    decode: (b) => b[0]!,
  },
  '010E': {
    pid: '010E',
    label: 'Avance de encendido',
    unit: '°',
    category: 'motor',
    normalHint: 'Ralentí típico: 5° a 20°',
    expectedMin: -10,
    expectedMax: 45,
    expectedDataBytes: 1,
    decode: (b) => roundTo(b[0]! / 2 - 64, 1),
  },
  '0110': {
    pid: '0110',
    label: 'Flujo de aire masivo (MAF)',
    unit: 'g/s',
    category: 'aire',
    normalHint: 'Ralentí típico: 2.2–4.5 g/s',
    expectedMin: 1.8,
    expectedMax: 120,
    expectedDataBytes: 2,
    decode: (b) => roundTo(((b[0]! * 256) + b[1]!) / 100, 2),
  },
  '0142': {
    pid: '0142',
    label: 'Voltaje del módulo de control',
    unit: 'V',
    category: 'electrico',
    normalHint: 'Encendido: 13.5–14.6 V',
    expectedMin: 12.2,
    expectedMax: 15.0,
    expectedDataBytes: 2,
    decode: (b) => roundTo(((b[0]! * 256) + b[1]!) / 1000, 2),
  },
  '0104': {
    pid: '0104',
    label: 'Carga calculada del motor',
    unit: '%',
    category: 'motor',
    normalHint: 'Ralentí: 15–35%',
    expectedMin: 10,
    expectedMax: 95,
    expectedDataBytes: 1,
    decode: (b) => roundTo((b[0]! * 100) / 255, 1),
  },
  '010F': {
    pid: '010F',
    label: 'Temperatura aire admisión (IAT)',
    unit: '°C',
    category: 'temperatura',
    normalHint: 'Cerca de temp. ambiente',
    expectedMin: -10,
    expectedMax: 70,
    expectedDataBytes: 1,
    decode: (b) => b[0]! - 40,
  },
  '0111': {
    pid: '0111',
    label: 'Posición de mariposa (TPS)',
    unit: '%',
    category: 'aire',
    normalHint: 'Ralentí: 10–20%',
    expectedMin: 0,
    expectedMax: 100,
    expectedDataBytes: 1,
    decode: (b) => roundTo((b[0]! * 100) / 255, 1),
  },
  '011F': {
    pid: '011F',
    label: 'Tiempo encendido del motor',
    unit: 's',
    category: 'diagnostico',
    normalHint: 'Desde el último arranque',
    expectedDataBytes: 2,
    decode: (b) => (b[0]! * 256) + b[1]!,
  },
  '0121': {
    pid: '0121',
    label: 'Distancia con Check Engine activo',
    unit: 'km',
    category: 'diagnostico',
    normalHint: '0 km cuando MIL está apagado',
    expectedMax: 0,
    expectedDataBytes: 2,
    decode: (b) => (b[0]! * 256) + b[1]!,
  },
  '012F': {
    pid: '012F',
    label: 'Nivel de tanque de combustible',
    unit: '%',
    category: 'combustible',
    normalHint: 'Porcentaje reportado por flotador',
    expectedMin: 10,
    expectedMax: 100,
    expectedDataBytes: 1,
    decode: (b) => roundTo((b[0]! * 100) / 255, 1),
  },
  '0131': {
    pid: '0131',
    label: 'Distancia desde último borrado',
    unit: 'km',
    category: 'diagnostico',
    normalHint: 'Aumenta tras reiniciar códigos (04)',
    expectedDataBytes: 2,
    decode: (b) => (b[0]! * 256) + b[1]!,
  },
  '0133': {
    pid: '0133',
    label: 'Presión barométrica',
    unit: 'kPa',
    category: 'aire',
    normalHint: 'Nivel del mar: ~101 kPa',
    expectedMin: 65,
    expectedMax: 106,
    expectedDataBytes: 1,
    decode: (b) => b[0]!,
  },
  '0146': {
    pid: '0146',
    label: 'Temperatura ambiente exterior',
    unit: '°C',
    category: 'temperatura',
    normalHint: 'Sensor exterior del vehículo',
    expectedMin: -20,
    expectedMax: 55,
    expectedDataBytes: 1,
    decode: (b) => b[0]! - 40,
  },
};

export const ALL_STANDARD_PIDS: readonly PidCode[] = Object.keys(
  STANDARD_PID_REGISTRY
) as PidCode[];

const ELM_INIT_SEQUENCE = ['ATZ', 'ATE0', 'ATL0', 'ATS0', 'ATSP0'] as const;

const ELM_ERROR_PATTERNS: ReadonlyArray<{ pattern: RegExp; code: ObdProtocolErrorCode }> = [
  { pattern: /UNABLE TO CONNECT/i, code: 'UNABLE_TO_CONNECT' },
  { pattern: /NO DATA/i, code: 'NO_DATA' },
  { pattern: /BUS ERROR|CAN ERROR|FB ERROR|DATA ERROR|STOPPED|BUFFER FULL/i, code: 'BUS_ERROR' },
];

const DTC_PREFIX_TABLE = ['P', 'C', 'B', 'U'] as const;

interface ParsedFrameResult {
  bytes: number[];
  isIsoTpMultiFrame: boolean;
}

/**
 * Motor de Protocolo ELM327 / OBD-II (`ObdProtocolEngine`).
 *
 * Responsabilidades:
 * 1. Secuencia de inicialización del adaptador ELM327 (`ATZ`, `ATE0`, `ATL0`, `ATS0`, `ATSP0`).
 * 2. Decodificación hexadecimal de PIDs estándar SAE J1979 a unidades reales.
 * 3. Lectura de VIN multi-trama ISO-TP (`0902`).
 * 4. Lectura de DTCs activos (`03`) y pendientes (`07`) bajo norma SAE J2012.
 * 5. Borrado de códigos de falla y reinicio de luz MIL (`04`).
 */
export class ObdProtocolEngine {
  private readonly transport: ObdTransport;
  private initialized = false;
  private adapterVersion = 'Desconocido';
  private protocolDescription = 'AUTO';

  constructor(transport: ObdTransport) {
    this.transport = transport;
  }

  public isInitialized(): boolean {
    return this.initialized;
  }

  public getAdapterInfo(): { adapterVersion: string; protocolDescription: string } {
    return {
      adapterVersion: this.adapterVersion,
      protocolDescription: this.protocolDescription,
    };
  }

  /**
   * Ejecuta la secuencia estándar de inicialización ELM327 y verifica enlace con la ECU.
   */
  public async initialize(): Promise<ObdInitResult> {
    if (!this.transport.isConnected()) {
      await this.transport.connect();
    }

    const executed: string[] = [];

    // 1. ATZ - Reinicio del chip ELM327 (algunos clones WiFi_OBDII v1.5 tardan o no devuelven '>' tras ATZ)
    let atzRaw = '';
    try {
      atzRaw = await this.transport.sendCommand('ATZ', 6000);
      executed.push('ATZ');
    } catch {
      // Fallback: si ATZ hizo timeout, intentar ATI (no reinicia el chip)
      try {
        atzRaw = await this.transport.sendCommand('ATI', 3500);
        executed.push('ATI');
      } catch {
        atzRaw = 'ELM327';
      }
    }
    const versionMatch = atzRaw.match(/ELM\s*327[^\r\n]*/i);
    this.adapterVersion = versionMatch ? versionMatch[0].trim() : atzRaw.trim() || 'ELM327';

    // 2. ATE0, ATL0, ATS0, ATSP0 - Configuración óptima del enlace serial.
    // Los clones económicos v1.5 pueden responder '?' a ATS0/ATL0/ATH0; igual que Car Scanner,
    // no abortamos la conexión si un ajuste opcional no está soportado.
    for (const cmd of ELM_INIT_SEQUENCE.slice(1)) {
      try {
        const resp = await this.transport.sendCommand(cmd, 3000);
        executed.push(cmd);
        if (/\?/.test(resp) && cmd === 'ATE0') {
          // Continuar de todos modos; solo registramos que ATE0 no fue soportado
        }
      } catch {
        // Tolerar timeout en comandos AT opcionales en clones lentos
      }
    }

    // 3. Desactiva cabeceras CAN explícitas (ATH0) si el adaptador lo soporta
    try {
      await this.transport.sendCommand('ATH0', 2500);
      executed.push('ATH0');
    } catch {
      // No fatal si un adaptador antiguo no soporta ATH0
    }

    // 4. Handshake con la ECU del vehículo mediante PID 0100 (dispara auto-detección de protocolo)
    let ecuConnected = false;
    try {
      const probeRaw = await this.transport.sendCommand('0100', 8000);
      executed.push('0100');
      const frame = ObdProtocolEngine.extractHexBytes(probeRaw, '0100');
      ecuConnected = frame.bytes.length >= 6 && frame.bytes[0] === 0x41 && frame.bytes[1] === 0x00;
    } catch {
      ecuConnected = false;
    }

    // 5. Consulta protocolo detectado (ATDP)
    try {
      const dpRaw = await this.transport.sendCommand('ATDP', 2000);
      executed.push('ATDP');
      const cleanDp = dpRaw.replace(/[\r\n]+/g, ' ').trim();
      if (cleanDp && !cleanDp.includes('?')) {
        this.protocolDescription = cleanDp;
      }
    } catch {
      // Mantiene valor por defecto
    }

    this.initialized = true;

    return {
      adapterVersion: this.adapterVersion,
      protocolDescription: this.protocolDescription,
      ecuConnected,
      commandsExecuted: executed,
    };
  }

  /**
   * Lee los monitores de verificación de emisiones I/M Readiness (PID 0101).
   * Devuelve `null` si la ECU no lo soporta (`NO_DATA`).
   */
  public async readReadinessStatus(): Promise<ReadinessReport | null> {
    try {
      const raw = await this.transport.sendCommand('0101');
      return ObdProtocolEngine.decodeReadinessResponse(raw);
    } catch (err) {
      if (err instanceof ObdProtocolError && err.code === 'NO_DATA') {
        return null;
      }
      return null;
    }
  }

  /**
   * Lee el Cuadro Congelado (Mode 02 / Freeze Frame) capturado por la ECU
   * cuando se encendió el último código de falla.
   */
  public async readFreezeFrame(): Promise<FreezeFrameSnapshot | null> {
    try {
      const rawDtc = await this.transport.sendCommand('0202');
      ObdProtocolEngine.assertNoElmError(rawDtc, '0202');
      const { bytes } = ObdProtocolEngine.extractHexBytes(rawDtc, '0202');
      const idx = findServicePidHeader(bytes, 0x42, 0x02);
      if (idx === -1 || bytes.length < idx + 4) return null;
      const b0 = bytes[idx + 2]!;
      const b1 = bytes[idx + 3]!;
      if (b0 === 0 && b1 === 0) return null;

      const dtcCode = ObdProtocolEngine.decodeDtcPair(b0, b1);

      const safeMode02 = async (
        pidByte: number,
        pidHex: string,
        expectedBytes: number,
        decode: (data: readonly number[]) => number
      ): Promise<number | null> => {
        try {
          const cmd = `02${pidHex}`;
          const raw = await this.transport.sendCommand(cmd);
          ObdProtocolEngine.assertNoElmError(raw, cmd);
          const parsed = ObdProtocolEngine.extractHexBytes(raw, cmd);
          const headerIdx = findServicePidHeader(parsed.bytes, 0x42, pidByte);
          if (headerIdx === -1) return null;
          const data = parsed.bytes.slice(headerIdx + 2, headerIdx + 2 + expectedBytes);
          if (data.length < expectedBytes) return null;
          return decode(data);
        } catch {
          return null;
        }
      };

      const rpm = await safeMode02(0x0c, '0C', 2, (b) => roundTo((b[0]! * 256 + b[1]!) / 4, 1));
      const coolantTempC = await safeMode02(0x05, '05', 1, (b) => b[0]! - 40);
      const speedKmh = await safeMode02(0x0d, '0D', 1, (b) => b[0]!);
      const engineLoadPct = await safeMode02(0x04, '04', 1, (b) =>
        roundTo((b[0]! * 100) / 255, 1)
      );
      const shortTermFuelTrimPct = await safeMode02(0x06, '06', 1, (b) =>
        roundTo(((b[0]! - 128) * 100) / 128, 2)
      );
      const longTermFuelTrimPct = await safeMode02(0x07, '07', 1, (b) =>
        roundTo(((b[0]! - 128) * 100) / 128, 2)
      );
      const mafGramsPerSec = await safeMode02(0x10, '10', 2, (b) =>
        roundTo((b[0]! * 256 + b[1]!) / 100, 2)
      );

      return {
        dtcCode,
        rpm,
        coolantTempC,
        speedKmh,
        engineLoadPct,
        shortTermFuelTrimPct,
        longTermFuelTrimPct,
        mafGramsPerSec,
      };
    } catch {
      return null;
    }
  }

  /**
   * Decodifica la respuesta hexadecimal de PID 0101 (`41 01 A B C D`) según SAE J1979.
   */
  public static decodeReadinessResponse(rawResponse: string): ReadinessReport {
    ObdProtocolEngine.assertNoElmError(rawResponse, '0101');
    const { bytes: allBytes } = ObdProtocolEngine.extractHexBytes(rawResponse, '0101');
    const headerIdx = findServicePidHeader(allBytes, 0x41, 0x01);
    const bytes = headerIdx >= 0 ? allBytes.slice(headerIdx + 2, headerIdx + 6) : [];
    if (bytes.length < 4) {
      throw new ObdProtocolError(
        'PARSE_ERROR',
        `Respuesta 0101 incompleta (${bytes.length} bytes de 4 esperados).`,
        { command: '0101', rawResponse }
      );
    }

    const byteA = bytes[0]!;
    const byteB = bytes[1]!;
    const byteC = bytes[2]!;
    const byteD = bytes[3]!;

    const milOn = (byteA & 0x80) !== 0;
    const dtcCount = byteA & 0x7f;
    const ignitionType: 'spark' | 'compression' = (byteB & 0x08) !== 0 ? 'compression' : 'spark';

    const buildMonitor = (
      id: string,
      label: string,
      supported: boolean,
      incomplete: boolean,
      continuous: boolean
    ): ReadinessMonitor => ({
      id,
      label,
      continuous,
      status: !supported ? 'not_supported' : incomplete ? 'not_ready' : 'ready',
    });

    const monitors: ReadinessMonitor[] = [
      buildMonitor('misfire', 'Fallas de encendido', (byteB & 0x01) !== 0, (byteB & 0x10) !== 0, true),
      buildMonitor('fuel', 'Sistema de combustible', (byteB & 0x02) !== 0, (byteB & 0x20) !== 0, true),
      buildMonitor('components', 'Componentes integrales', (byteB & 0x04) !== 0, (byteB & 0x40) !== 0, true),
    ];

    if (ignitionType === 'spark') {
      monitors.push(
        buildMonitor('catalyst', 'Catalizador', (byteC & 0x01) !== 0, (byteD & 0x01) !== 0, false),
        buildMonitor('heated_cat', 'Catalizador calefactado', (byteC & 0x02) !== 0, (byteD & 0x02) !== 0, false),
        buildMonitor('evap', 'Sistema EVAP', (byteC & 0x04) !== 0, (byteD & 0x04) !== 0, false),
        buildMonitor('sec_air', 'Aire secundario', (byteC & 0x08) !== 0, (byteD & 0x08) !== 0, false),
        buildMonitor('o2_sensor', 'Sensor de O2', (byteC & 0x20) !== 0, (byteD & 0x20) !== 0, false),
        buildMonitor('o2_heater', 'Calentador O2', (byteC & 0x40) !== 0, (byteD & 0x40) !== 0, false),
        buildMonitor('egr_vvt', 'EGR / VVT', (byteC & 0x80) !== 0, (byteD & 0x80) !== 0, false)
      );
    } else {
      monitors.push(
        buildMonitor('nmhc_cat', 'Catalizador NMHC', (byteC & 0x01) !== 0, (byteD & 0x01) !== 0, false),
        buildMonitor('nox_scr', 'NOx / SCR', (byteC & 0x02) !== 0, (byteD & 0x02) !== 0, false),
        buildMonitor('boost', 'Presión de turbo', (byteC & 0x08) !== 0, (byteD & 0x08) !== 0, false),
        buildMonitor('exhaust_gas', 'Sensor gases escape', (byteC & 0x20) !== 0, (byteD & 0x20) !== 0, false),
        buildMonitor('pm_filter', 'Filtro partículas (DPF)', (byteC & 0x40) !== 0, (byteD & 0x40) !== 0, false),
        buildMonitor('egr_vvt', 'EGR / VVT', (byteC & 0x80) !== 0, (byteD & 0x80) !== 0, false)
      );
    }

    const supported = monitors.filter((m) => m.status !== 'not_supported');
    const readyCount = supported.filter((m) => m.status === 'ready').length;
    const incompleteCount = supported.filter((m) => m.status === 'not_ready').length;

    return {
      milOn,
      dtcCount,
      ignitionType,
      monitors,
      readyCount,
      incompleteCount,
      smogReady: !milOn && incompleteCount === 0,
    };
  }

  /**
   * Lee y decodifica un PID estándar del Modo 01 a su unidad física real.
   */
  public async readPid(pid: PidCode): Promise<DecodedPidReading> {
    const def = STANDARD_PID_REGISTRY[pid];
    if (!def) {
      throw new ObdProtocolError('UNSUPPORTED_PID', `PID no registrado: ${pid}`, { command: pid });
    }

    const raw = await this.transport.sendCommand(pid);
    return ObdProtocolEngine.decodePidResponse(pid, raw);
  }

  /**
   * Captura una instantánea completa de los sensores críticos en vivo.
   * Si un sensor opcional no está soportado por el vehículo (`NO DATA`),
   * devuelve `null` en ese campo sin abortar el resto de lecturas.
   */
  public async readLiveTelemetrySnapshot(options?: {
    measureRpmInstability?: boolean;
  }): Promise<LiveTelemetrySnapshot> {
    const safeRead = async (pid: PidCode): Promise<number | null> => {
      try {
        const reading = await this.readPid(pid);
        return reading.value;
      } catch (err) {
        if (err instanceof ObdProtocolError && err.code === 'NO_DATA') {
          return null;
        }
        throw err;
      }
    };

    const rpmFirst = await safeRead('010C');
    const coolantTempC = await safeRead('0105');
    const speedKmh = await safeRead('010D');
    const shortTermFuelTrimPct = await safeRead('0106');
    const longTermFuelTrimPct = await safeRead('0107');
    const mafGramsPerSec = await safeRead('0110');
    let controlModuleVoltageV = await safeRead('0142');
    const engineLoadPct = await safeRead('0104');
    const intakeAirTempC = await safeRead('010F');
    const throttlePositionPct = await safeRead('0111');

    // Fallback inteligente a comando AT `ATRV` si la ECU no implementa el PID 0142
    if (controlModuleVoltageV === null) {
      controlModuleVoltageV = await this.readAdapterBatteryVoltage();
    }

    let rpmInstability: number | null = null;
    if (options?.measureRpmInstability && rpmFirst !== null) {
      const samples: number[] = [rpmFirst];
      for (let i = 0; i < 3; i += 1) {
        const nextRpm = await safeRead('010C');
        if (nextRpm !== null) samples.push(nextRpm);
      }
      if (samples.length >= 2) {
        rpmInstability = roundTo(Math.max(...samples) - Math.min(...samples), 1);
      }
    }

    return {
      rpm: rpmFirst,
      coolantTempC,
      speedKmh,
      shortTermFuelTrimPct,
      longTermFuelTrimPct,
      mafGramsPerSec,
      controlModuleVoltageV,
      engineLoadPct,
      intakeAirTempC,
      throttlePositionPct,
      rpmInstability,
      capturedAt: Date.now(),
    };
  }

  /**
   * Lee TODOS los sensores estándar registrados (`STANDARD_PID_REGISTRY`),
   * omitiendo con seguridad aquellos no soportados por la ECU del vehículo.
   */
  public async readAllSensors(): Promise<{
    readings: DecodedPidReading[];
    unsupportedPids: PidCode[];
  }> {
    const readings: DecodedPidReading[] = [];
    const unsupportedPids: PidCode[] = [];

    for (const pid of ALL_STANDARD_PIDS) {
      try {
        const reading = await this.readPid(pid);
        readings.push(reading);
      } catch (err) {
        if (
          err instanceof ObdProtocolError &&
          (err.code === 'NO_DATA' ||
            err.code === 'PARSE_ERROR' ||
            err.code === 'UNSUPPORTED_PID')
        ) {
          if (pid === '0142') {
            const fallbackV = await this.readAdapterBatteryVoltage();
            if (fallbackV !== null) {
              readings.push({
                pid: '0142',
                label: STANDARD_PID_REGISTRY['0142'].label,
                value: fallbackV,
                unit: 'V',
                rawHex: 'ATRV',
                timestamp: Date.now(),
              });
              continue;
            }
          }
          unsupportedPids.push(pid);
          continue;
        }
        unsupportedPids.push(pid);
      }
    }

    return { readings, unsupportedPids };
  }

  /**
   * Lee el Número de Identificación Vehicular (VIN de 17 caracteres) mediante Modo `0902`.
   */
  public async readVin(): Promise<string | null> {
    try {
      const raw = await this.transport.sendCommand('0902', 5000);
      return ObdProtocolEngine.parseVinResponse(raw);
    } catch (err) {
      if (err instanceof ObdProtocolError && err.code === 'NO_DATA') {
        return null;
      }
      throw err;
    }
  }

  /**
   * Lee códigos de falla activos / confirmados (Modo `03`).
   */
  public async readActiveDtcs(): Promise<DtcRecord[]> {
    return this.readDtcsByMode('03', 0x43, 'active');
  }

  /**
   * Lee códigos de falla pendientes / en observación (Modo `07`).
   */
  public async readPendingDtcs(): Promise<DtcRecord[]> {
    return this.readDtcsByMode('07', 0x47, 'pending');
  }

  /**
   * Lee códigos de falla permanentes (Modo `0A`, vehículos OBD-II 2010+).
   * Si la ECU no soporta Modo 0A devuelve `[]` sin interrumpir el escaneo.
   */
  public async readPermanentDtcs(): Promise<DtcRecord[]> {
    try {
      return await this.readDtcsByMode('0A', 0x4a, 'permanent');
    } catch {
      return [];
    }
  }

  /**
   * Lee códigos activos (`03`), pendientes (`07`) y permanentes (`0A`) en una sola llamada.
   */
  public async readAllDtcs(): Promise<{
    active: DtcRecord[];
    pending: DtcRecord[];
    permanent: DtcRecord[];
  }> {
    const active = await this.readActiveDtcs();
    const pending = await this.readPendingDtcs();
    const permanent = await this.readPermanentDtcs();
    return { active, pending, permanent };
  }

  /**
   * Envía el comando Modo `04` para borrar DTCs almacenados y apagar la luz Check Engine (MIL).
   */
  public async clearDtcs(): Promise<boolean> {
    const raw = await this.transport.sendCommand('04', 5000);
    ObdProtocolEngine.assertNoElmError(raw, '04');

    const { bytes } = ObdProtocolEngine.extractHexBytes(raw, '04');
    // Respuesta negativa UDS/OBD (7F 04 <NRC>)
    if (bytes[0] === 0x7f && bytes[1] === 0x04) {
      throw new ObdProtocolError(
        'ECU_NEGATIVE_RESPONSE',
        `La ECU rechazó el borrado de DTCs (NRC 0x${(bytes[2] ?? 0).toString(16).toUpperCase()}). Asegúrate de que el switch esté en ON con el motor apagado o en ralentí estable.`,
        { command: '04', rawResponse: raw }
      );
    }

    if (bytes.includes(0x44)) {
      return true;
    }

    throw new ObdProtocolError(
      'PARSE_ERROR',
      `Respuesta inesperada al comando de borrado 04: "${raw}"`,
      { command: '04', rawResponse: raw }
    );
  }

  /** Fallback vía comando AT `ATRV` para leer voltaje directamente desde el pin 16 OBD-II */
  public async readAdapterBatteryVoltage(): Promise<number | null> {
    try {
      const raw = await this.transport.sendCommand('ATRV', 2000);
      const match = raw.match(/(\d+(?:\.\d+)?)\s*V/i);
      return match?.[1] ? roundTo(parseFloat(match[1]), 2) : null;
    } catch {
      return null;
    }
  }

  private async readDtcsByMode(
    command: '03' | '07' | '0A',
    expectedHeaderByte: 0x43 | 0x47 | 0x4a,
    status: DtcStatus
  ): Promise<DtcRecord[]> {
    try {
      const raw = await this.transport.sendCommand(command, 5000);
      return ObdProtocolEngine.parseDtcResponse(raw, expectedHeaderByte, status);
    } catch (err) {
      if (err instanceof ObdProtocolError && err.code === 'NO_DATA') {
        return [];
      }
      throw err;
    }
  }

  // ============================================================================
  // PARSERS PUROS Y ESTÁTICOS (fáciles de testear sin hardware)
  // ============================================================================

  /**
   * Decodifica una respuesta hexadecimal cruda del Modo 01 para un PID específico.
   */
  public static decodePidResponse(pid: PidCode, rawResponse: string): DecodedPidReading {
    const def = STANDARD_PID_REGISTRY[pid];
    if (!def) {
      throw new ObdProtocolError('UNSUPPORTED_PID', `PID desconocido: ${pid}`, {
        command: pid,
        rawResponse,
      });
    }

    ObdProtocolEngine.assertNoElmError(rawResponse, pid);
    const { bytes } = ObdProtocolEngine.extractHexBytes(rawResponse, pid);

    const expectedPidByte = parseInt(pid.slice(2, 4), 16);
    const headerIndex = findServicePidHeader(bytes, 0x41, expectedPidByte);

    if (headerIndex === -1) {
      throw new ObdProtocolError(
        'PARSE_ERROR',
        `No se encontró la cabecera 41 ${pid.slice(2, 4)} en la respuesta "${rawResponse}".`,
        { command: pid, rawResponse }
      );
    }

    const dataStart = headerIndex + 2;
    const dataBytes = bytes.slice(dataStart, dataStart + def.expectedDataBytes);

    if (dataBytes.length < def.expectedDataBytes) {
      throw new ObdProtocolError(
        'PARSE_ERROR',
        `Bytes insuficientes para PID ${pid}: se esperaban ${def.expectedDataBytes}, llegaron ${dataBytes.length}.`,
        { command: pid, rawResponse }
      );
    }

    const value = def.decode(dataBytes);
    return {
      pid,
      label: def.label,
      value,
      unit: def.unit,
      rawHex: bytesToHex(bytes),
      timestamp: Date.now(),
    };
  }

  /**
   * Decodifica respuestas de DTCs (Modo `03` -> cabecera `0x43`, Modo `07` -> cabecera `0x47`).
   * Soporta tanto formato CAN ISO 15765-4 (con byte de conteo y multi-trama ISO-TP)
   * como formato legado ISO 9141 / KWP2000 / J1850 (tramas de 6 bytes sin byte de conteo).
   */
  public static parseDtcResponse(
    rawResponse: string,
    expectedHeaderByte: 0x43 | 0x47 | 0x4a,
    status: DtcStatus
  ): DtcRecord[] {
    const cmd = expectedHeaderByte === 0x43 ? '03' : expectedHeaderByte === 0x47 ? '07' : '0A';
    ObdProtocolEngine.assertNoElmError(rawResponse, cmd);

    const parsed = ObdProtocolEngine.extractHexBytes(rawResponse, cmd);
    const headerIdx = parsed.bytes.indexOf(expectedHeaderByte);

    if (headerIdx === -1) {
      throw new ObdProtocolError(
        'PARSE_ERROR',
        `Cabecera 0x${expectedHeaderByte.toString(16).toUpperCase()} no encontrada en "${rawResponse}".`,
        { command: cmd, rawResponse }
      );
    }

    const payload = parsed.bytes.slice(headerIdx + 1);
    if (payload.length === 0 || (payload.length === 1 && payload[0] === 0x00)) {
      return [];
    }

    // Determina si el primer byte tras 43/47 es el contador de DTCs (estándar CAN ISO 15765-4)
    const countCandidate = payload[0]!;
    const isCanCountFormat =
      parsed.isIsoTpMultiFrame ||
      payload.length === 1 + countCandidate * 2 ||
      (payload.length % 2 === 1 && 1 + countCandidate * 2 <= payload.length);

    const dtcBytes = isCanCountFormat
      ? payload.slice(1, 1 + countCandidate * 2)
      : payload;

    const seen = new Set<string>();
    const results: DtcRecord[] = [];

    for (let i = 0; i + 1 < dtcBytes.length; i += 2) {
      const b1 = dtcBytes[i]!;
      const b2 = dtcBytes[i + 1]!;
      // 0000 indica espacio de relleno sin código
      if (b1 === 0x00 && b2 === 0x00) {
        continue;
      }
      const code = ObdProtocolEngine.decodeDtcPair(b1, b2);
      if (!seen.has(code)) {
        seen.add(code);
        results.push({
          code,
          status,
          rawHex: bytesToHex([b1, b2]),
        });
      }
    }

    return results;
  }

  /**
   * Decodifica un par de bytes SAE J2012 en un código estándar de 5 caracteres (ej. `0x01, 0x71 -> "P0171"`).
   */
  public static decodeDtcPair(byte1: number, byte2: number): string {
    const prefixIndex = (byte1 >> 6) & 0x03;
    const prefix = DTC_PREFIX_TABLE[prefixIndex] ?? 'P';
    const secondChar = ((byte1 >> 4) & 0x03).toString(10);
    const thirdChar = (byte1 & 0x0f).toString(16).toUpperCase();
    const lastTwoChars = (byte2 & 0xff).toString(16).toUpperCase().padStart(2, '0');
    return `${prefix}${secondChar}${thirdChar}${lastTwoChars}`;
  }

  /**
   * Reensambla y decodifica el VIN de 17 caracteres desde Modo `0902`.
   * Soporta respuestas CAN ISO-TP multi-trama (`014\r0:490201...\r1:...\r2:...`)
   * y respuestas legadas línea por línea (`49 02 01 ...` hasta `49 02 05 ...`).
   */
  public static parseVinResponse(rawResponse: string): string {
    ObdProtocolEngine.assertNoElmError(rawResponse, '0902');

    // Caso 1: Formato CAN ISO-TP multi-trama o trama única estándar
    const parsed = ObdProtocolEngine.extractHexBytes(rawResponse, '0902');
    const bytes = parsed.bytes;

    // Caso 1A: Legado multi-línea con múltiples prefijos `49 02 01`, `49 02 02`...
    const legacyAscii = tryExtractLegacyVinBytes(rawResponse);
    if (legacyAscii) {
      return legacyAscii;
    }

    const idx = findServicePidHeader(bytes, 0x49, 0x02);
    if (idx === -1) {
      throw new ObdProtocolError(
        'PARSE_ERROR',
        `Respuesta de VIN (0902) sin cabecera 49 02: "${rawResponse}"`,
        { command: '0902', rawResponse }
      );
    }

    // Salta cabecera `49 02` y el byte de número de ítems (`01`)
    const vinDataBytes = bytes.slice(idx + 3);
    const vinChars = vinDataBytes
      .filter((b) => b >= 0x30 && b <= 0x5a) // Caracteres ASCII alfanuméricos imprimibles
      .map((b) => String.fromCharCode(b))
      .join('')
      .trim();

    if (vinChars.length < 17) {
      throw new ObdProtocolError(
        'PARSE_ERROR',
        `VIN incompleto decodificado (${vinChars.length} caracteres): "${vinChars}"`,
        { command: '0902', rawResponse }
      );
    }

    return vinChars.slice(0, 17);
  }

  /**
   * Sanitiza la respuesta cruda del ELM327, elimina banners (`SEARCHING...`, `BUS INIT`)
   * y reensambla tramas múltiples ISO 15765-4 (`0:`, `1:`, `2:`).
   */
  public static extractHexBytes(rawResponse: string, sentCommand?: string): ParsedFrameResult {
    const normalizedSent = sentCommand?.replace(/\s+/g, '').toUpperCase();
    const rawLines = rawResponse
      .replace(/>/g, '')
      .split(/[\r\n]+/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    const cleanLines = rawLines.filter((line) => {
      const upper = line.toUpperCase();
      if (upper.startsWith('SEARCHING')) return false;
      if (upper.startsWith('BUS INIT')) return false;
      if (normalizedSent && upper.replace(/\s+/g, '') === normalizedSent) return false;
      return true;
    });

    // Detecta tramas ISO-TP indexadas (`0:490201...`, `1:...`)
    const indexedFrames: Array<{ index: number; hex: string }> = [];
    let expectedTotalBytes: number | null = null;

    for (const line of cleanLines) {
      // Línea de longitud ISO-TP en 3 dígitos hex (ej. "014" = 20 bytes)
      if (/^[0-9A-Fa-f]{3}$/.test(line)) {
        expectedTotalBytes = parseInt(line, 16);
        continue;
      }

      const isoMatch = line.match(/^([0-9A-Fa-f]):\s*([0-9A-Fa-f\s]+)$/);
      if (isoMatch) {
        indexedFrames.push({
          index: parseInt(isoMatch[1]!, 16),
          hex: isoMatch[2]!.replace(/\s+/g, ''),
        });
      }
    }

    if (indexedFrames.length > 0) {
      indexedFrames.sort((a, b) => a.index - b.index);
      const combinedHex = indexedFrames.map((f) => f.hex).join('');
      const allBytes = hexStringToBytes(combinedHex);
      const trimmed =
        expectedTotalBytes !== null && expectedTotalBytes > 0
          ? allBytes.slice(0, expectedTotalBytes)
          : allBytes;

      return { bytes: trimmed, isIsoTpMultiFrame: true };
    }

    // Trama simple: concatena líneas hex válidas (soporta espacios y cabeceras CAN de 3 nibbles)
    const hexAccumulator: number[] = [];
    for (const line of cleanLines) {
      let compact = line.replace(/\s+/g, '').toUpperCase();
      if (!/^[0-9A-F]+$/.test(compact)) {
        continue;
      }
      // Si el adaptador dejó cabeceras CAN de 11-bit activas (ej. "7E804410C0C30" o "7E8410C0C30"),
      // recorta el ID de 3 nibbles (7E8..7EF) y el byte PCI opcional si precede a la respuesta OBD
      if (compact.length % 2 === 1 && /^7E[8-9A-F]/.test(compact)) {
        const afterCanId = compact.slice(3);
        compact = /^(41|43|44|47|49|4A|7F)/.test(afterCanId) ? afterCanId : compact.slice(5);
      }
      hexAccumulator.push(...hexStringToBytes(compact));
    }

    return { bytes: hexAccumulator, isIsoTpMultiFrame: false };
  }

  private static assertNoElmError(rawResponse: string, command: string): void {
    const trimmed = rawResponse.trim();
    if (!trimmed) {
      throw new ObdProtocolError('NO_DATA', `Respuesta vacía para "${command}".`, {
        command,
        rawResponse,
      });
    }

    for (const entry of ELM_ERROR_PATTERNS) {
      if (entry.pattern.test(trimmed)) {
        throw new ObdProtocolError(
          entry.code,
          `Error ELM327 (${entry.code}) al ejecutar "${command}": ${trimmed}`,
          { command, rawResponse }
        );
      }
    }
  }
}

function findServicePidHeader(bytes: readonly number[], serviceByte: number, pidByte: number): number {
  for (let i = 0; i + 1 < bytes.length; i += 1) {
    if (bytes[i] === serviceByte && bytes[i + 1] === pidByte) {
      return i;
    }
  }
  return -1;
}

function tryExtractLegacyVinBytes(rawResponse: string): string | null {
  const lines = rawResponse
    .split(/[\r\n]+/)
    .map((l) => l.replace(/\s+/g, '').toUpperCase())
    .filter((l) => /^49020[1-5][0-9A-F]{8,}$/.test(l));

  if (lines.length < 5) {
    return null;
  }

  lines.sort();
  const asciiBytes: number[] = [];
  for (const line of lines) {
    const chunkBytes = hexStringToBytes(line.slice(6));
    asciiBytes.push(...chunkBytes);
  }

  const vin = asciiBytes
    .filter((b) => b >= 0x30 && b <= 0x5a)
    .map((b) => String.fromCharCode(b))
    .join('');

  return vin.length >= 17 ? vin.slice(0, 17) : null;
}

function hexStringToBytes(hex: string): number[] {
  const bytes: number[] = [];
  const evenLength = hex.length - (hex.length % 2);
  for (let i = 0; i < evenLength; i += 2) {
    const value = parseInt(hex.slice(i, i + 2), 16);
    if (!Number.isNaN(value)) {
      bytes.push(value);
    }
  }
  return bytes;
}

function bytesToHex(bytes: readonly number[]): string {
  return bytes
    .map((b) => (b & 0xff).toString(16).toUpperCase().padStart(2, '0'))
    .join(' ');
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}
