import { DiagnosticRuleEngine } from '../diagnostics/DiagnosticRuleEngine';
import type { DiagnosticReport } from '../diagnostics/DiagnosticRuleEngine';
import { ObdProtocolEngine } from '../protocol/ObdProtocolEngine';
import type { ObdInitResult } from '../protocol/ObdProtocolEngine';
import type {
  ObdTransport,
  TransportStatusEvent,
} from '../transport/ObdTransport';
import { MockSimulatorTransport } from '../transport/MockSimulatorTransport';
import type {
  DecodedPidReading,
  DtcRecord,
  FreezeFrameSnapshot,
  LiveTelemetrySnapshot,
  PidCode,
  ReadinessReport,
  SimulatorScenarioId,
} from '../types/obd';

export interface FullScanOutput {
  initInfo: ObdInitResult;
  report: DiagnosticReport;
  permanentDtcs: DtcRecord[];
}

/**
 * Servicio Orquestador de Sesión de Diagnóstico.
 * Une la capa de transporte -> motor de protocolo ELM327 -> motor de diagnóstico inteligente.
 */
export class DiagnosticSessionService {
  private transport: ObdTransport | null = null;
  private protocol: ObdProtocolEngine | null = null;
  private readonly ruleEngine: DiagnosticRuleEngine;
  private initInfo: ObdInitResult | null = null;

  constructor(ruleEngine?: DiagnosticRuleEngine) {
    this.ruleEngine = ruleEngine ?? new DiagnosticRuleEngine();
  }

  public getActiveTransport(): ObdTransport | null {
    return this.transport;
  }

  public async connectAndInitialize(
    transport: ObdTransport,
    onStatusChange?: (event: TransportStatusEvent) => void
  ): Promise<{ initInfo: ObdInitResult; unsubscribeStatus: () => void }> {
    await this.disconnect();

    this.transport = transport;
    const unsubscribeStatus = onStatusChange
      ? transport.onStatusChange(onStatusChange)
      : () => undefined;

    this.protocol = new ObdProtocolEngine(transport);
    this.initInfo = await this.protocol.initialize();

    return {
      initInfo: this.initInfo,
      unsubscribeStatus,
    };
  }

  public async disconnect(): Promise<void> {
    if (this.transport) {
      await this.transport.disconnect();
    }
    this.transport = null;
    this.protocol = null;
    this.initInfo = null;
  }

  public async runFullDiagnosticScan(): Promise<DiagnosticReport> {
    if (!this.protocol) {
      throw new Error('No existe una sesión OBD-II inicializada.');
    }

    const vin = await this.protocol.readVin();
    const { active, pending } = await this.protocol.readAllDtcs();
    const telemetry = await this.protocol.readLiveTelemetrySnapshot({
      measureRpmInstability: true,
    });

    return this.ruleEngine.analyze({
      vin,
      activeDtcs: active,
      pendingDtcs: pending,
      telemetry,
    });
  }

  public async pollLiveTelemetry(): Promise<LiveTelemetrySnapshot> {
    if (!this.protocol) {
      throw new Error('No existe una sesión OBD-II inicializada.');
    }
    return this.protocol.readLiveTelemetrySnapshot({ measureRpmInstability: false });
  }

  public async readReadiness(): Promise<ReadinessReport | null> {
    if (!this.protocol) return null;
    return this.protocol.readReadinessStatus();
  }

  public async readFreezeFrame(): Promise<FreezeFrameSnapshot | null> {
    if (!this.protocol) return null;
    return this.protocol.readFreezeFrame();
  }

  public async readAllSensors(): Promise<{
    readings: DecodedPidReading[];
    unsupportedPids: PidCode[];
  }> {
    if (!this.protocol) {
      throw new Error('No existe una sesión OBD-II inicializada.');
    }
    return this.protocol.readAllSensors();
  }

  public async readPermanentDtcs(): Promise<DtcRecord[]> {
    if (!this.protocol) return [];
    return this.protocol.readPermanentDtcs();
  }

  public async clearFaultCodes(): Promise<boolean> {
    if (!this.protocol) {
      throw new Error('No existe una sesión OBD-II inicializada.');
    }
    return this.protocol.clearDtcs();
  }

  public setSimulatorScenario(scenario: SimulatorScenarioId): void {
    if (this.transport instanceof MockSimulatorTransport) {
      this.transport.setScenario(scenario);
    }
  }
}
