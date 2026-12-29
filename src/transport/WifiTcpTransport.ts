import {
  BaseObdTransport,
  ObdTransportError,
} from './ObdTransport';

/**
 * Interfaz mínima de socket TCP compatible con `react-native-tcp-socket`.
 * Permite inyectar un factory mock en pruebas unitarias sin depender de binarios nativos.
 */
export interface TcpSocketLike {
  on(event: 'data', listener: (chunk: string | Uint8Array) => void): void;
  on(event: 'error', listener: (err: Error) => void): void;
  on(event: 'close', listener: (hadError?: boolean) => void): void;
  write(data: string, encoding?: string): boolean | void;
  destroy(): void;
  end?(): void;
}

export interface TcpSocketFactory {
  createConnection(
    options: { host: string; port: number; timeout?: number },
    onConnect: () => void
  ): TcpSocketLike;
}

export interface WifiTcpTransportOptions {
  /** IP por defecto de adaptadores ELM327 WiFi (Panlong, Vgate, Konnwei) */
  host?: string;
  /** Puerto TCP estándar ELM327 WiFi */
  port?: number;
  connectTimeoutMs?: number;
  commandTimeoutMs?: number;
  /** Factory opcional para pruebas o librerías TCP alternativas */
  socketFactory?: TcpSocketFactory;
}

interface PendingCommand {
  command: string;
  resolve: (value: string) => void;
  reject: (reason: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

const DEFAULT_WIFI_HOST = '192.168.0.10';
const DEFAULT_WIFI_PORT = 35000;
const DEFAULT_CONNECT_TIMEOUT_MS = 8000;
const DEFAULT_COMMAND_TIMEOUT_MS = 5000;

/**
 * Transporte WiFi TCP directo para escáneres ELM327 WiFi (ej. Panlong WiFi).
 *
 * Se conecta al endpoint TCP `192.168.0.10:35000`, encola comandos uno a uno
 * (half-duplex) y acumula fragmentos del stream hasta detectar el prompt `>`.
 */
export class WifiTcpTransport extends BaseObdTransport {
  public readonly host: string;
  public readonly port: number;

  private readonly connectTimeoutMs: number;
  private readonly commandTimeoutMs: number;
  private readonly socketFactory?: TcpSocketFactory;

  private socket: TcpSocketLike | null = null;
  private rxBuffer = '';
  private pending: PendingCommand | null = null;
  private isDisconnecting = false;

  constructor(options: WifiTcpTransportOptions = {}) {
    const host = options.host ?? DEFAULT_WIFI_HOST;
    const port = options.port ?? DEFAULT_WIFI_PORT;
    super({
      id: `wifi-tcp-${host}:${port}`,
      name: `ELM327 WiFi (${host}:${port})`,
      type: 'wifi_tcp',
    });

    this.host = host;
    this.port = port;
    this.connectTimeoutMs = options.connectTimeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS;
    this.commandTimeoutMs = options.commandTimeoutMs ?? DEFAULT_COMMAND_TIMEOUT_MS;
    this.socketFactory = options.socketFactory;
  }

  public async connect(): Promise<void> {
    if (this.status === 'connected') {
      return;
    }

    this.isDisconnecting = false;
    this.rxBuffer = '';
    this.setStatus('connecting', { reason: `Conectando a ${this.host}:${this.port}` });

    const factory = await this.resolveSocketFactory();

    await new Promise<void>((resolve, reject) => {
      let settled = false;

      const connectTimer = setTimeout(() => {
        if (settled) return;
        settled = true;
        this.cleanupSocket();
        const timeoutErr = new ObdTransportError(
          'TIMEOUT',
          `Tiempo agotado (${this.connectTimeoutMs} ms) conectando al escáner WiFi en ${this.host}:${this.port}. Verifica que tu teléfono esté conectado al WiFi del adaptador ELM327.`
        );
        this.setStatus('error', { reason: timeoutErr.message, error: timeoutErr });
        reject(timeoutErr);
      }, this.connectTimeoutMs);

      try {
        // Nota iOS: no pasar `timeout` corto a createConnection porque react-native-tcp-socket
        // lo usa como idle timeout; controlamos el timeout de conexión con `connectTimer`.
        const client = factory.createConnection(
          { host: this.host, port: this.port },
          () => {
            if (settled) return;
            settled = true;
            clearTimeout(connectTimer);
            this.socket = client;
            this.setStatus('connected', { reason: `Conectado a ${this.host}:${this.port}` });
            resolve();
          }
        );

        this.socket = client;

        client.on('data', (chunk) => {
          this.handleIncomingData(chunk);
        });

        client.on('error', (err) => {
          if (!settled) {
            settled = true;
            clearTimeout(connectTimer);
            this.cleanupSocket();
            const connErr = new ObdTransportError(
              'CONNECTION_FAILED',
              `Error de socket TCP en ${this.host}:${this.port}: ${err.message}`,
              { cause: err }
            );
            this.setStatus('error', { reason: connErr.message, error: connErr });
            reject(connErr);
            return;
          }

          this.failPendingCommand(
            new ObdTransportError('DISCONNECTED', `Error de conexión WiFi: ${err.message}`, {
              cause: err,
            })
          );
          this.cleanupSocket();
          this.setStatus('error', { reason: err.message, error: err });
        });

        client.on('close', () => {
          if (!settled) {
            settled = true;
            clearTimeout(connectTimer);
            const closeErr = new ObdTransportError(
              'CONNECTION_FAILED',
              'El adaptador WiFi cerró la conexión antes de establecer el enlace.'
            );
            this.cleanupSocket();
            this.setStatus('error', { reason: closeErr.message, error: closeErr });
            reject(closeErr);
            return;
          }

          this.failPendingCommand(
            new ObdTransportError('DISCONNECTED', 'Socket TCP cerrado por el adaptador ELM327.')
          );
          this.cleanupSocket();
          if (!this.isDisconnecting) {
            this.setStatus('disconnected', { reason: 'Conexión WiFi cerrada remotamente' });
          }
        });
      } catch (err) {
        if (!settled) {
          settled = true;
          clearTimeout(connectTimer);
          const wrapped = new ObdTransportError(
            'CONNECTION_FAILED',
            `No se pudo crear el socket TCP: ${err instanceof Error ? err.message : String(err)}`,
            { cause: err }
          );
          this.setStatus('error', { reason: wrapped.message, error: wrapped });
          reject(wrapped);
        }
      }
    });
  }

  public async disconnect(): Promise<void> {
    this.isDisconnecting = true;
    this.failPendingCommand(
      new ObdTransportError('DISCONNECTED', 'Transporte WiFi desconectado por el usuario.')
    );
    this.cleanupSocket();
    this.setStatus('disconnected', { reason: 'Desconectado manualmente' });
  }

  public sendCommand(cmd: string, timeoutMs?: number): Promise<string> {
    const normalized = this.normalizeCommand(cmd);
    const effectiveTimeout = timeoutMs ?? this.commandTimeoutMs;

    return this.queue.enqueue(() => this.executeSingleCommand(normalized, effectiveTimeout));
  }

  private executeSingleCommand(command: string, timeoutMs: number): Promise<string> {
    if (!this.isConnected() || !this.socket) {
      return Promise.reject(
        new ObdTransportError(
          'NOT_CONNECTED',
          `No hay conexión WiFi activa para enviar el comando "${command}".`,
          { command }
        )
      );
    }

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
            `Timeout (${timeoutMs} ms) esperando prompt '>' para "${command}".${partial ? ` Parcial: ${partial}` : ''}`,
            { command }
          )
        );
      }, timeoutMs);

      this.pending = { command, resolve, reject, timer };

      try {
        // ELM327 espera únicamente Carriage Return (\r), nunca \r\n.
        // Algunos adaptadores/drivers iOS prefieren escritura sin especificar 'ascii'.
        this.socket?.write(`${command}\r`);
      } catch (err) {
        clearTimeout(timer);
        this.pending = null;
        reject(
          new ObdTransportError(
            'WRITE_FAILED',
            `Error enviando "${command}" por socket TCP.`,
            { command, cause: err }
          )
        );
      }
    });
  }

  private handleIncomingData(chunk: string | Uint8Array): void {
    const text = typeof chunk === 'string' ? chunk : decodeAscii(chunk);
    // Elimina bytes NUL ocasionales enviados por adaptadores clones tras reset ATZ
    this.rxBuffer += text.replace(/\0/g, '');

    if (!this.pending) {
      return;
    }

    const promptIndex = this.rxBuffer.indexOf('>');
    if (promptIndex === -1) {
      return;
    }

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

  private cleanupSocket(): void {
    if (this.socket) {
      try {
        this.socket.destroy();
      } catch {
        // Ignora errores de limpieza en socket ya cerrado
      }
      this.socket = null;
    }
    this.rxBuffer = '';
  }

  private async resolveSocketFactory(): Promise<TcpSocketFactory> {
    if (this.socketFactory) {
      return this.socketFactory;
    }

    try {
      // Carga diferida para evitar fallo en entornos web/test sin módulo nativo
      const mod = (await import('react-native-tcp-socket')) as unknown as {
        default?: TcpSocketFactory;
        createConnection?: TcpSocketFactory['createConnection'];
      };
      const resolved = mod.default ?? (mod as unknown as TcpSocketFactory);
      if (typeof resolved?.createConnection !== 'function') {
        throw new Error('react-native-tcp-socket no expone createConnection()');
      }
      return resolved;
    } catch (err) {
      throw new ObdTransportError(
        'CONNECTION_FAILED',
        'Módulo nativo react-native-tcp-socket no disponible. Compila con Expo Dev Client (expo prebuild / run:ios / run:android).',
        { cause: err }
      );
    }
  }
}

function decodeAscii(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += String.fromCharCode(bytes[i] ?? 0);
  }
  return out;
}
