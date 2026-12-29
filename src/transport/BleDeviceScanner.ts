import type { BluetoothDeviceInfo } from './BluetoothTransport';
import { KNOWN_ELM327_BLE_PROFILES } from './BluetoothTransport';

export interface ScannedObdDevice extends BluetoothDeviceInfo {
  /** Indica si el nombre o servicio GATT coincide con un adaptador ELM327 / OBD-II conocido */
  isRecommendedObd: boolean;
  /** Nivel de señal normalizado de 1 a 4 barras para la UI */
  signalBars: 1 | 2 | 3 | 4;
  /** Timestamp de la última trama de anuncio BLE recibida */
  lastSeenAt: number;
  serviceUuids: readonly string[];
}

export interface BleScanOptions {
  /** Tiempo máximo de escaneo automático en ms (por defecto 10s para ahorrar batería) */
  durationMs?: number;
  /** Si es true, solo emite dispositivos que parezcan escáneres OBD-II/ELM327 */
  onlyLikelyObd?: boolean;
}

export interface BleScannerDriver {
  ensurePermissionsAndReady(): Promise<void>;
  startRawScan(
    serviceUuids: readonly string[] | null,
    onDiscover: (raw: {
      id: string;
      name: string | null;
      rssi: number | null;
      serviceUuids?: readonly string[] | null;
    }) => void,
    onError: (err: Error) => void
  ): () => void;
}

const OBD_NAME_PATTERNS: readonly RegExp[] = [
  /obd/i,
  /elm\s*327/i,
  /veepeak/i,
  /vgate/i,
  /icar/i,
  /obdlink/i,
  /panlong/i,
  /konnwei/i,
  /carista/i,
  /bafx/i,
  /v-link/i,
  /ios-vlink/i,
  /android-vlink/i,
  /viecar/i,
  /lelink/i,
];

const KNOWN_SERVICE_UUID_SET = new Set(
  KNOWN_ELM327_BLE_PROFILES.map((p) => p.serviceUuid.toLowerCase())
);

/**
 * Heurística para destacar adaptadores ELM327/OBD-II entre todos los periféricos BLE cercanos.
 */
export function isLikelyObdBluetoothDevice(
  name: string | null,
  serviceUuids: readonly string[] = []
): boolean {
  if (name) {
    for (const pattern of OBD_NAME_PATTERNS) {
      if (pattern.test(name)) {
        return true;
      }
    }
  }

  for (const uuid of serviceUuids) {
    const lower = uuid.toLowerCase();
    if (
      KNOWN_SERVICE_UUID_SET.has(lower) ||
      lower === 'fff0' ||
      lower === 'ffe0' ||
      lower === '18f0'
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Convierte RSSI (dBm) a 1–4 barras de señal legibles para la UI.
 */
export function rssiToSignalBars(rssi: number | null | undefined): 1 | 2 | 3 | 4 {
  if (rssi === null || rssi === undefined || Number.isNaN(rssi)) return 1;
  if (rssi >= -60) return 4;
  if (rssi >= -72) return 3;
  if (rssi >= -84) return 2;
  return 1;
}

/**
 * Escáner de dispositivos BLE para adaptadores OBD-II / ELM327.
 * Deduplica anuncios repetidos, ordena priorizando adaptadores OBD reconocidos y mejor RSSI,
 * y detiene el radio BLE automáticamente al vencer `durationMs`.
 */
export class BleDeviceScanner {
  private driver: BleScannerDriver | null;
  private stopActiveRawScan: (() => void) | null = null;
  private stopTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly discoveredMap = new Map<string, ScannedObdDevice>();
  private scanning = false;

  constructor(driver?: BleScannerDriver) {
    this.driver = driver ?? null;
  }

  public isScanning(): boolean {
    return this.scanning;
  }

  public async startScan(
    callbacks: {
      onDevicesUpdated: (devices: ScannedObdDevice[]) => void;
      onError?: (error: Error) => void;
      onFinished?: () => void;
    },
    options: BleScanOptions = {}
  ): Promise<void> {
    this.stopScan();

    const durationMs = options.durationMs ?? 10000;
    const onlyLikelyObd = options.onlyLikelyObd ?? false;

    const driver = await this.resolveDriver();
    await driver.ensurePermissionsAndReady();

    this.discoveredMap.clear();
    this.scanning = true;

    const finish = () => {
      if (!this.scanning) return;
      this.stopScan();
      callbacks.onFinished?.();
    };

    this.stopTimer = setTimeout(finish, durationMs);

    // Escaneamos con serviceUuids=null porque muchos clones ELM327 BLE no anuncian
    // su servicio FFF0/FFE0 en el paquete de advertising inicial (solo tras conectar)
    this.stopActiveRawScan = driver.startRawScan(
      null,
      (raw) => {
        const serviceUuids = (raw.serviceUuids ?? []).map((u) => u.toLowerCase());
        const isRecommendedObd = isLikelyObdBluetoothDevice(raw.name, serviceUuids);

        if (onlyLikelyObd && !isRecommendedObd) {
          return;
        }
        // Ignora beacons anónimos sin nombre ni servicios OBD conocidos
        if (!raw.name && !isRecommendedObd) {
          return;
        }

        const existing = this.discoveredMap.get(raw.id);
        const mergedServices = existing
          ? Array.from(new Set([...existing.serviceUuids, ...serviceUuids]))
          : serviceUuids;

        const entry: ScannedObdDevice = {
          id: raw.id,
          name: raw.name ?? existing?.name ?? 'Dispositivo BLE OBD',
          rssi: raw.rssi ?? existing?.rssi ?? null,
          mode: 'ble',
          isRecommendedObd: isRecommendedObd || Boolean(existing?.isRecommendedObd),
          signalBars: rssiToSignalBars(raw.rssi ?? existing?.rssi),
          lastSeenAt: Date.now(),
          serviceUuids: mergedServices,
        };

        this.discoveredMap.set(raw.id, entry);
        callbacks.onDevicesUpdated(this.getSortedDevices());
      },
      (err) => {
        this.stopScan();
        callbacks.onError?.(err);
      }
    );
  }

  public stopScan(): void {
    if (this.stopTimer) {
      clearTimeout(this.stopTimer);
      this.stopTimer = null;
    }
    if (this.stopActiveRawScan) {
      try {
        this.stopActiveRawScan();
      } catch {
        // Ignora errores al detener escaneo ya cerrado
      }
      this.stopActiveRawScan = null;
    }
    this.scanning = false;
  }

  public getSortedDevices(): ScannedObdDevice[] {
    return Array.from(this.discoveredMap.values()).sort((a, b) => {
      if (a.isRecommendedObd !== b.isRecommendedObd) {
        return a.isRecommendedObd ? -1 : 1;
      }
      const rssiA = a.rssi ?? -120;
      const rssiB = b.rssi ?? -120;
      return rssiB - rssiA;
    });
  }

  private async resolveDriver(): Promise<BleScannerDriver> {
    if (this.driver) return this.driver;
    this.driver = new BlePlxScannerDriver();
    return this.driver;
  }
}

/**
 * Driver real de escaneo BLE usando `react-native-ble-plx` y solicitud de permisos Android 12+.
 */
export class BlePlxScannerDriver implements BleScannerDriver {
  private manager: {
    state(): Promise<string>;
    startDeviceScan(
      uuids: string[] | null,
      options: { allowDuplicates?: boolean } | null,
      listener: (
        error: Error | null,
        device: {
          id: string;
          name?: string | null;
          localName?: string | null;
          rssi?: number | null;
          serviceUUIDs?: string[] | null;
        } | null
      ) => void
    ): void;
    stopDeviceScan(): void;
  } | null = null;

  public async ensurePermissionsAndReady(): Promise<void> {
    await requestAndroidBlePermissionsIfNeeded();
    const manager = await this.getManager();
    const state = await manager.state();
    if (state !== 'PoweredOn') {
      throw new Error(
        `Bluetooth no está encendido (estado actual: ${state}). Activa Bluetooth en tu teléfono para buscar escáneres ELM327.`
      );
    }
  }

  public startRawScan(
    serviceUuids: readonly string[] | null,
    onDiscover: (raw: {
      id: string;
      name: string | null;
      rssi: number | null;
      serviceUuids?: readonly string[] | null;
    }) => void,
    onError: (err: Error) => void
  ): () => void {
    if (!this.manager) {
      onError(new Error('BleManager no inicializado.'));
      return () => undefined;
    }

    const activeManager = this.manager;
    activeManager.startDeviceScan(
      serviceUuids ? [...serviceUuids] : null,
      { allowDuplicates: false },
      (error, device) => {
        if (error) {
          onError(error);
          return;
        }
        if (!device) return;
        onDiscover({
          id: device.id,
          name: device.name ?? device.localName ?? null,
          rssi: device.rssi ?? null,
          serviceUuids: device.serviceUUIDs ?? null,
        });
      }
    );

    return () => {
      activeManager.stopDeviceScan();
    };
  }

  private async getManager() {
    if (this.manager) return this.manager;
    try {
      const mod = (await import('react-native-ble-plx')) as unknown as {
        BleManager: new () => NonNullable<BlePlxScannerDriver['manager']>;
      };
      this.manager = new mod.BleManager();
      return this.manager;
    } catch (err) {
      throw new Error(
        `Módulo nativo react-native-ble-plx no disponible (usa Expo Dev Client): ${
          err instanceof Error ? err.message : String(err)
        }`
      );
    }
  }
}

/**
 * Solicita permisos runtime de Bluetooth en Android 12+ (API 31+) y ubicación en Android <= 11.
 */
async function requestAndroidBlePermissionsIfNeeded(): Promise<void> {
  try {
    const rn = (await import('react-native')) as unknown as {
      Platform?: { OS: string; Version: number | string };
      PermissionsAndroid?: {
        PERMISSIONS: Record<string, string>;
        RESULTS: { GRANTED: string };
        requestMultiple(perms: string[]): Promise<Record<string, string>>;
      };
    };

    if (rn.Platform?.OS !== 'android' || !rn.PermissionsAndroid) {
      return;
    }

    const apiLevel = Number(rn.Platform.Version ?? 0);
    const perms = rn.PermissionsAndroid.PERMISSIONS;
    const required: string[] = [];

    if (apiLevel >= 31) {
      if (perms.BLUETOOTH_SCAN) required.push(perms.BLUETOOTH_SCAN);
      if (perms.BLUETOOTH_CONNECT) required.push(perms.BLUETOOTH_CONNECT);
    } else if (perms.ACCESS_FINE_LOCATION) {
      required.push(perms.ACCESS_FINE_LOCATION);
    }

    if (required.length === 0) return;

    const grantedMap = await rn.PermissionsAndroid.requestMultiple(required);
    const allGranted = required.every(
      (p) => grantedMap[p] === rn.PermissionsAndroid?.RESULTS.GRANTED
    );

    if (!allGranted) {
      throw new Error(
        'Permisos de Bluetooth denegados. Otorga acceso a Dispositivos Cercanos en Ajustes.'
      );
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('Permisos de Bluetooth')) {
      throw err;
    }
    // En entornos no-RN (ej. pruebas unitarias en Node) omite PermissionsAndroid
  }
}
