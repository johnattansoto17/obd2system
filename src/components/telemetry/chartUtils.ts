import type { LiveTelemetrySnapshot } from '../../types/obd';

export interface TelemetryChartPoint {
  timestamp: number;
  rpm: number | null;
  stft: number | null;
  ltft: number | null;
  maf: number | null;
  coolantTempC: number | null;
  voltageV: number | null;
}

export interface ChartGeometry {
  width: number;
  height: number;
  paddingTop: number;
  paddingBottom: number;
  paddingLeft: number;
  paddingRight: number;
}

export interface AxisDomain {
  min: number;
  max: number;
}

export interface PlotCoordinate {
  x: number;
  y: number;
  value: number;
}

export const DEFAULT_HISTORY_LIMIT = 30;

/**
 * Agrega una instantánea de telemetría a un buffer circular inmutable de longitud máxima `maxPoints`.
 */
export function appendTelemetryHistory(
  history: readonly TelemetryChartPoint[],
  snapshot: LiveTelemetrySnapshot,
  maxPoints: number = DEFAULT_HISTORY_LIMIT
): TelemetryChartPoint[] {
  const nextPoint: TelemetryChartPoint = {
    timestamp: snapshot.capturedAt,
    rpm: snapshot.rpm,
    stft: snapshot.shortTermFuelTrimPct,
    ltft: snapshot.longTermFuelTrimPct,
    maf: snapshot.mafGramsPerSec,
    coolantTempC: snapshot.coolantTempC,
    voltageV: snapshot.controlModuleVoltageV,
  };

  const combined = [...history, nextPoint];
  if (combined.length <= maxPoints) {
    return combined;
  }
  return combined.slice(combined.length - maxPoints);
}

/**
 * Calcula un dominio `[min, max]` limpio para el eje Y combinando los valores observados
 * con límites mínimos sugeridos para evitar colapsos visuales en series planas.
 */
export function computeAxisDomain(
  seriesList: ReadonlyArray<readonly (number | null)[]>,
  options?: {
    floorMin?: number;
    ceilMax?: number;
    minSpan?: number;
    paddingRatio?: number;
  }
): AxisDomain {
  const numericValues: number[] = [];
  for (const series of seriesList) {
    for (const v of series) {
      if (v !== null && Number.isFinite(v)) {
        numericValues.push(v);
      }
    }
  }

  let min = options?.floorMin ?? (numericValues.length > 0 ? Math.min(...numericValues) : 0);
  let max = options?.ceilMax ?? (numericValues.length > 0 ? Math.max(...numericValues) : 100);

  if (numericValues.length > 0) {
    const dataMin = Math.min(...numericValues);
    const dataMax = Math.max(...numericValues);
    min = Math.min(min, dataMin);
    max = Math.max(max, dataMax);
  }

  const minSpan = options?.minSpan ?? 1;
  if (max - min < minSpan) {
    const mid = (min + max) / 2;
    min = mid - minSpan / 2;
    max = mid + minSpan / 2;
  }

  const pad = (max - min) * (options?.paddingRatio ?? 0.12);
  return {
    min: round2(min - pad),
    max: round2(max + pad),
  };
}

/**
 * Mapea un valor físico a coordenada Y en píxeles SVG dentro de la geometría del gráfico.
 */
export function valueToSvgY(
  value: number,
  domain: AxisDomain,
  geometry: ChartGeometry
): number {
  const plotHeight = geometry.height - geometry.paddingTop - geometry.paddingBottom;
  const span = domain.max - domain.min || 1;
  const normalized = (value - domain.min) / span;
  const clamped = Math.max(0, Math.min(1, normalized));
  return round2(geometry.paddingTop + plotHeight * (1 - clamped));
}

/**
 * Convierte una serie temporal (con posibles huecos `null`) en coordenadas `(x, y)` y paths SVG.
 */
export function buildSeriesPlot(
  values: readonly (number | null)[],
  domain: AxisDomain,
  geometry: ChartGeometry,
  maxSlots?: number
): {
  points: PlotCoordinate[];
  linePath: string;
  areaPath: string;
  lastPoint: PlotCoordinate | null;
} {
  const plotWidth = geometry.width - geometry.paddingLeft - geometry.paddingRight;
  const slotCount = Math.max(2, maxSlots ?? values.length);
  const baseY = geometry.height - geometry.paddingBottom;

  const points: PlotCoordinate[] = [];
  const segments: PlotCoordinate[][] = [];
  let currentSegment: PlotCoordinate[] = [];

  for (let i = 0; i < values.length; i += 1) {
    const val = values[i];
    if (val === null || val === undefined || !Number.isFinite(val)) {
      if (currentSegment.length > 0) {
        segments.push(currentSegment);
        currentSegment = [];
      }
      continue;
    }

    const ratio = values.length === 1 ? 1 : i / Math.max(1, slotCount - 1);
    const x = round2(geometry.paddingLeft + ratio * plotWidth);
    const y = valueToSvgY(val, domain, geometry);
    const coord: PlotCoordinate = { x, y, value: val };
    points.push(coord);
    currentSegment.push(coord);
  }

  if (currentSegment.length > 0) {
    segments.push(currentSegment);
  }

  const lineParts: string[] = [];
  const areaParts: string[] = [];

  for (const seg of segments) {
    if (seg.length === 0) continue;
    const first = seg[0]!;
    const last = seg[seg.length - 1]!;

    const lineCmd = seg
      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`)
      .join(' ');
    lineParts.push(lineCmd);

    if (seg.length >= 2) {
      areaParts.push(
        `${lineCmd} L ${last.x} ${baseY} L ${first.x} ${baseY} Z`
      );
    }
  }

  return {
    points,
    linePath: lineParts.join(' '),
    areaPath: areaParts.join(' '),
    lastPoint: points.length > 0 ? points[points.length - 1]! : null,
  };
}

/**
 * Calcula la dispersión pico-a-pico (estabilidad de ralentí) de una ventana reciente de RPM.
 */
export function computeRecentSpread(values: readonly (number | null)[], windowSize = 8): number | null {
  const recent = values
    .slice(-windowSize)
    .filter((v): v is number => v !== null && Number.isFinite(v));

  if (recent.length < 2) return null;
  return round2(Math.max(...recent) - Math.min(...recent));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
