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
  FreezeFrameSnapshot,
  LiveTelemetrySnapshot,
  ReadinessReport,
  SimulatorScenarioId,
} from '../types/obd';

const sessionService = new DiagnosticSessionService();
const bleScanner = new BleDeviceScanner();
const historyService = new ScanHistoryService();
const workshopReportService = new WorkshopReportService();
const cloudSyncService = new CloudSyncService();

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
  readiness: ReadinessReport | null;
  freezeFrame: FreezeFrameSnapshot | null;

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
  readiness: null,
  freezeFrame: null,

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
      const readiness = await sessionService.readReadiness();
      const freezeFrame = await sessionService.readFreezeFrame();
      set((state) => ({
        report,
        readiness,
        freezeFrame,
        telemetry: report.telemetrySnapshot,
        telemetryHistory: appendTelemetryHistory(
          state.telemetryHistory,
          report.telemetrySnapshot,
          DEFAULT_HISTORY_LIMIT
        ),
        isScanning: false,
      }));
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
      set((state) => ({
        telemetry,
        telemetryHistory: appendTelemetryHistory(
          state.telemetryHistory,
          telemetry,
          DEFAULT_HISTORY_LIMIT
        ),
      }));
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
    } catch (err) {
      set({
        isScanning: false,
        errorMessage: err instanceof Error ? err.message : String(err),
      });
    }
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
