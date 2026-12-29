import type { TransportType } from '../transport/ObdTransport';
import { VEHICLE_ZONE_LABELS } from '../types/obd';
import type { UrgencyLevel } from '../types/obd';
import { ScanHistoryService } from './ScanHistoryService';
import type {
  MaintenanceActionType,
  ScanComparisonResult,
  ScanHistoryEntry,
} from './ScanHistoryService';

export interface ShareAdapter {
  share(payload: { title: string; message: string }): Promise<{ action?: string }>;
}

export interface ClipboardAdapter {
  setStringAsync(text: string): Promise<void>;
}

export interface PdfExportDriver {
  printToFileAsync(options: { html: string }): Promise<{ uri: string }>;
  shareFileAsync?(uri: string, dialogTitle?: string): Promise<void>;
}

export interface ShareReportResult {
  shared: boolean;
  channel: 'native_share' | 'clipboard_fallback' | 'text_only';
  title: string;
  text: string;
  message?: string;
}

export interface CopyReportResult {
  copied: boolean;
  text: string;
  message?: string;
}

export interface PdfExportResult {
  exported: boolean;
  uri?: string;
  reason?: 'EXPO_PRINT_NOT_INSTALLED' | 'EXPORT_FAILED';
  html: string;
  text: string;
  message?: string;
}

const URGENCY_LABELS: Record<UrgencyLevel, string> = {
  verde: 'VERDE (ÓPTIMO)',
  amarillo: 'AMARILLO (REVISAR PRONTO)',
  rojo: 'ROJO (URGENTE)',
};

const ACTION_TYPE_LABELS: Record<MaintenanceActionType, string> = {
  inspeccionado: 'INSPECCIONADO',
  limpiado: 'LIMPIADO',
  reemplazado: 'REEMPLAZADO',
};

const TRANSPORT_LABELS: Record<TransportType, string> = {
  wifi_tcp: 'ELM327 WiFi TCP',
  bluetooth_ble: 'ELM327 Bluetooth BLE',
  bluetooth_classic: 'ELM327 Bluetooth Classic SPP',
  mock_simulator: 'Simulador ELM327 (Modo Demo)',
};

let registeredOptionalClipboard: ClipboardAdapter | null = null;
let registeredOptionalPdfDriver: PdfExportDriver | null = null;

/**
 * Permite registrar un adaptador opcional (ej. `expo-clipboard`) sin romper el bundler Metro
 * cuando el paquete aún no está instalado.
 */
export function registerWorkshopClipboardAdapter(adapter: ClipboardAdapter | null): void {
  registeredOptionalClipboard = adapter;
}

/**
 * Permite registrar un driver PDF opcional (ej. `expo-print` + `expo-sharing`) al instalarlos.
 */
export function registerWorkshopPdfDriver(driver: PdfExportDriver | null): void {
  registeredOptionalPdfDriver = driver;
}

/**
 * Servicio Generador y Exportador de Reporte para Taller (`WorkshopReportService`).
 *
 * - Genera un reporte en texto plano limpio (`formatReportAsText`) listo para WhatsApp,
 *   correo o impresión en taller.
 * - Comparte vía diálogo nativo `Share` de React Native o copia al portapapeles.
 * - Incluye generador HTML y gancho extensible (`exportReportAsPdf`) para `expo-print` / `expo-sharing`.
 */
export class WorkshopReportService {
  private readonly shareAdapter?: ShareAdapter;
  private readonly clipboardAdapter?: ClipboardAdapter;
  private readonly pdfDriver?: PdfExportDriver;

  constructor(options?: {
    shareAdapter?: ShareAdapter;
    clipboardAdapter?: ClipboardAdapter;
    pdfDriver?: PdfExportDriver;
  }) {
    this.shareAdapter = options?.shareAdapter;
    this.clipboardAdapter = options?.clipboardAdapter;
    this.pdfDriver = options?.pdfDriver;
  }

  /**
   * Genera un reporte estructurado en texto plano limpio y legible para el taller.
   */
  public formatReportAsText(
    entry: ScanHistoryEntry,
    previousEntry?: ScanHistoryEntry | null,
    options?: { publicUrl?: string | null }
  ): string {
    return formatReportAsText(entry, previousEntry, options);
  }

  /**
   * Genera una versión HTML autocontenida del reporte lista para impresión o `expo-print`.
   */
  public formatReportAsHtml(
    entry: ScanHistoryEntry,
    previousEntry?: ScanHistoryEntry | null,
    options?: { publicUrl?: string | null }
  ): string {
    return formatReportAsHtml(entry, previousEntry, options);
  }

  /**
   * Abre el diálogo nativo de compartir (`Share` de React Native).
   * Si no está disponible el módulo nativo, intenta copiar al portapapeles o devuelve el texto listo.
   */
  public async shareWorkshopReport(
    entry: ScanHistoryEntry,
    previousEntry?: ScanHistoryEntry | null,
    options?: { publicUrl?: string | null }
  ): Promise<ShareReportResult> {
    const title = buildReportTitle(entry);
    const text = formatReportAsText(entry, previousEntry, options);

    try {
      const adapter = await this.resolveShareAdapter();
      if (adapter) {
        const res = await adapter.share({ title, message: text });
        const dismissed = res?.action === 'dismissedAction';
        return {
          shared: !dismissed,
          channel: 'native_share',
          title,
          text,
          message: dismissed ? 'Compartir cancelado por el usuario.' : 'Reporte compartido.',
        };
      }
    } catch (err) {
      // Fallback silencioso a portapapeles si Share falla
      const copied = await this.copyWorkshopReportToClipboard(entry, previousEntry);
      if (copied.copied) {
        return {
          shared: true,
          channel: 'clipboard_fallback',
          title,
          text,
          message: 'No se pudo abrir Share; reporte copiado al portapapeles.',
        };
      }
      return {
        shared: false,
        channel: 'text_only',
        title,
        text,
        message: err instanceof Error ? err.message : 'Reporte generado en texto plano.',
      };
    }

    const copied = await this.copyWorkshopReportToClipboard(entry, previousEntry);
    if (copied.copied) {
      return {
        shared: true,
        channel: 'clipboard_fallback',
        title,
        text,
        message: 'Reporte copiado al portapapeles.',
      };
    }

    return {
      shared: false,
      channel: 'text_only',
      title,
      text,
      message: 'Diálogo nativo no disponible en este entorno; texto generado listo para usar.',
    };
  }

  /**
   * Copia el reporte de taller al portapapeles (`expo-clipboard`, `navigator.clipboard` o adapter inyectado).
   */
  public async copyWorkshopReportToClipboard(
    entry: ScanHistoryEntry,
    previousEntry?: ScanHistoryEntry | null
  ): Promise<CopyReportResult> {
    const text = formatReportAsText(entry, previousEntry);
    const adapter = await this.resolveClipboardAdapter();

    if (!adapter) {
      return {
        copied: false,
        text,
        message: 'Portapapeles nativo no disponible en este entorno.',
      };
    }

    try {
      await adapter.setStringAsync(text);
      return {
        copied: true,
        text,
        message: 'Reporte copiado al portapapeles.',
      };
    } catch (err) {
      return {
        copied: false,
        text,
        message: err instanceof Error ? err.message : 'No se pudo copiar al portapapeles.',
      };
    }
  }

  /**
   * Gancho preparado para exportar el reporte como archivo PDF mediante `expo-print` y `expo-sharing`.
   * Si las librerías opcionales no están instaladas aún, responde sin fallar devolviendo HTML y texto.
   */
  public async exportReportAsPdf(
    entry: ScanHistoryEntry,
    previousEntry?: ScanHistoryEntry | null
  ): Promise<PdfExportResult> {
    const text = formatReportAsText(entry, previousEntry);
    const html = formatReportAsHtml(entry, previousEntry);
    const driver = await this.resolvePdfDriver();

    if (!driver) {
      return {
        exported: false,
        reason: 'EXPO_PRINT_NOT_INSTALLED',
        html,
        text,
        message:
          'Instala `expo-print` y `expo-sharing` para generar y compartir archivos PDF nativos.',
      };
    }

    try {
      const { uri } = await driver.printToFileAsync({ html });
      if (driver.shareFileAsync) {
        await driver.shareFileAsync(uri, buildReportTitle(entry));
      }
      return {
        exported: true,
        uri,
        html,
        text,
        message: `PDF generado en ${uri}`,
      };
    } catch (err) {
      return {
        exported: false,
        reason: 'EXPORT_FAILED',
        html,
        text,
        message: err instanceof Error ? err.message : 'Error generando archivo PDF.',
      };
    }
  }

  private async resolveShareAdapter(): Promise<ShareAdapter | null> {
    if (this.shareAdapter) {
      return this.shareAdapter;
    }

    // Web Share API en navegador (cuando está disponible)
    const webNav = (
      globalThis as {
        navigator?: { share?: (data: { title?: string; text?: string }) => Promise<void> };
      }
    ).navigator;
    if (typeof webNav?.share === 'function') {
      const webShare = webNav.share.bind(webNav);
      return {
        share: async (payload) => {
          await webShare({ title: payload.title, text: payload.message });
          return { action: 'sharedAction' };
        },
      };
    }

    try {
      const rn = (await import('react-native')) as unknown as {
        Share?: { share(content: { title?: string; message: string }): Promise<{ action?: string }> };
      };
      if (typeof rn.Share?.share === 'function') {
        const shareFn = rn.Share.share.bind(rn.Share);
        return {
          share: (payload) => shareFn(payload),
        };
      }
    } catch {
      // Fuera de entorno React Native (tests en Node)
    }
    return null;
  }

  private async resolveClipboardAdapter(): Promise<ClipboardAdapter | null> {
    if (this.clipboardAdapter) {
      return this.clipboardAdapter;
    }
    if (registeredOptionalClipboard) {
      return registeredOptionalClipboard;
    }

    const globalNav = (
      globalThis as { navigator?: { clipboard?: { writeText?: (s: string) => Promise<void> } } }
    ).navigator;
    if (typeof globalNav?.clipboard?.writeText === 'function') {
      const writeText = globalNav.clipboard.writeText.bind(globalNav.clipboard);
      return { setStringAsync: (text) => writeText(text) };
    }

    return null;
  }

  private async resolvePdfDriver(): Promise<PdfExportDriver | null> {
    if (this.pdfDriver) {
      return this.pdfDriver;
    }
    if (registeredOptionalPdfDriver) {
      return registeredOptionalPdfDriver;
    }
    return null;
  }
}

/**
 * Función pura y exportada directamente para generar el reporte de taller en texto plano.
 */
export function formatReportAsText(
  entry: ScanHistoryEntry,
  previousEntry?: ScanHistoryEntry | null,
  options?: { publicUrl?: string | null }
): string {
  const lines: string[] = [];
  const tel = entry.telemetrySnapshot;
  const totalTrim =
    tel.shortTermFuelTrimPct !== null && tel.longTermFuelTrimPct !== null
      ? roundTo(tel.shortTermFuelTrimPct + tel.longTermFuelTrimPct, 1)
      : tel.longTermFuelTrimPct ?? tel.shortTermFuelTrimPct ?? null;

  lines.push('==================================================');
  lines.push('OBDSYSTEM - REPORTE DE DIAGNÓSTICO PARA TALLER');
  lines.push('==================================================');
  lines.push(`Fecha del escaneo : ${formatTimestamp(entry.timestamp)}`);
  if (entry.vehicleLabel) {
    lines.push(`Vehículo          : ${entry.vehicleLabel}`);
  }
  lines.push(`VIN               : ${entry.vin ?? 'No disponible'}`);
  lines.push(
    `Canal OBD-II      : ${TRANSPORT_LABELS[entry.transportType]}${
      entry.scenarioId ? ` [Escenario: ${entry.scenarioId}]` : ''
    }`
  );
  lines.push(`Urgencia general  : ${URGENCY_LABELS[entry.overallUrgency]}`);
  lines.push(`Puntaje de salud  : ${entry.healthScore}/100`);
  lines.push('');
  lines.push('RESUMEN EJECUTIVO');
  lines.push(`  ${entry.resumenEjecutivo}`);
  lines.push('');

  lines.push('CÓDIGOS DE FALLA (DTC)');
  lines.push(
    `  Activos (Modo 03)    : ${
      entry.activeDtcs.length > 0 ? entry.activeDtcs.map((d) => d.code).join(', ') : 'Ninguno'
    }`
  );
  lines.push(
    `  Pendientes (Modo 07) : ${
      entry.pendingDtcs.length > 0 ? entry.pendingDtcs.map((d) => d.code).join(', ') : 'Ninguno'
    }`
  );
  lines.push('');

  lines.push('SENSORES CLAVE EN VIVO');
  lines.push(`  RPM                  : ${tel.rpm !== null ? `${tel.rpm} rpm` : 'N/D'}`);
  lines.push(
    `  Refrigerante (ECT)   : ${tel.coolantTempC !== null ? `${tel.coolantTempC} °C` : 'N/D'}`
  );
  lines.push(`  Velocidad            : ${tel.speedKmh !== null ? `${tel.speedKmh} km/h` : 'N/D'}`);
  lines.push(
    `  STFT (Corto plazo)   : ${
      tel.shortTermFuelTrimPct !== null ? `${formatSigned(tel.shortTermFuelTrimPct)}%` : 'N/D'
    }`
  );
  lines.push(
    `  LTFT (Largo plazo)   : ${
      tel.longTermFuelTrimPct !== null ? `${formatSigned(tel.longTermFuelTrimPct)}%` : 'N/D'
    }`
  );
  lines.push(
    `  Fuel Trim Total      : ${totalTrim !== null ? `${formatSigned(totalTrim)}%` : 'N/D'}`
  );
  lines.push(
    `  Flujo MAF            : ${
      tel.mafGramsPerSec !== null ? `${tel.mafGramsPerSec.toFixed(2)} g/s` : 'N/D'
    }`
  );
  lines.push(
    `  Voltaje de carga     : ${
      tel.controlModuleVoltageV !== null ? `${tel.controlModuleVoltageV.toFixed(2)} V` : 'N/D'
    }`
  );
  lines.push('');

  lines.push('HALLAZGOS CORRELACIONADOS Y PLAN DE ACCIÓN');
  entry.findings.forEach((finding, index) => {
    lines.push(`--------------------------------------------------`);
    lines.push(`${index + 1}. ${finding.titulo}`);
    lines.push(
      `   Zona: ${VEHICLE_ZONE_LABELS[finding.zonaPrincipal]} | Urgencia: ${
        URGENCY_LABELS[finding.planDeAccion.urgencia]
      } | Confianza: ${finding.confianzaPct}%`
    );
    if (finding.codigosRelacionados.length > 0) {
      lines.push(`   Códigos asociados: ${finding.codigosRelacionados.join(', ')}`);
    }
    lines.push(`   Diagnóstico: ${finding.explicacionClara}`);

    if (finding.evidenciaEnVivo.length > 0) {
      lines.push('   Evidencia en vivo:');
      for (const ev of finding.evidenciaEnVivo) {
        lines.push(`     - ${ev}`);
      }
    }

    lines.push('   [1] Inspeccionar primero:');
    for (const step of finding.planDeAccion.inspeccionarPrimero) {
      lines.push(`     - ${step}`);
    }

    lines.push('   [2] Se puede limpiar antes de reemplazar:');
    for (const step of finding.planDeAccion.sePuedeLimpiar) {
      lines.push(`     - ${step}`);
    }

    lines.push('   [3] Reemplazar si persiste:');
    for (const step of finding.planDeAccion.reemplazarSiPersiste) {
      lines.push(`     - ${step}`);
    }

    lines.push(`   [4] Consejo de conducción: ${finding.planDeAccion.consejoConduccion}`);
  });
  lines.push('');

  lines.push('BITÁCORA DE ACCIONES YA REALIZADAS');
  if (entry.maintenanceActions.length === 0) {
    lines.push('  Sin acciones de mantenimiento registradas todavía.');
  } else {
    for (const action of entry.maintenanceActions) {
      const zoneSuffix = action.zona ? ` (${VEHICLE_ZONE_LABELS[action.zona]})` : '';
      const noteSuffix = action.nota ? ` — Nota: ${action.nota}` : '';
      lines.push(
        `  - [${ACTION_TYPE_LABELS[action.type]}] ${formatTimestamp(action.date)} | ${
          action.componente
        }${zoneSuffix}${noteSuffix}`
      );
    }
  }
  lines.push('');

  if (previousEntry) {
    const comparison: ScanComparisonResult = ScanHistoryService.compareScans(entry, previousEntry);
    lines.push('COMPARATIVA ANTES VS. DESPUÉS (MISMO VEHÍCULO)');
    lines.push(`  Escaneo anterior : ${formatTimestamp(previousEntry.timestamp)}`);
    lines.push(`  Escaneo actual   : ${formatTimestamp(entry.timestamp)}`);
    lines.push(
      `  Urgencia         : ${URGENCY_LABELS[comparison.previousUrgency]} → ${
        URGENCY_LABELS[comparison.currentUrgency]
      }`
    );
    for (const summaryLine of comparison.summaryLines) {
      lines.push(`  - ${summaryLine}`);
    }
    lines.push('');
  }

  if (options?.publicUrl) {
    lines.push(`Enlace web taller : ${options.publicUrl}`);
    lines.push('');
  }

  lines.push('Generado por OBDSystem • Diagnóstico Automotriz Inteligente');
  return lines.join('\n');
}

/**
 * Genera una plantilla HTML limpia para exportación a PDF con `expo-print`.
 */
export function formatReportAsHtml(
  entry: ScanHistoryEntry,
  previousEntry?: ScanHistoryEntry | null,
  options?: { publicUrl?: string | null }
): string {
  const plainText = formatReportAsText(entry, previousEntry, options);
  const title = escapeHtml(buildReportTitle(entry));

  return [
    '<!DOCTYPE html>',
    '<html lang="es">',
    '<head>',
    '<meta charset="utf-8" />',
    `<title>${title}</title>`,
    '<style>',
    'body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; padding: 24px; line-height: 1.5; }',
    'h1 { font-size: 18px; margin-bottom: 12px; color: #0284c7; }',
    'pre { white-space: pre-wrap; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 16px; }',
    '</style>',
    '</head>',
    '<body>',
    `<h1>${title}</h1>`,
    `<pre>${escapeHtml(plainText)}</pre>`,
    '</body>',
    '</html>',
  ].join('\n');
}

function buildReportTitle(entry: ScanHistoryEntry): string {
  const vehicle = entry.vehicleLabel ?? entry.vin ?? 'Vehículo OBD-II';
  return `Reporte de Taller OBDSystem - ${vehicle}`;
}

function formatTimestamp(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function formatSigned(val: number): string {
  return `${val >= 0 ? '+' : ''}${val}`;
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
