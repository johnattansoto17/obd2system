import {
  BaseObdTransport,
  ObdTransportError,
} from './ObdTransport';

export type BluetoothTransportMode = 'ble' | 'classic_spp';

export interface BluetoothDeviceInfo {
  id: string;
  name: string | null;
  rssi?: number | null;
  mode: BluetoothTransportMode;
}

export interface BleGattProfile {
  name: string;
  serviceUuid: string;
  notifyCharacteristicUuid: string;
  writeCharacteristicUuid: string;
}

/**
 * Perfiles GATT más comunes en escáneres ELM327 BLE 4.0/5.0
 * (Veepeak BLE+, Vgate iCar Pro BLE, OBDLink CX, adaptadores genéricos FFF0/FFE0).
 */
export const KNOWN_ELM327_BLE_PROFILES: readonly BleGattProfile[] = [
  {
    name: 'ELM327 BLE Estándar (FFF0)',
    serviceUuid: '0000fff0-0000-1000-8000-00805f9b34fb',
    notifyCharacteristicUuid: '0000fff1-0000-1000-8000-00805f9b34fb',
    writeCharacteristicUuid: '0000fff2-0000-1000-8000-00805f9b34fb',
  },
  {
    name: 'Vgate / iCar Pro BLE (18F0)',
    serviceUuid: '000018f0-0000-1000-8000-00805f9b34fb',
    notifyCharacteristicUuid: '00002af0-0000-1000-8000-00805f9b34fb',
    writeCharacteristicUuid: '00002af1-0000-1000-8000-00805f9b34fb',
  },
  {
    name: 'HM-10 / Serial BLE (FFE0)',
    serviceUuid: '0000ffe0-0000-1000-8000-00805f9b34fb',
    notifyCharacteristicUuid: '0000ffe1-0000-1000-8000-00805f9b34fb',
    writeCharacteristicUuid: '0000ffe1-0000-1000-8000-00805f9b34fb',
  },
  {
    name: 'Veepeak / Microchip Transparent UART',
    serviceUuid: 'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
    notifyCharacteristicUuid: 'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f',
    writeCharacteristicUuid: 'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f',
  },
];

/**
 * Abstracción de bajo nivel para intercambiar BLE (`react-native-ble-plx`)
 * o Bluetooth Classic SPP (`react-native-bluetooth-classic` en Android)
 * sin acoplar el protocolo OBD-II a una librería nativa específica.
 */
export interface BluetoothLinkDriver {
  readonly mode: BluetoothTransportMode;
  connectDevice(deviceId: string): Promise<void>;
  disconnectDevice(deviceId: string): Promise<void>;
  writeText(deviceId: string, asciiPayload: string): Promise<void>;
  subscribeData(
    deviceId: string,
    onData: (chunk: string) => void,
    onDisconnect: (error?: Error) => void
  ): Promise<() => void>;
}

export interface BluetoothTransportOptions {
  deviceId: string;
  deviceName?: string;
  mode?: BluetoothTransportMode;
  commandTimeoutMs?: number;
  driver?: BluetoothLinkDriver;
}

interface PendingCommand {
  command: string;
  resolve: (value: string) => void;
  reject: (reason: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

const DEFAULT_BT_COMMAND_TIMEOUT_MS = 4000;
const BLE_SAFE_MTU_CHUNK_SIZE = 20;

/**
 * Transporte Bluetooth preparado para BLE (iOS & Android) y Classic Serial SPP (Android).
 *
 * Encola comandos ELM327 secuencialmente, acumula notificaciones BLE/SPP hasta el prompt `>`
 * y delega la capa de radio al `BluetoothLinkDriver` (por defecto `BlePlxLinkDriver`).
 */
export class BluetoothTransport extends BaseObdTransport {
  public readonly deviceId: string;
  public readonly mode: BluetoothTransportMode;

  private readonly commandTimeoutMs: number;
  private driver: BluetoothLinkDriver | null;
  private unsubscribeData: (() => void) | null = null;
  private rxBuffer = '';
  private pending: PendingCommand | null = null;
  private isDisconnecting = false;

  constructor(options: BluetoothTransportOptions) {
    const mode = options.mode ?? 'ble';
    super({
      id: `bt-${mode}-${options.deviceId}`,
      name: options.deviceName ?? `ELM327 Bluetooth (${options.deviceId})`,
      type: mode === 'ble' ? 'bluetooth_ble' : 'bluetooth_classic',
    });

    this.deviceId = options.deviceId;
    this.mode = mode;
    this.commandTimeoutMs = options.commandTimeoutMs ?? DEFAULT_BT_COMMAND_TIMEOUT_MS;
    this.driver = options.driver ?? null;
  }

  public async connect(): Promise<void> {
    if (this.status === 'connected') {
      return;
    }

    this.isDisconnecting = false;
    this.rxBuffer = '';
    this.setStatus('connecting', { reason: `Emparejando con ${this.name}` });

    try {
      const driver = await this.resolveDriver();
      await driver.connectDevice(this.deviceId);

      this.unsubscribeData = await driver.subscribeData(
        this.deviceId,
        (chunk) => this.handleIncomingChunk(chunk),
        (err) => {
          this.failPendingCommand(
            new ObdTransportError(
              'DISCONNECTED',
              `Enlace Bluetooth interrumpido${err ? `: ${err.message}` : '.'}`,
              { cause: err }
            )
          );
          this.cleanupSubscriptions();
          if (!this.isDisconnecting) {
            this.setStatus(err ? 'error' : 'disconnected', {
              reason: err?.message ?? 'Dispositivo Bluetooth desconectado',
              error: err,
            });
          }
        }
      );

      this.setStatus('connected', { reason: `Conectado vía ${this.mode.toUpperCase()}` });
    } catch (err) {
      this.cleanupSubscriptions();
      const wrapped =
        err instanceof ObdTransportError
          ? err
          : new ObdTransportError(
              'CONNECTION_FAILED',
              `No se pudo conectar por Bluetooth (${this.deviceId}): ${
                err instanceof Error ? err.message : String(err)
              }`,
              { cause: err }
            );
      this.setStatus('error', { reason: wrapped.message, error: wrapped });
      throw wrapped;
    }
  }

  public async disconnect(): Promise<void> {
    this.isDisconnecting = true;
    this.failPendingCommand(
      new ObdTransportError('DISCONNECTED', 'Bluetooth desconectado por el usuario.')
    );
    this.cleanupSubscriptions();

    if (this.driver) {
      try {
        await this.driver.disconnectDevice(this.deviceId);
      } catch {
        // Ignora fallo si el periférico ya estaba fuera de alcance
      }
    }

    this.setStatus('disconnected', { reason: 'Desconectado manualmente' });
  }

  public sendCommand(cmd: string, timeoutMs?: number): Promise<string> {
    const normalized = this.normalizeCommand(cmd);
    const effectiveTimeout = timeoutMs ?? this.commandTimeoutMs;

    return this.queue.enqueue(() => this.executeSingleCommand(normalized, effectiveTimeout));
  }

  private executeSingleCommand(command: string, timeoutMs: number): Promise<string> {
    if (!this.isConnected() || !this.driver) {
      return Promise.reject(
        new ObdTransportError(
          'NOT_CONNECTED',
          `No hay conexión Bluetooth activa para enviar "${command}".`,
          { command }
        )
      );
    }

    const activeDriver = this.driver;

    return new Promise<string>((resolve, reject) => {
      this.rxBuffer = '';

      const timer = setTimeout(() => {
        if (!this.pending) return;
        const partial = this.rxBuffer.trim();
        this.pending = null;
        this.rxBuffer = '';
        reject(
          new ObdTransportError(
            'TIMEOUT',
            `Timeout (${timeoutMs} ms) en Bluetooth para "${command}".${partial ? ` Parcial: ${partial}` : ''}`,
            { command }
          )
        );
      }, timeoutMs);

      this.pending = { command, resolve, reject, timer };

      activeDriver.writeText(this.deviceId, `${command}\r`).catch((err) => {
        if (!this.pending) return;
        clearTimeout(timer);
        this.pending = null;
        reject(
          new ObdTransportError(
            'WRITE_FAILED',
            `Error escribiendo "${command}" por Bluetooth.`,
            { command, cause: err }
          )
        );
      });
    });
  }

  private handleIncomingChunk(chunk: string): void {
    this.rxBuffer += chunk.replace(/\0/g, '');
    if (!this.pending) return;

    const promptIndex = this.rxBuffer.indexOf('>');
    if (promptIndex === -1) return;

    const rawResponse = this.rxBuffer.slice(0, promptIndex).trim();
    this.rxBuffer = this.rxBuffer.slice(promptIndex + 1);

    const active = this.pending;
    this.pending = null;
    clearTimeout(active.timer);
    active.resolve(rawResponse);
  }

  private failPendingCommand(error: Error): void {
    if (!this.pending) return;
    const active = this.pending;
    this.pending = null;
    clearTimeout(active.timer);
    active.reject(error);
  }

  private cleanupSubscriptions(): void {
    if (this.unsubscribeData) {
      try {
        this.unsubscribeData();
      } catch {
        // Sin efecto
      }
      this.unsubscribeData = null;
    }
    this.rxBuffer = '';
  }

  private async resolveDriver(): Promise<BluetoothLinkDriver> {
    if (this.driver) {
      return this.driver;
    }

    if (this.mode === 'classic_spp') {
      throw new ObdTransportError(
        'CONNECTION_FAILED',
        'Para Bluetooth Classic SPP (Android), inyecta un driver basado en react-native-bluetooth-classic o utiliza modo BLE.'
      );
    }

    this.driver = new BlePlxLinkDriver();
    return this.driver;
  }
}

/**
 * Driver concreto para `react-native-ble-plx`.
 * Auto-detecta perfiles GATT ELM327 estándar y fragmenta escrituras al MTU seguro de 20 bytes.
 */
export class BlePlxLinkDriver implements BluetoothLinkDriver {
  public readonly mode: BluetoothTransportMode = 'ble';

  // Tipado estructural ligero para evitar requerir binarios nativos durante pruebas en Node
  private manager: {
    connectToDevice(id: string): Promise<{
      discoverAllServicesAndCharacteristics(): Promise<unknown>;
      services(): Promise<Array<{ uuid: string }>>;
      characteristicsForService(
        serviceUuid: string
      ): Promise<
        Array<{
          uuid: string;
          isNotifiable?: boolean;
          isIndicatable?: boolean;
          isWritableWithResponse?: boolean;
          isWritableWithoutResponse?: boolean;
        }>
      >;
    }>;
    cancelDeviceConnection(id: string): Promise<unknown>;
    writeCharacteristicWithResponseForDevice(
      deviceId: string,
      serviceUuid: string,
      characteristicUuid: string,
      base64Value: string
    ): Promise<unknown>;
    writeCharacteristicWithoutResponseForDevice(
      deviceId: string,
      serviceUuid: string,
      characteristicUuid: string,
      base64Value: string
    ): Promise<unknown>;
    monitorCharacteristicForDevice(
      deviceId: string,
      serviceUuid: string,
      characteristicUuid: string,
      listener: (error: Error | null, char: { value?: string | null } | null) => void
    ): { remove(): void };
    onDeviceDisconnected(
      deviceId: string,
      listener: (error: Error | null) => void
    ): { remove(): void };
  } | null = null;

  private activeProfile: BleGattProfile | null = null;
  private writeWithResponse = true;

  public async connectDevice(deviceId: string): Promise<void> {
    const manager = await this.getManager();
    const device = await manager.connectToDevice(deviceId);
    await device.discoverAllServicesAndCharacteristics();

    const services = await device.services();
    const normalizedServices = new Set(services.map((s) => s.uuid.toLowerCase()));

    for (const profile of KNOWN_ELM327_BLE_PROFILES) {
      if (normalizedServices.has(profile.serviceUuid.toLowerCase())) {
        const chars = await device.characteristicsForService(profile.serviceUuid);
        const writeChar = chars.find(
          (c) => c.uuid.toLowerCase() === profile.writeCharacteristicUuid.toLowerCase()
        );
        this.writeWithResponse = Boolean(writeChar?.isWritableWithResponse ?? true);
        this.activeProfile = profile;
        return;
      }
    }

    // Fallback: intenta auto-descubrir cualquier servicio con características notify + write
    for (const service of services) {
      const chars = await device.characteristicsForService(service.uuid);
      const notifyChar = chars.find((c) => c.isNotifiable || c.isIndicatable);
      const writeChar = chars.find(
        (c) => c.isWritableWithResponse || c.isWritableWithoutResponse
      );
      if (notifyChar && writeChar) {
        this.writeWithResponse = Boolean(writeChar.isWritableWithResponse);
        this.activeProfile = {
          name: 'Auto-detected BLE UART',
          serviceUuid: service.uuid,
          notifyCharacteristicUuid: notifyChar.uuid,
          writeCharacteristicUuid: writeChar.uuid,
        };
        return;
      }
    }

    throw new ObdTransportError(
      'CONNECTION_FAILED',
      'El dispositivo BLE conectado no expone un servicio GATT compatible con ELM327.'
    );
  }

  public async disconnectDevice(deviceId: string): Promise<void> {
    if (!this.manager) return;
    this.activeProfile = null;
    await this.manager.cancelDeviceConnection(deviceId);
  }

  public async writeText(deviceId: string, asciiPayload: string): Promise<void> {
    if (!this.manager || !this.activeProfile) {
      throw new ObdTransportError('NOT_CONNECTED', 'Perfil GATT BLE no inicializado.');
    }

    // Fragmenta en bloques <= 20 bytes para máxima compatibilidad BLE 4.0
    for (let offset = 0; offset < asciiPayload.length; offset += BLE_SAFE_MTU_CHUNK_SIZE) {
      const slice = asciiPayload.slice(offset, offset + BLE_SAFE_MTU_CHUNK_SIZE);
      const encoded = asciiToBase64(slice);

      if (this.writeWithResponse) {
        await this.manager.writeCharacteristicWithResponseForDevice(
          deviceId,
          this.activeProfile.serviceUuid,
          this.activeProfile.writeCharacteristicUuid,
          encoded
        );
      } else {
        await this.manager.writeCharacteristicWithoutResponseForDevice(
          deviceId,
          this.activeProfile.serviceUuid,
          this.activeProfile.writeCharacteristicUuid,
          encoded
        );
      }
    }
  }

  public async subscribeData(
    deviceId: string,
    onData: (chunk: string) => void,
    onDisconnect: (error?: Error) => void
  ): Promise<() => void> {
    if (!this.manager || !this.activeProfile) {
      throw new ObdTransportError('NOT_CONNECTED', 'No se puede suscribir sin conexión BLE.');
    }

    const monitorSub = this.manager.monitorCharacteristicForDevice(
      deviceId,
      this.activeProfile.serviceUuid,
      this.activeProfile.notifyCharacteristicUuid,
      (error, characteristic) => {
        if (error) {
          onDisconnect(error);
          return;
        }
        if (characteristic?.value) {
          onData(base64ToAscii(characteristic.value));
        }
      }
    );

    const disconnectSub = this.manager.onDeviceDisconnected(deviceId, (error) => {
      onDisconnect(error ?? undefined);
    });

    return () => {
      monitorSub.remove();
      disconnectSub.remove();
    };
  }

  private async getManager() {
    if (this.manager) return this.manager;
    try {
      const mod = (await import('react-native-ble-plx')) as unknown as {
        BleManager: new () => NonNullable<BlePlxLinkDriver['manager']>;
      };
      this.manager = new mod.BleManager();
      return this.manager;
    } catch (err) {
      throw new ObdTransportError(
        'CONNECTION_FAILED',
        'Módulo nativo react-native-ble-plx no disponible. Compila con Expo Dev Client.',
        { cause: err }
      );
    }
  }
}

const BASE64_CHARS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Codificador Base64 puro en JS (compatible con Hermes/RN sin polyfill de Node Buffer) */
export function asciiToBase64(input: string): string {
  let output = '';
  let i = 0;
  while (i < input.length) {
    const c1 = input.charCodeAt(i++) & 0xff;
    const hasC2 = i < input.length;
    const c2 = hasC2 ? input.charCodeAt(i++) & 0xff : 0;
    const hasC3 = i < input.length;
    const c3 = hasC3 ? input.charCodeAt(i++) & 0xff : 0;

    const e1 = c1 >> 2;
    const e2 = ((c1 & 0x03) << 4) | (c2 >> 4);
    const e3 = hasC2 ? ((c2 & 0x0f) << 2) | (c3 >> 6) : 64;
    const e4 = hasC3 ? c3 & 0x3f : 64;

    output +=
      (BASE64_CHARS[e1] ?? '') +
      (BASE64_CHARS[e2] ?? '') +
      (e3 === 64 ? '=' : (BASE64_CHARS[e3] ?? '')) +
      (e4 === 64 ? '=' : (BASE64_CHARS[e4] ?? ''));
  }
  return output;
}

/** Decodificador Base64 puro en JS (compatible con Hermes/RN) */
export function base64ToAscii(base64: string): string {
  const clean = base64.replace(/[^A-Za-z0-9+/=]/g, '');
  let output = '';
  let i = 0;
  while (i < clean.length) {
    const e1 = BASE64_CHARS.indexOf(clean[i++] ?? '');
    const e2 = BASE64_CHARS.indexOf(clean[i++] ?? '');
    const c3 = clean[i++] ?? '=';
    const c4 = clean[i++] ?? '=';
    const e3 = c3 === '=' ? 64 : BASE64_CHARS.indexOf(c3);
    const e4 = c4 === '=' ? 64 : BASE64_CHARS.indexOf(c4);

    const b1 = (e1 << 2) | (e2 >> 4);
    output += String.fromCharCode(b1);

    if (e3 !== 64) {
      const b2 = ((e2 & 0x0f) << 4) | (e3 >> 2);
      output += String.fromCharCode(b2);
    }
    if (e4 !== 64) {
      const b3 = ((e3 & 0x03) << 6) | e4;
      output += String.fromCharCode(b3);
    }
  }
  return output;
}
