import type {
  SimulatorScenarioId,
  SimulatorScenarioMetadata,
} from '../types/obd';
import {
  BaseObdTransport,
  ObdTransportError,
} from './ObdTransport';

export interface MockSimulatorOptions {
  /** Escenario inicial del simulador (por defecto Escenario A: motor sano) */
  initialScenario?: SimulatorScenarioId;
  /** Latencia simulada por comando en ms (útil para UX realista; 0 en tests rápidos) */
  simulatedLatencyMs?: number;
  /** Si es true, desactiva ruido aleatorio para respuestas deterministas en pruebas */
  deterministic?: boolean;
  /** Simula el mensaje "SEARCHING..." en el primer comando OBD tras ATZ/ATSP0 */
  simulateBusSearch?: boolean;
}

interface ScenarioTelemetryProfile {
  metadata: SimulatorScenarioMetadata;
  rpmBase: number;
  rpmJitter: number;
  coolantTempC: number;
  speedKmh: number;
  stftBasePct: number;
  stftJitterPct: number;
  ltftBasePct: number;
  mafBaseGramsPerSec: number;
  mafJitterGramsPerSec: number;
  voltageBaseV: number;
  voltageJitterV: number;
  engineLoadPct: number;
  intakeAirTempC: number;
  throttlePositionPct: number;
  activeDtcs: readonly string[];
  pendingDtcs: readonly string[];
}

const SCENARIO_PROFILES: Record<SimulatorScenarioId, ScenarioTelemetryProfile> = {
  healthy_idle: {
    metadata: {
      id: 'healthy_idle',
      code: 'A',
      title: 'Motor sano en ralentí',
      subtitle: 'Sin códigos de falla. Mezcla estable, MAF y carga eléctrica nominales.',
      vin: '1HGCM82633A004352',
    },
    rpmBase: 780,
    rpmJitter: 14,
    coolantTempC: 89,
    speedKmh: 0,
    stftBasePct: 0.8,
    stftJitterPct: 0.8,
    ltftBasePct: 1.6,
    mafBaseGramsPerSec: 3.25,
    mafJitterGramsPerSec: 0.1,
    voltageBaseV: 14.15,
    voltageJitterV: 0.04,
    engineLoadPct: 21,
    intakeAirTempC: 31,
    throttlePositionPct: 13,
    activeDtcs: [],
    pendingDtcs: [],
  },
  lean_maf_dirty: {
    metadata: {
      id: 'lean_maf_dirty',
      code: 'B',
      title: 'Mezcla pobre / Sensor MAF sucio',
      subtitle: 'P0171 activo + Fuel Trim muy positivo (+35% total) + lectura de MAF anormalmente baja.',
      vin: '3N1AB7AP7KY248910',
    },
    rpmBase: 835,
    rpmJitter: 28,
    coolantTempC: 91,
    speedKmh: 0,
    stftBasePct: 14.8,
    stftJitterPct: 1.6,
    ltftBasePct: 21.1,
    mafBaseGramsPerSec: 1.35,
    mafJitterGramsPerSec: 0.08,
    voltageBaseV: 13.95,
    voltageJitterV: 0.05,
    engineLoadPct: 27,
    intakeAirTempC: 34,
    throttlePositionPct: 15,
    activeDtcs: ['P0171'],
    pendingDtcs: [],
  },
  misfire_vvt_sync: {
    metadata: {
      id: 'misfire_vvt_sync',
      code: 'C',
      title: 'Falla de encendido y sincronización VVT',
      subtitle: 'P0301 (Cilindro 1) + P0015 (Árbol de levas escape retrasado / VVT) con ralentí muy inestable.',
      vin: 'JM1BPAMM5L1164208',
    },
    rpmBase: 720,
    rpmJitter: 85,
    coolantTempC: 92,
    speedKmh: 0,
    stftBasePct: 8.6,
    stftJitterPct: 2.5,
    ltftBasePct: 7.8,
    mafBaseGramsPerSec: 3.85,
    mafJitterGramsPerSec: 0.25,
    voltageBaseV: 13.75,
    voltageJitterV: 0.08,
    engineLoadPct: 34,
    intakeAirTempC: 36,
    throttlePositionPct: 17,
    activeDtcs: ['P0301', 'P0015'],
    pendingDtcs: ['P0300'],
  },
};

/**
 * Simulador ELM327 v1.5 de alta fidelidad (Modo Demo / Pruebas).
 *
 * Emula el estado interno de un adaptador real (ATE0, ATL0, ATS0, ATSP0),
 * codifica sensores en vivo a bytes hexadecimales SAE J1979 auténticos,
 * responde VIN multi-trama ISO 15765-4 (`0902`), DTCs activos (`03`),
 * DTCs pendientes (`07`) y borrado real de fallas (`04`).
 */
export class MockSimulatorTransport extends BaseObdTransport {
  private scenarioId: SimulatorScenarioId;
  private activeDtcs: string[] = [];
  private pendingDtcs: string[] = [];

  private readonly simulatedLatencyMs: number;
  private readonly deterministic: boolean;
  private readonly simulateBusSearch: boolean;

  // Registros internos del chip ELM327 simulado
  private echoEnabled = true;
  private linefeedsEnabled = true;
  private spacesEnabled = true;
  private headersEnabled = false;
  private protocolCode = '0';
  private busInitialized = false;
  private sampleStep = 0;

  constructor(options: MockSimulatorOptions = {}) {
    super({
      id: 'mock-elm327-simulator',
      name: 'Simulador ELM327 (Modo Demo)',
      type: 'mock_simulator',
    });

    this.scenarioId = options.initialScenario ?? 'healthy_idle';
    this.simulatedLatencyMs = options.simulatedLatencyMs ?? 35;
    this.deterministic = options.deterministic ?? false;
    this.simulateBusSearch = options.simulateBusSearch ?? true;
    this.loadScenarioDtcs(this.scenarioId);
  }

  /** Lista los 3 escenarios seleccionables para mostrarlos en la UI */
  public static getAvailableScenarios(): SimulatorScenarioMetadata[] {
    return (Object.values(SCENARIO_PROFILES) as ScenarioTelemetryProfile[]).map(
      (profile) => profile.metadata
    );
  }

  public getScenario(): SimulatorScenarioId {
    return this.scenarioId;
  }

  public getScenarioMetadata(): SimulatorScenarioMetadata {
    return SCENARIO_PROFILES[this.scenarioId].metadata;
  }

  /** Cambia el escenario en caliente sin necesidad de reconectar */
  public setScenario(nextScenario: SimulatorScenarioId): void {
    this.scenarioId = nextScenario;
    this.sampleStep = 0;
    this.loadScenarioDtcs(nextScenario);
  }

  /** Restaura los DTCs originales del escenario actual (tras haber probado borrado `04`) */
  public resetScenarioDtcs(): void {
    this.loadScenarioDtcs(this.scenarioId);
  }

  public async connect(): Promise<void> {
    if (this.status === 'connected') return;
    this.setStatus('connecting', { reason: 'Iniciando simulador ELM327...' });
    await this.delay(this.simulatedLatencyMs * 2);
    this.resetElmState();
    this.setStatus('connected', {
      reason: `Simulador listo (${this.getScenarioMetadata().title})`,
    });
  }

  public async disconnect(): Promise<void> {
    this.setStatus('disconnected', { reason: 'Simulador detenido' });
  }

  public sendCommand(cmd: string): Promise<string> {
    const normalized = this.normalizeCommand(cmd);
    return this.queue.enqueue(async () => {
      if (!this.isConnected()) {
        throw new ObdTransportError(
          'NOT_CONNECTED',
          `El simulador no está conectado para procesar "${normalized}".`,
          { command: normalized }
        );
      }

      const latency = normalized === 'ATZ' ? this.simulatedLatencyMs * 3 : this.simulatedLatencyMs;
      await this.delay(latency);

      const responseBody = this.processCommand(normalized);
      const separator = this.linefeedsEnabled ? '\r\n' : '\r';

      // Si el eco está habilitado (antes de ATE0), ELM327 devuelve el comando enviado
      if (this.echoEnabled && normalized !== 'ATZ') {
        return `${normalized}${separator}${responseBody}`;
      }
      return responseBody;
    });
  }

  private processCommand(cmd: string): string {
    const compact = cmd.replace(/\s+/g, '');

    // --- Comandos AT de configuración ELM327 ---
    if (compact === 'ATZ') {
      this.resetElmState();
      return 'ELM327 v1.5';
    }
    if (compact === 'ATI') {
      return 'ELM327 v1.5';
    }
    if (compact === 'ATE0') {
      this.echoEnabled = false;
      return 'OK';
    }
    if (compact === 'ATE1') {
      this.echoEnabled = true;
      return 'OK';
    }
    if (compact === 'ATL0') {
      this.linefeedsEnabled = false;
      return 'OK';
    }
    if (compact === 'ATL1') {
      this.linefeedsEnabled = true;
      return 'OK';
    }
    if (compact === 'ATS0') {
      this.spacesEnabled = false;
      return 'OK';
    }
    if (compact === 'ATS1') {
      this.spacesEnabled = true;
      return 'OK';
    }
    if (compact === 'ATH0') {
      this.headersEnabled = false;
      return 'OK';
    }
    if (compact === 'ATH1') {
      this.headersEnabled = true;
      return 'OK';
    }
    if (/^ATSP[0-9A-C]$/.test(compact)) {
      this.protocolCode = compact.slice(4);
      this.busInitialized = false;
      return 'OK';
    }
    if (compact === 'ATDP') {
      return 'AUTO, ISO 15765-4 (CAN 11/500)';
    }
    if (compact === 'ATDPN') {
      return this.protocolCode === '0' ? 'A6' : this.protocolCode;
    }
    if (compact === 'ATRV') {
      const profile = SCENARIO_PROFILES[this.scenarioId];
      const voltage = this.sampleValue(profile.voltageBaseV, profile.voltageJitterV);
      return `${voltage.toFixed(1)}V`;
    }
    if (compact.startsWith('AT')) {
      return '?';
    }

    // --- Comandos OBD-II (Modos 01, 03, 04, 07, 09) ---
    const searchPrefix = this.consumeBusSearchPrefix();
    const obdReply = this.handleObdRequest(compact);
    return searchPrefix ? `${searchPrefix}${obdReply}` : obdReply;
  }

  private handleObdRequest(compactCmd: string): string {
    const profile = SCENARIO_PROFILES[this.scenarioId];
    this.sampleStep += 1;

    // Modo 01 - Datos en vivo y PIDs soportados
    if (compactCmd === '0100') {
      return this.formatHexBytes([0x41, 0x00, 0x1e, 0x1b, 0x80, 0x01]);
    }
    // PID 0101 - I/M Readiness (Monitores de verificación SAE J1979)
    if (compactCmd === '0101') {
      const milBit = this.activeDtcs.length > 0 ? 0x80 : 0x00;
      const byteA = milBit | Math.min(0x7f, this.activeDtcs.length);
      // Spark ignition + misfire/fuel/components soportados y completos
      const byteB = 0x07;
      // Catalyst + EVAP + O2 + O2 Heater + EGR/VVT soportados
      const byteC = 0xe5;
      // Si se borraron DTCs (lista vacía en escenario B/C) o hay falla activa, marcar monitores pendientes
      const clearedFaulty =
        this.activeDtcs.length === 0 && this.scenarioId !== 'healthy_idle';
      let byteD = 0x00;
      if (this.activeDtcs.length > 0) {
        byteD = this.scenarioId === 'misfire_vvt_sync' ? 0xa5 : 0x21;
      } else if (clearedFaulty) {
        byteD = 0xe5;
      }
      return this.formatHexBytes([0x41, 0x01, byteA, byteB, byteC, byteD]);
    }
    // Modo 02 - Freeze Frame (Cuadro congelado del DTC activo principal)
    if (compactCmd.startsWith('02')) {
      const firstDtc = this.activeDtcs[0];
      if (!firstDtc) {
        return 'NO DATA';
      }
      if (compactCmd === '0202') {
        const dtcHex = encodeDtcToBytes(firstDtc);
        return this.formatHexBytes([0x42, 0x02, dtcHex[0], dtcHex[1]]);
      }
      if (compactCmd === '020C') {
        const encoded = Math.round((profile.rpmBase + 1350) * 4);
        return this.formatHexBytes([0x42, 0x0c, (encoded >> 8) & 0xff, encoded & 0xff]);
      }
      if (compactCmd === '0205') {
        return this.formatHexBytes([0x42, 0x05, clampByte(Math.round(profile.coolantTempC + 4 + 40))]);
      }
      if (compactCmd === '020D') {
        return this.formatHexBytes([0x42, 0x0d, this.scenarioId === 'misfire_vvt_sync' ? 42 : 68]);
      }
      if (compactCmd === '0204') {
        return this.formatHexBytes([0x42, 0x04, clampByte(Math.round(((profile.engineLoadPct + 18) * 255) / 100))]);
      }
      if (compactCmd === '0206') {
        return this.formatHexBytes([0x42, 0x06, encodeFuelTrimByte(profile.stftBasePct + 2.2)]);
      }
      if (compactCmd === '0207') {
        return this.formatHexBytes([0x42, 0x07, encodeFuelTrimByte(profile.ltftBasePct)]);
      }
      if (compactCmd === '0210') {
        const encoded = Math.round((profile.mafBaseGramsPerSec + 3.2) * 100);
        return this.formatHexBytes([0x42, 0x10, (encoded >> 8) & 0xff, encoded & 0xff]);
      }
      return 'NO DATA';
    }
    if (compactCmd === '0120') {
      return this.formatHexBytes([0x41, 0x20, 0x00, 0x00, 0x00, 0x01]);
    }
    if (compactCmd === '0140') {
      return this.formatHexBytes([0x41, 0x40, 0x40, 0x00, 0x00, 0x00]);
    }
    if (compactCmd === '010C') {
      const rpm = Math.max(0, this.sampleValue(profile.rpmBase, profile.rpmJitter));
      const encoded = Math.round(rpm * 4);
      return this.formatHexBytes([0x41, 0x0c, (encoded >> 8) & 0xff, encoded & 0xff]);
    }
    if (compactCmd === '0105') {
      const tempByte = clampByte(Math.round(profile.coolantTempC + 40));
      return this.formatHexBytes([0x41, 0x05, tempByte]);
    }
    if (compactCmd === '010D') {
      const speedByte = clampByte(Math.round(profile.speedKmh));
      return this.formatHexBytes([0x41, 0x0d, speedByte]);
    }
    if (compactCmd === '0106') {
      const stft = this.sampleValue(profile.stftBasePct, profile.stftJitterPct);
      const stftByte = encodeFuelTrimByte(stft);
      return this.formatHexBytes([0x41, 0x06, stftByte]);
    }
    if (compactCmd === '0107') {
      const ltftByte = encodeFuelTrimByte(profile.ltftBasePct);
      return this.formatHexBytes([0x41, 0x07, ltftByte]);
    }
    if (compactCmd === '0110') {
      const maf = Math.max(
        0,
        this.sampleValue(profile.mafBaseGramsPerSec, profile.mafJitterGramsPerSec)
      );
      const encoded = Math.round(maf * 100);
      return this.formatHexBytes([0x41, 0x10, (encoded >> 8) & 0xff, encoded & 0xff]);
    }
    if (compactCmd === '0142') {
      const voltage = Math.max(0, this.sampleValue(profile.voltageBaseV, profile.voltageJitterV));
      const encoded = Math.round(voltage * 1000);
      return this.formatHexBytes([0x41, 0x42, (encoded >> 8) & 0xff, encoded & 0xff]);
    }
    if (compactCmd === '0104') {
      const loadByte = clampByte(Math.round((profile.engineLoadPct * 255) / 100));
      return this.formatHexBytes([0x41, 0x04, loadByte]);
    }
    if (compactCmd === '010F') {
      const iatByte = clampByte(Math.round(profile.intakeAirTempC + 40));
      return this.formatHexBytes([0x41, 0x0f, iatByte]);
    }
    if (compactCmd === '0111') {
      const tpsByte = clampByte(Math.round((profile.throttlePositionPct * 255) / 100));
      return this.formatHexBytes([0x41, 0x11, tpsByte]);
    }
    if (compactCmd === '0108') {
      return this.formatHexBytes([0x41, 0x08, encodeFuelTrimByte(profile.stftBasePct * 0.92)]);
    }
    if (compactCmd === '0109') {
      return this.formatHexBytes([0x41, 0x09, encodeFuelTrimByte(profile.ltftBasePct * 0.95)]);
    }
    if (compactCmd === '010B') {
      const mapKpa =
        this.scenarioId === 'lean_maf_dirty'
          ? 41
          : this.scenarioId === 'misfire_vvt_sync'
            ? 46
            : 33;
      return this.formatHexBytes([0x41, 0x0b, clampByte(Math.round(this.sampleValue(mapKpa, 1.5)))]);
    }
    if (compactCmd === '010E') {
      const timing =
        this.scenarioId === 'misfire_vvt_sync' ? 9 : this.scenarioId === 'lean_maf_dirty' ? 14 : 12;
      const raw = clampByte(Math.round((this.sampleValue(timing, 1.0) + 64) * 2));
      return this.formatHexBytes([0x41, 0x0e, raw]);
    }
    if (compactCmd === '011F') {
      const runtimeSec = Math.min(65535, 240 + this.sampleStep * 2);
      return this.formatHexBytes([0x41, 0x1f, (runtimeSec >> 8) & 0xff, runtimeSec & 0xff]);
    }
    if (compactCmd === '0121') {
      const distMil = this.activeDtcs.length > 0 ? (this.scenarioId === 'misfire_vvt_sync' ? 42 : 128) : 0;
      return this.formatHexBytes([0x41, 0x21, (distMil >> 8) & 0xff, distMil & 0xff]);
    }
    if (compactCmd === '012F') {
      const fuelByte = clampByte(Math.round((64 * 255) / 100));
      return this.formatHexBytes([0x41, 0x2f, fuelByte]);
    }
    if (compactCmd === '0131') {
      const distClr = this.activeDtcs.length === 0 ? 12 : 1420;
      return this.formatHexBytes([0x41, 0x31, (distClr >> 8) & 0xff, distClr & 0xff]);
    }
    if (compactCmd === '0133') {
      return this.formatHexBytes([0x41, 0x33, 99]);
    }
    if (compactCmd === '0146') {
      return this.formatHexBytes([0x41, 0x46, 26 + 40]);
    }

    // Modo 03 - DTCs activos confirmados (formato ISO 15765-4 CAN)
    if (compactCmd === '03') {
      return this.formatDtcResponse(0x43, this.activeDtcs);
    }

    // Modo 07 - DTCs pendientes
    if (compactCmd === '07') {
      return this.formatDtcResponse(0x47, this.pendingDtcs);
    }

    // Modo 0A - DTCs permanentes (solo se borran tras ciclos de manejo válidos)
    if (compactCmd === '0A') {
      const permanentCodes =
        this.scenarioId === 'healthy_idle'
          ? []
          : this.scenarioId === 'lean_maf_dirty'
            ? ['P0171']
            : ['P0301'];
      return this.formatDtcResponse(0x4a, permanentCodes);
    }

    // Modo 04 - Borrar DTCs y reiniciar MIL
    if (compactCmd === '04') {
      this.activeDtcs = [];
      this.pendingDtcs = [];
      return this.formatHexBytes([0x44]);
    }

    // Modo 09 PID 02 - Lectura de VIN en tramas múltiples ISO-TP CAN
    if (compactCmd === '0902') {
      return this.formatIsoTpVinResponse(profile.metadata.vin);
    }

    return 'NO DATA';
  }

  private formatDtcResponse(serviceResponseByte: number, dtcCodes: readonly string[]): string {
    if (dtcCodes.length === 0) {
      return this.formatHexBytes([serviceResponseByte, 0x00]);
    }

    const payload: number[] = [serviceResponseByte, dtcCodes.length];
    for (const code of dtcCodes) {
      const [b1, b2] = encodeDtcToBytes(code);
      payload.push(b1, b2);
    }

    // En CAN ISO 15765-4, hasta 7 bytes caben en una sola trama (<= 2 DTCs)
    if (payload.length <= 7) {
      return this.formatHexBytes(payload);
    }

    // Más de 2 DTCs: divide en tramas ISO-TP (0:, 1:, 2:...)
    const sep = this.linefeedsEnabled ? '\r\n' : '\r';
    const totalLengthHex = payload.length.toString(16).toUpperCase().padStart(3, '0');
    const lines: string[] = [totalLengthHex];

    lines.push(`0:${this.formatHexBytes(payload.slice(0, 6))}`);
    let frameIndex = 1;
    for (let i = 6; i < payload.length; i += 7) {
      const chunk = payload.slice(i, i + 7);
      while (chunk.length < 7) chunk.push(0x00);
      lines.push(`${frameIndex}:${this.formatHexBytes(chunk)}`);
      frameIndex += 1;
    }

    return lines.join(sep);
  }

  private formatIsoTpVinResponse(vin: string): string {
    const cleanVin = vin.padEnd(17, '0').slice(0, 17);
    const asciiBytes = Array.from(cleanVin).map((ch) => ch.charCodeAt(0));
    // 3 bytes de cabecera (49 02 01) + 17 caracteres VIN = 20 bytes (0x014)
    const fullPayload = [0x49, 0x02, 0x01, ...asciiBytes];
    const sep = this.linefeedsEnabled ? '\r\n' : '\r';

    const frame0 = `0:${this.formatHexBytes(fullPayload.slice(0, 6))}`;
    const frame1 = `1:${this.formatHexBytes(fullPayload.slice(6, 13))}`;
    const frame2 = `2:${this.formatHexBytes(fullPayload.slice(13, 20))}`;

    return ['014', frame0, frame1, frame2].join(sep);
  }

  private formatHexBytes(bytes: readonly number[]): string {
    const hexParts = bytes.map((b) => (b & 0xff).toString(16).toUpperCase().padStart(2, '0'));
    const prefix = this.headersEnabled ? (this.spacesEnabled ? '7E8 ' : '7E8') : '';
    return prefix + hexParts.join(this.spacesEnabled ? ' ' : '');
  }

  private consumeBusSearchPrefix(): string {
    if (!this.simulateBusSearch || this.busInitialized) {
      return '';
    }
    this.busInitialized = true;
    const sep = this.linefeedsEnabled ? '\r\n' : '\r';
    return `SEARCHING...${sep}`;
  }

  private sampleValue(base: number, jitter: number): number {
    if (this.deterministic || jitter === 0) {
      return base;
    }
    // Combina una onda sinusoidal suave + ligera aleatoriedad para sensación de motor vivo
    const wave = Math.sin(this.sampleStep * 1.15) * (jitter * 0.6);
    const randomOffset = (Math.random() * 2 - 1) * (jitter * 0.4);
    return base + wave + randomOffset;
  }

  private loadScenarioDtcs(scenario: SimulatorScenarioId): void {
    const profile = SCENARIO_PROFILES[scenario];
    this.activeDtcs = [...profile.activeDtcs];
    this.pendingDtcs = [...profile.pendingDtcs];
  }

  private resetElmState(): void {
    this.echoEnabled = true;
    this.linefeedsEnabled = true;
    this.spacesEnabled = true;
    this.headersEnabled = false;
    this.protocolCode = '0';
    this.busInitialized = false;
  }

  private delay(ms: number): Promise<void> {
    if (ms <= 0) return Promise.resolve();
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, value));
}

function encodeFuelTrimByte(percent: number): number {
  return clampByte(Math.round((percent * 128) / 100 + 128));
}

/** Codifica un código SAE J2012 (ej. "P0171", "P0015", "U0100") a 2 bytes hex */
function encodeDtcToBytes(code: string): [number, number] {
  const normalized = code.trim().toUpperCase();
  const prefixMap: Record<string, number> = { P: 0, C: 1, B: 2, U: 3 };
  const prefixBits = prefixMap[normalized[0] ?? 'P'] ?? 0;
  const secondDigit = parseInt(normalized[1] ?? '0', 10) & 0x03;
  const thirdNibble = parseInt(normalized[2] ?? '0', 16) & 0x0f;
  const byte1 = (prefixBits << 6) | (secondDigit << 4) | thirdNibble;
  const byte2 = parseInt(normalized.slice(3, 5) || '00', 16) & 0xff;
  return [byte1, byte2];
}
