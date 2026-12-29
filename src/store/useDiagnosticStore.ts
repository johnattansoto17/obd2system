import { create } from 'zustand';
import {
  appendTelemetryHistory,
  DEFAULT_HISTORY_LIMIT,
} from '../components/telemetry/chartUtils';
import type { TelemetryChartPoint } from '../components/telemetry/chartUtils';
import type { DiagnosticReport } from '../diagnostics/DiagnosticRuleEngine';
import { DiagnosticSessionService } from '../services/DiagnosticSessionService';
import { CloudSyncService } from '../services/CloudSyncService';
import { ScanHistoryService } from '../services/ScanHistoryService';
import type {
  AddMaintenanceActionInput,
  ScanComparisonResult,
  ScanHistoryEntry,
  ScanHistoryFilter,
} from '../services/ScanHistoryService';
import { VehicleProfileService } from '../services/VehicleProfileService';
import type { SavedVehicleUserProfile } from '../services/VehicleProfileService';
import { getTrimById, matchTrimFromVin } from '../data/vehicleCatalog';
import type { VehicleTrimSpec } from '../data/vehicleCatalog';
import { WorkshopReportService } from '../services/WorkshopReportService';
import type {
  PdfExportResult,
  ShareReportResult,
} from '../services/WorkshopReportService';
import {
  BleDeviceScanner,
  BluetoothTransport,
  MockSimulatorTransport,
  WifiTcpTransport,
} from '../transport';
import type {
  BleScanOptions,
  ScannedObdDevice,
  TransportStatus,
  TransportType,
} from '../transport';
import type {
  DecodedPidReading,
  DtcRecord,
  FreezeFrameSnapshot,
  LiveTelemetrySnapshot,
  PidCode,
  ReadinessReport,
  SensorStat,
  SimulatorScenarioId,
} from '../types/obd';
import { STANDARD_PID_REGISTRY } from '../protocol/ObdProtocolEngine';

const sessionService = new DiagnosticSessionService();
const bleScanner = new BleDeviceScanner();
const historyService = new ScanHistoryService();
const workshopReportService = new WorkshopReportService();
const cloudSyncService = new CloudSyncService();
const vehicleProfileService = new VehicleProfileService();

let unsubscribeTransportStatus: (() => void) | null = null;
let livePollTimer: ReturnType<typeof setInterval> | null = null;
let pollInFlight = false;

export interface DiagnosticStoreState {
  connectionStatus: TransportStatus;
  activeAdapterName: string | null;
  activeTransportType: TransportType | null;
  simulatorScenario: SimulatorScenarioId;
  isScanning: boolean;
  errorMessage: string | null;
  telemetry: LiveTelemetrySnapshot | null;
  telemetryHistory: TelemetryChartPoint[];
  isLivePolling: boolean;
  report: DiagnosticReport | null;
  permanentDtcs: DtcRecord[];
  lastDtcReadAt: number | null;
  readiness: ReadinessReport | null;
  freezeFrame: FreezeFrameSnapshot | null;

  // Estado de Todos los sensores y estadísticas Mín / Prom / Máx
  sensorReadings: Partial<Record<PidCode, DecodedPidReading>>;
  sensorStats: Partial<Record<PidCode, SensorStat>>;
  unsupportedSensorPids: PidCode[];
  isReadingAllSensors: boolean;
  statsNotice: string | null;

  // Perfil de vehículo activo (Silverado, Captiva, VIN detectado, km, aceite, tanque)
  vehicleProfiles: Record<string, SavedVehicleUserProfile>;
  activeVehicleKey: string;
  vehicleProfilesLoaded: boolean;

  // Estado del escáner Bluetooth BLE
  isScanningBle: boolean;
  discoveredBleDevices: ScannedObdDevice[];
  bleScanError: string | null;

  // Estado de Historial Persistente, Bitácora, Reportes y Sincronización VPS
  scanHistory: ScanHistoryEntry[];
  historyLoaded: boolean;
  lastSavedEntryId: string | null;
  reportNotice: string | null;
  cloudSyncConfigured: boolean;
  isSyncingCloud: boolean;
  lastPublicReportUrl: string | null;

  connectDemo: (scenario?: SimulatorScenarioId) => Promise<void>;
  connectWifi: (host?: string, port?: number) => Promise<void>;
  connectBluetooth: (deviceId: string, deviceName?: string) => Promise<void>;
  startBleScan: (options?: BleScanOptions) => Promise<void>;
  stopBleScan: () => void;
  switchDemoScenario: (scenario: SimulatorScenarioId) => Promise<void>;
  runScan: () => Promise<void>;
  refreshLiveTelemetry: () => Promise<void>;
  startLivePolling: (intervalMs?: number) => void;
  stopLivePolling: () => void;
  clearDtcsAndRescan: () => Promise<void>;
  readAllSensorsOnce: () => Promise<void>;
  resetSensorStats: () => void;
  clearAllStatistics: () => Promise<void>;
  clearStatsNotice: () => void;
  loadVehicleProfiles: () => Promise<void>;
  saveVehicleProfile: (
    patch: Partial<SavedVehicleUserProfile> & { key?: string }
  ) => Promise<void>;
  getActiveVehicleSpec: () => {
    key: string;
    trim: VehicleTrimSpec;
    profile: SavedVehicleUserProfile | null;
    matchedByVin: boolean;
  };
  disconnect: () => Promise<void>;

  // Acciones de Historial, Bitácora y Reporte para Taller
  loadHistory: (filter?: ScanHistoryFilter) => Promise<void>;
  saveCurrentScanToHistory: (vehicleLabel?: string) => Promise<ScanHistoryEntry | null>;
  recordMaintenanceAction: (
    entryId: string,
    action: AddMaintenanceActionInput
  ) => Promise<ScanHistoryEntry | null>;
  recordActionOnCurrentScan: (
    action: AddMaintenanceActionInput
  ) => Promise<ScanHistoryEntry | null>;
  getPreviousEntryForEntry: (entryId: string) => ScanHistoryEntry | null;
  getComparisonForEntry: (entryId: string) => ScanComparisonResult | null;
  deleteHistoryEntry: (entryId: string) => Promise<void>;
  shareHistoryEntryReport: (entryId: string) => Promise<ShareReportResult | null>;
  shareCurrentReport: () => Promise<ShareReportResult | null>;
  exportHistoryEntryPdf: (entryId: string) => Promise<PdfExportResult | null>;
  syncEntryToVps: (entryId: string) => Promise<string | null>;
  clearReportNotice: () => void;
}

export const useDiagnosticStore = create<DiagnosticStoreState>((set, get) => ({
  connectionStatus: 'disconnected',
  activeAdapterName: null,
  activeTransportType: null,
  simulatorScenario: 'lean_maf_dirty',
  isScanning: false,
  errorMessage: null,
  telemetry: null,
  telemetryHistory: [],
  isLivePolling: false,
  report: null,
  permanentDtcs: [],
  lastDtcReadAt: null,
  readiness: null,
  freezeFrame: null,

  sensorReadings: {},
  sensorStats: {},
  unsupportedSensorPids: [],
  isReadingAllSensors: false,
  statsNotice: null,

  vehicleProfiles: {},
  activeVehicleKey: 'default',
  vehicleProfilesLoaded: false,

  isScanningBle: false,
  discoveredBleDevices: [],
  bleScanError: null,

  scanHistory: [],
  historyLoaded: false,
  lastSavedEntryId: null,
  reportNotice: null,
  cloudSyncConfigured: cloudSyncService.isConfigured(),
  isSyncingCloud: false,
  lastPublicReportUrl: null,

  connectDemo: async (scenario) => {
    get().stopBleScan();
    get().stopLivePolling();

    const targetScenario = scenario ?? get().simulatorScenario;
    const transport = new MockSimulatorTransport({ initialScenario: targetScenario });
    set({
      simulatorScenario: targetScenario,
      errorMessage: null,
      telemetryHistory: [],
      lastSavedEntryId: null,
    });

    try {
      unsubscribeTransportStatus?.();
      const { unsubscribeStatus } = await sessionService.connectAndInitialize(transport, (evt) => {
        set({ connectionStatus: evt.status });
      });
      unsubscribeTransportStatus = unsubscribeStatus;
      set({
        activeAdapterName: transport.name,
        activeTransportType: transport.type,
        connectionStatus: 'connected',
      });
      await get().runScan();
    } catch (err) {
      set({
        connectionStatus: 'error',
        errorMessage: err instanceof Error ? err.message : String(err),
      });
    }
  },

  connectWifi: async (host = '192.168.0.10', port = 35000) => {
    get().stopBleScan();
    get().stopLivePolling();

    const transport = new WifiTcpTransport({ host, port });
    set({ errorMessage: null, telemetryHistory: [], lastSavedEntryId: null });

    try {
      unsubscribeTransportStatus?.();
      const { unsubscribeStatus } = await sessionService.connectAndInitialize(transport, (evt) => {
        set({ connectionStatus: evt.status });
      });
      unsubscribeTransportStatus = unsubscribeStatus;
      set({
        activeAdapterName: transport.name,
        activeTransportType: transport.type,
        connectionStatus: 'connected',
      });
      await get().runScan();
    } catch (err) {
      set({
        connectionStatus: 'error',
        errorMessage: err instanceof Error ? err.message : String(err),
      });
    }
  },

  connectBluetooth: async (deviceId, deviceName) => {
    get().stopBleScan();
    get().stopLivePolling();

    const transport = new BluetoothTransport({ deviceId, deviceName, mode: 'ble' });
    set({ errorMessage: null, telemetryHistory: [], lastSavedEntryId: null });

    try {
      unsubscribeTransportStatus?.();
      const { unsubscribeStatus } = await sessionService.connectAndInitialize(transport, (evt) => {
        set({ connectionStatus: evt.status });
      });
      unsubscribeTransportStatus = unsubscribeStatus;
      set({
        activeAdapterName: transport.name,
        activeTransportType: transport.type,
        connectionStatus: 'connected',
      });
      await get().runScan();
    } catch (err) {
      set({
        connectionStatus: 'error',
        errorMessage: err instanceof Error ? err.message : String(err),
      });
    }
  },

  startBleScan: async (options) => {
    set({ isScanningBle: true, bleScanError: null, discoveredBleDevices: [] });
    try {
      await bleScanner.startScan(
        {
          onDevicesUpdated: (devices) => {
            set({ discoveredBleDevices: devices });
          },
          onError: (err) => {
            set({ isScanningBle: false, bleScanError: err.message });
          },
          onFinished: () => {
            set({ isScanningBle: false });
          },
        },
        options
      );
    } catch (err) {
      set({
        isScanningBle: false,
        bleScanError: err instanceof Error ? err.message : String(err),
      });
    }
  },

  stopBleScan: () => {
    bleScanner.stopScan();
    if (get().isScanningBle) {
      set({ isScanningBle: false });
    }
  },

  switchDemoScenario: async (scenario) => {
    set({ simulatorScenario: scenario, telemetryHistory: [], lastSavedEntryId: null });
    sessionService.setSimulatorScenario(scenario);
    if (get().connectionStatus === 'connected') {
      await get().runScan();
    }
  },

  runScan: async () => {
    set({ isScanning: true, errorMessage: null, lastSavedEntryId: null });
    try {
      const report = await sessionService.runFullDiagnosticScan();
      const permanentDtcs = await sessionService.readPermanentDtcs();
      const readiness = await sessionService.readReadiness();
      const freezeFrame = await sessionService.readFreezeFrame();
      set((state) => {
        const merged = mergeSnapshotIntoSensors(
          state.sensorReadings,
          state.sensorStats,
          report.telemetrySnapshot
        );
        return {
          report,
          permanentDtcs,
          lastDtcReadAt: Date.now(),
          readiness,
          freezeFrame,
          telemetry: report.telemetrySnapshot,
          sensorReadings: merged.readings,
          sensorStats: merged.stats,
          telemetryHistory: appendTelemetryHistory(
            state.telemetryHistory,
            report.telemetrySnapshot,
            DEFAULT_HISTORY_LIMIT
          ),
          isScanning: false,
        };
      });
    } catch (err) {
      set({
        isScanning: false,
        errorMessage: err instanceof Error ? err.message : String(err),
      });
    }
  },

  refreshLiveTelemetry: async () => {
    if (pollInFlight || get().connectionStatus !== 'connected') {
      return;
    }
    pollInFlight = true;
    try {
      const telemetry = await sessionService.pollLiveTelemetry();
      set((state) => {
        const merged = mergeSnapshotIntoSensors(
          state.sensorReadings,
          state.sensorStats,
          telemetry
        );
        return {
          telemetry,
          sensorReadings: merged.readings,
          sensorStats: merged.stats,
          telemetryHistory: appendTelemetryHistory(
            state.telemetryHistory,
            telemetry,
            DEFAULT_HISTORY_LIMIT
          ),
        };
      });
    } catch (err) {
      set({ errorMessage: err instanceof Error ? err.message : String(err) });
    } finally {
      pollInFlight = false;
    }
  },

  startLivePolling: (intervalMs = 1000) => {
    if (livePollTimer) {
      clearInterval(livePollTimer);
      livePollTimer = null;
    }
    set({ isLivePolling: true });
    livePollTimer = setInterval(() => {
      void get().refreshLiveTelemetry();
    }, intervalMs);
  },

  stopLivePolling: () => {
    if (livePollTimer) {
      clearInterval(livePollTimer);
      livePollTimer = null;
    }
    pollInFlight = false;
    if (get().isLivePolling) {
      set({ isLivePolling: false });
    }
  },

  clearDtcsAndRescan: async () => {
    set({ isScanning: true, errorMessage: null, lastSavedEntryId: null });
    try {
      await sessionService.clearFaultCodes();
      await get().runScan();
      const remainingPerm = get().permanentDtcs.length;
      set({
        statsNotice:
          remainingPerm > 0
            ? `Códigos activos y pendientes borrados. Quedan ${remainingPerm} permanente(s) (Modo 0A): se quitan solos tras completar ciclos de manejo después de reparar.`
            : 'Códigos de falla borrados correctamente (Modo 04). Monitores reiniciados.',
      });
    } catch (err) {
      set({
        isScanning: false,
        errorMessage: err instanceof Error ? err.message : String(err),
      });
    }
  },

  readAllSensorsOnce: async () => {
    if (get().connectionStatus !== 'connected' || get().isReadingAllSensors) {
      return;
    }
    set({ isReadingAllSensors: true, errorMessage: null });
    try {
      const { readings, unsupportedPids } = await sessionService.readAllSensors();
      set((state) => {
        const nextReadings: Partial<Record<PidCode, DecodedPidReading>> = {
          ...state.sensorReadings,
        };
        const nextStats: Partial<Record<PidCode, SensorStat>> = { ...state.sensorStats };
        for (const r of readings) {
          nextReadings[r.pid] = r;
          nextStats[r.pid] = updateSensorStat(nextStats[r.pid], r.value);
        }
        return {
          sensorReadings: nextReadings,
          sensorStats: nextStats,
          unsupportedSensorPids: unsupportedPids,
          isReadingAllSensors: false,
        };
      });
    } catch (err) {
      set({
        isReadingAllSensors: false,
        errorMessage: err instanceof Error ? err.message : String(err),
      });
    }
  },

  resetSensorStats: () => {
    set({
      sensorStats: {},
      telemetryHistory: [],
      statsNotice: 'Estadísticas Mín / Prom / Máx y gráficas reiniciadas.',
    });
  },

  clearAllStatistics: async () => {
    try {
      await historyService.clearHistory();
      set({
        sensorReadings: {},
        sensorStats: {},
        unsupportedSensorPids: [],
        telemetryHistory: [],
        scanHistory: [],
        historyLoaded: true,
        lastSavedEntryId: null,
        lastPublicReportUrl: null,
        statsNotice: 'Se borró toda la estadística local: sensores Mín/Máx, gráficas e historial de escaneos.',
      });
    } catch (err) {
      set({
        errorMessage: err instanceof Error ? err.message : String(err),
      });
    }
  },

  clearStatsNotice: () => set({ statsNotice: null }),

  loadVehicleProfiles: async () => {
    const map = await vehicleProfileService.loadAll();
    set({
      vehicleProfiles: map.profiles,
      activeVehicleKey: map.activeKey,
      vehicleProfilesLoaded: true,
    });
  },

  saveVehicleProfile: async (patch) => {
    const state = get();
    const vinKey = state.report?.vin ? state.report.vin.trim().toUpperCase() : null;
    const key = patch.key ?? vinKey ?? state.activeVehicleKey ?? 'default';
    const saved = await vehicleProfileService.saveProfile({ ...patch, key });
    set((prev) => ({
      activeVehicleKey: key,
      vehicleProfiles: {
        ...prev.vehicleProfiles,
        [key]: saved,
      },
      statsNotice: 'Ficha del vehículo guardada.',
    }));
  },

  getActiveVehicleSpec: () => {
    const state = get();
    const vin = state.report?.vin ? state.report.vin.trim().toUpperCase() : null;
    const key = vin ?? state.activeVehicleKey ?? 'default';
    const profile = state.vehicleProfiles[key] ?? state.vehicleProfiles['default'] ?? null;
    if (profile?.trimId) {
      return {
        key,
        trim: getTrimById(profile.trimId),
        profile,
        matchedByVin: false,
      };
    }
    const auto = matchTrimFromVin(vin);
    if (auto) {
      return {
        key,
        trim: auto,
        profile,
        matchedByVin: true,
      };
    }
    return {
      key,
      trim: getTrimById(null),
      profile,
      matchedByVin: false,
    };
  },

  disconnect: async () => {
    get().stopLivePolling();
    get().stopBleScan();
    unsubscribeTransportStatus?.();
    unsubscribeTransportStatus = null;
    await sessionService.disconnect();
    set({
      connectionStatus: 'disconnected',
      activeAdapterName: null,
      activeTransportType: null,
      telemetry: null,
      telemetryHistory: [],
      report: null,
      permanentDtcs: [],
      lastDtcReadAt: null,
      sensorReadings: {},
      sensorStats: {},
      unsupportedSensorPids: [],
      isReadingAllSensors: false,
      readiness: null,
      freezeFrame: null,
      lastSavedEntryId: null,
      errorMessage: null,
    });
  },

  loadHistory: async (filter) => {
    try {
      const entries = await historyService.getEntries(filter);
      set({ scanHistory: entries, historyLoaded: true });
    } catch (err) {
      set({
        historyLoaded: true,
        errorMessage: err instanceof Error ? err.message : String(err),
      });
    }
  },

  saveCurrentScanToHistory: async (vehicleLabel) => {
    const state = get();
    if (!state.report) {
      return null;
    }

    const transportType: TransportType = state.activeTransportType ?? 'mock_simulator';
    const scenarioId = transportType === 'mock_simulator' ? state.simulatorScenario : null;

    const saved = await historyService.saveScan({
      report: state.report,
      transportType,
      scenarioId,
      vehicleLabel,
    });

    const refreshed = await historyService.getEntries();
    let shareUrl: string | null = null;
    let notice = 'Escaneo guardado en el historial local.';

    if (cloudSyncService.isConfigured()) {
      try {
        const synced = await cloudSyncService.pushScan(saved);
        shareUrl = synced.shareUrl;
        notice = 'Escaneo guardado localmente y sincronizado con tu VPS.';
      } catch {
        notice = 'Escaneo guardado localmente (VPS sin conexión; podrás sincronizar luego).';
      }
    }

    set({
      scanHistory: refreshed,
      historyLoaded: true,
      lastSavedEntryId: saved.id,
      lastPublicReportUrl: shareUrl,
      reportNotice: notice,
    });
    return saved;
  },

  recordMaintenanceAction: async (entryId, action) => {
    try {
      const updated = await historyService.addMaintenanceAction(entryId, action);
      const refreshed = await historyService.getEntries();

      if (cloudSyncService.isConfigured()) {
        try {
          await cloudSyncService.pushMaintenanceAction(entryId, action);
        } catch {
          // Conserva el registro local si no hay red en el momento
        }
      }

      set({
        scanHistory: refreshed,
        historyLoaded: true,
        reportNotice: `Acción "${action.type}" registrada en la bitácora.`,
      });
      return updated;
    } catch (err) {
      set({ errorMessage: err instanceof Error ? err.message : String(err) });
      return null;
    }
  },

  recordActionOnCurrentScan: async (action) => {
    let targetId = get().lastSavedEntryId;
    if (!targetId) {
      const saved = await get().saveCurrentScanToHistory();
      if (!saved) return null;
      targetId = saved.id;
    }
    return get().recordMaintenanceAction(targetId, action);
  },

  getPreviousEntryForEntry: (entryId) => {
    const entries = get().scanHistory;
    const current = entries.find((e) => e.id === entryId);
    if (!current) return null;
    return ScanHistoryService.findPreviousEntryInList(entries, current);
  },

  getComparisonForEntry: (entryId) => {
    const entries = get().scanHistory;
    const current = entries.find((e) => e.id === entryId);
    if (!current) return null;
    const previous = ScanHistoryService.findPreviousEntryInList(entries, current);
    if (!previous) return null;
    return ScanHistoryService.compareScans(current, previous);
  },

  deleteHistoryEntry: async (entryId) => {
    await historyService.deleteEntry(entryId);
    const refreshed = await historyService.getEntries();
    set((state) => ({
      scanHistory: refreshed,
      lastSavedEntryId: state.lastSavedEntryId === entryId ? null : state.lastSavedEntryId,
    }));
  },

  shareHistoryEntryReport: async (entryId) => {
    const entries = get().scanHistory;
    const entry =
      entries.find((e) => e.id === entryId) ?? (await historyService.getEntryById(entryId));
    if (!entry) {
      return null;
    }

    const previous =
      ScanHistoryService.findPreviousEntryInList(entries, entry) ??
      (await historyService.getPreviousEntryForVin(entry));

    let publicUrl: string | null = null;
    if (cloudSyncService.isConfigured()) {
      try {
        const synced = await cloudSyncService.pushScan(entry);
        publicUrl = synced.shareUrl;
      } catch {
        publicUrl = cloudSyncService.getPublicReportUrl(entry.id);
      }
    }

    const result = await workshopReportService.shareWorkshopReport(entry, previous, {
      publicUrl,
    });
    set({
      lastPublicReportUrl: publicUrl,
      reportNotice: result.message ?? 'Reporte de taller preparado.',
    });
    return result;
  },

  shareCurrentReport: async () => {
    let targetId = get().lastSavedEntryId;
    if (!targetId) {
      const saved = await get().saveCurrentScanToHistory();
      if (!saved) return null;
      targetId = saved.id;
    }
    return get().shareHistoryEntryReport(targetId);
  },

  exportHistoryEntryPdf: async (entryId) => {
    const entries = get().scanHistory;
    const entry =
      entries.find((e) => e.id === entryId) ?? (await historyService.getEntryById(entryId));
    if (!entry) {
      return null;
    }
    const previous =
      ScanHistoryService.findPreviousEntryInList(entries, entry) ??
      (await historyService.getPreviousEntryForVin(entry));

    const result = await workshopReportService.exportReportAsPdf(entry, previous);
    set({ reportNotice: result.message ?? null });
    return result;
  },

  syncEntryToVps: async (entryId) => {
    const entry =
      get().scanHistory.find((e) => e.id === entryId) ??
      (await historyService.getEntryById(entryId));
    if (!entry) return null;

    set({ isSyncingCloud: true });
    try {
      const synced = await cloudSyncService.pushScan(entry);
      set({
        isSyncingCloud: false,
        lastPublicReportUrl: synced.shareUrl,
        reportNotice: `Sincronizado con VPS: ${synced.shareUrl}`,
      });
      return synced.shareUrl;
    } catch (err) {
      set({
        isSyncingCloud: false,
        reportNotice: err instanceof Error ? err.message : 'No se pudo sincronizar con la VPS.',
      });
      return null;
    }
  },

  clearReportNotice: () => set({ reportNotice: null }),
}));

function updateSensorStat(prev: SensorStat | undefined, value: number): SensorStat {
  if (!prev) {
    return { min: value, max: value, sum: value, avg: value, count: 1, last: value };
  }
  const count = prev.count + 1;
  const sum = prev.sum + value;
  return {
    min: Math.min(prev.min, value),
    max: Math.max(prev.max, value),
    sum,
    avg: Math.round((sum / count) * 100) / 100,
    count,
    last: value,
  };
}

function mergeSnapshotIntoSensors(
  prevReadings: Partial<Record<PidCode, DecodedPidReading>>,
  prevStats: Partial<Record<PidCode, SensorStat>>,
  snapshot: LiveTelemetrySnapshot
): {
  readings: Partial<Record<PidCode, DecodedPidReading>>;
  stats: Partial<Record<PidCode, SensorStat>>;
} {
  const mappings: Array<[PidCode, number | null | undefined]> = [
    ['010C', snapshot.rpm],
    ['0105', snapshot.coolantTempC],
    ['010D', snapshot.speedKmh],
    ['0106', snapshot.shortTermFuelTrimPct],
    ['0107', snapshot.longTermFuelTrimPct],
    ['0110', snapshot.mafGramsPerSec],
    ['0142', snapshot.controlModuleVoltageV],
    ['0104', snapshot.engineLoadPct],
    ['010F', snapshot.intakeAirTempC],
    ['0111', snapshot.throttlePositionPct],
  ];

  const readings: Partial<Record<PidCode, DecodedPidReading>> = { ...prevReadings };
  const stats: Partial<Record<PidCode, SensorStat>> = { ...prevStats };

  for (const [pid, value] of mappings) {
    if (value === null || value === undefined || !Number.isFinite(value)) continue;
    const def = STANDARD_PID_REGISTRY[pid];
    readings[pid] = {
      pid,
      label: def.label,
      value,
      unit: def.unit,
      rawHex: 'LIVE',
      timestamp: snapshot.capturedAt,
    };
    stats[pid] = updateSensorStat(stats[pid], value);
  }

  return { readings, stats };
}
