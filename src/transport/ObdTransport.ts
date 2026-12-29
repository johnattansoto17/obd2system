/**
 * Capa de Transporte Abstracta (Transport Layer) para comunicación ELM327 / OBD-II.
 *
 * Garantiza una interfaz única independiente del canal físico:
 * - WiFi TCP Socket (192.168.0.10:35000)
 * - Bluetooth BLE / Classic Serial SPP
 * - Simulador Mock en memoria (Modo Demo / Pruebas)
 */

export type TransportStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

export type TransportType =
  | 'wifi_tcp'
  | 'bluetooth_ble'
  | 'bluetooth_classic'
  | 'mock_simulator';

export interface TransportStatusEvent {
  status: TransportStatus;
  previousStatus: TransportStatus;
  timestamp: number;
  reason?: string;
  error?: Error;
}

export type TransportStatusListener = (event: TransportStatusEvent) => void;

export type ObdTransportErrorCode =
  | 'NOT_CONNECTED'
  | 'CONNECTION_FAILED'
  | 'TIMEOUT'
  | 'WRITE_FAILED'
  | 'PROTOCOL_INTERRUPTED'
  | 'DISCONNECTED';

export class ObdTransportError extends Error {
  public readonly code: ObdTransportErrorCode;
  public readonly command?: string;
  public readonly originalCause?: unknown;

  constructor(
    code: ObdTransportErrorCode,
    message: string,
    options?: { command?: string; cause?: unknown }
  ) {
    super(message);
    this.name = 'ObdTransportError';
    this.code = code;
    this.command = options?.command;
    this.originalCause = options?.cause;
  }
}

/**
 * Contrato común que toda implementación de transporte OBD-II debe cumplir.
 */
export interface ObdTransport {
  readonly id: string;
  readonly name: string;
  readonly type: TransportType;

  /** Establece la conexión física o virtual con el adaptador ELM327 */
  connect(): Promise<void>;

  /** Cierra la conexión liberando sockets, suscripciones y timers */
  disconnect(): Promise<void>;

  /**
   * Envía un comando AT o PID OBD-II al adaptador (agrega `\r` si falta)
   * y retorna la respuesta cruda recibida hasta el prompt `>` del ELM327.
   */
  sendCommand(cmd: string, timeoutMs?: number): Promise<string>;

  /**
   * Suscribe un listener a cambios de estado del enlace de transporte.
   * Retorna una función `unsubscribe()` para limpiar la suscripción.
   */
  onStatusChange(listener: TransportStatusListener): () => void;

  /** Estado actual del transporte */
  getStatus(): TransportStatus;

  /** Atajo booleano para comprobar conexión activa */
  isConnected(): boolean;
}

/**
 * Cola FIFO estrictamente secuencial (mutex asíncrono).
 *
 * El chip ELM327 es half-duplex: si se envía un comando antes de recibir el
 * prompt `>` del comando anterior, el adaptador aborta la lectura y responde
 * `STOPPED`. Esta cola serializa todas las llamadas a `sendCommand`.
 */
export class AsyncCommandQueue {
  private tail: Promise<void> = Promise.resolve();

  public enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.tail.then(task, task);
    // Mantiene la cadena viva aunque una tarea previa falle
    this.tail = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }
}

/**
 * Clase base utilitaria para centralizar manejo de estado, listeners y
 * normalización de comandos en las implementaciones de `ObdTransport`.
 */
export abstract class BaseObdTransport implements ObdTransport {
  public readonly id: string;
  public readonly name: string;
  public readonly type: TransportType;

  protected status: TransportStatus = 'disconnected';
  protected readonly queue = new AsyncCommandQueue();
  private readonly listeners = new Set<TransportStatusListener>();

  constructor(config: { id: string; name: string; type: TransportType }) {
    this.id = config.id;
    this.name = config.name;
    this.type = config.type;
  }

  public abstract connect(): Promise<void>;
  public abstract disconnect(): Promise<void>;
  public abstract sendCommand(cmd: string, timeoutMs?: number): Promise<string>;

  public getStatus(): TransportStatus {
    return this.status;
  }

  public isConnected(): boolean {
    return this.status === 'connected';
  }

  public onStatusChange(listener: TransportStatusListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  protected setStatus(
    nextStatus: TransportStatus,
    details?: { reason?: string; error?: Error }
  ): void {
    if (this.status === nextStatus && !details?.error) {
      return;
    }
    const previousStatus = this.status;
    this.status = nextStatus;

    const event: TransportStatusEvent = {
      status: nextStatus,
      previousStatus,
      timestamp: Date.now(),
      reason: details?.reason,
      error: details?.error,
    };

    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Evita que un error en un listener de UI rompa el transporte
      }
    }
  }

  /**
   * Normaliza un comando ELM327 removiendo saltos de línea espurios.
   * Nunca enviamos `\n` porque clones ELM327 lo interpretan como repetición del comando.
   */
  protected normalizeCommand(cmd: string): string {
    return cmd.replace(/[\r\n]+/g, '').trim().toUpperCase();
  }
}
