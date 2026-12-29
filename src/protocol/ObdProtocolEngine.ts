import type {
  DecodedPidReading,
  DtcRecord,
  DtcStatus,
  LiveTelemetrySnapshot,
  PidCode,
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
    expectedDataBytes: 2,
    decode: (b) => roundTo(((b[0]! * 256) + b[1]!) / 4, 1),
  },
  '0105': {
    pid: '0105',
    label: 'Temperatura de refrigerante',
    unit: '°C',
    expectedDataBytes: 1,
    decode: (b) => b[0]! - 40,
  },
  '010D': {
    pid: '010D',
    label: 'Velocidad del vehículo',
    unit: 'km/h',
    expectedDataBytes: 1,
    decode: (b) => b[0]!,
  },
  '0106': {
    pid: '0106',
    label: 'Ajuste combustible corto plazo (STFT B1)',
    unit: '%',
    expectedDataBytes: 1,
    decode: (b) => roundTo(((b[0]! - 128) * 100) / 128, 2),
  },
  '0107': {
    pid: '0107',
    label: 'Ajuste combustible largo plazo (LTFT B1)',
    unit: '%',
    expectedDataBytes: 1,
    decode: (b) => roundTo(((b[0]! - 128) * 100) / 128, 2),
  },
  '0110': {
    pid: '0110',
    label: 'Flujo de aire masivo (MAF)',
    unit: 'g/s',
    expectedDataBytes: 2,
    decode: (b) => roundTo(((b[0]! * 256) + b[1]!) / 100, 2),
  },
  '0142': {
    pid: '0142',
    label: 'Voltaje del módulo de control',
    unit: 'V',
    expectedDataBytes: 2,
    decode: (b) => roundTo(((b[0]! * 256) + b[1]!) / 1000, 2),
  },
  '0104': {
    pid: '0104',
    label: 'Carga calculada del motor',
    unit: '%',
    expectedDataBytes: 1,
    decode: (b) => roundTo((b[0]! * 100) / 255, 1),
  },
  '010F': {
    pid: '010F',
    label: 'Temperatura de aire de admisión (IAT)',
    unit: '°C',
    expectedDataBytes: 1,
    decode: (b) => b[0]! - 40,
  },
  '0111': {
    pid: '0111',
    label: 'Posición de mariposa (TPS)',
    unit: '%',
    expectedDataBytes: 1,
    decode: (b) => roundTo((b[0]! * 100) / 255, 1),
  },
};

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

    // 1. ATZ - Reinicio completo del chip ELM327 (requiere mayor timeout)
    const atzRaw = await this.transport.sendCommand('ATZ', 5000);
    executed.push('ATZ');
    const versionMatch = atzRaw.match(/ELM\s*327[^\r\n]*/i);
    this.adapterVersion = versionMatch ? versionMatch[0].trim() : atzRaw.trim() || 'ELM327';

    // 2. ATE0, ATL0, ATS0, ATSP0 - Configuración óptima del enlace serial
    for (const cmd of ELM_INIT_SEQUENCE.slice(1)) {
      const resp = await this.transport.sendCommand(cmd, 2500);
      executed.push(cmd);
      if (/\?/.test(resp)) {
        throw new ObdProtocolError(
          'INIT_FAILED',
          `El adaptador rechazó el comando de inicialización ${cmd}.`,
          { command: cmd, rawResponse: resp }
        );
      }
    }

    // 3. Desactiva cabeceras CAN explícitas (ATH0) si el adaptador lo soporta
    try {
      await this.transport.sendCommand('ATH0', 2000);
      executed.push('ATH0');
    } catch {
      // No fatal si un adaptador antiguo no soporta ATH0
    }

    // 4. Handshake con la ECU del vehículo mediante PID 0100 (dispara auto-detección de protocolo)
    let ecuConnected = false;
    try {
      const probeRaw = await this.transport.sendCommand('0100', 6000);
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
      rpmInstability,
      capturedAt: Date.now(),
    };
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
   * Lee tanto códigos activos (`03`) como pendientes (`07`) en una sola llamada.
   */
  public async readAllDtcs(): Promise<{ active: DtcRecord[]; pending: DtcRecord[] }> {
    const active = await this.readActiveDtcs();
    const pending = await this.readPendingDtcs();
    return { active, pending };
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
    command: '03' | '07',
    expectedHeaderByte: 0x43 | 0x47,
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
    expectedHeaderByte: 0x43 | 0x47,
    status: DtcStatus
  ): DtcRecord[] {
    const cmd = expectedHeaderByte === 0x43 ? '03' : '07';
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
        compact = /^(41|43|44|47|49|7F)/.test(afterCanId) ? afterCanId : compact.slice(5);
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
