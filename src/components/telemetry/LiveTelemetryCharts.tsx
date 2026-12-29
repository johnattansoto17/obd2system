import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Path,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import {
  buildSeriesPlot,
  computeAxisDomain,
  computeRecentSpread,
  valueToSvgY,
} from './chartUtils';
import type { ChartGeometry, TelemetryChartPoint } from './chartUtils';

interface LiveTelemetryChartsProps {
  history: readonly TelemetryChartPoint[];
  isLivePolling: boolean;
  onTogglePolling: () => void;
}

const CHART_GEOMETRY: ChartGeometry = {
  width: 312,
  height: 112,
  paddingTop: 12,
  paddingBottom: 14,
  paddingLeft: 34,
  paddingRight: 10,
};

/**
 * Panel de gráficas en vivo (RPM, STFT/LTFT, MAF) con bandas de referencia diagnóstica
 * + barras de rango térmico y eléctrico para detectar desviaciones de un vistazo.
 */
export function LiveTelemetryCharts({
  history,
  isLivePolling,
  onTogglePolling,
}: LiveTelemetryChartsProps) {
  const latest = history.length > 0 ? history[history.length - 1] : null;
  const maxSlots = Math.max(12, history.length);

  // Series individuales
  const rpmSeries = history.map((p) => p.rpm);
  const stftSeries = history.map((p) => p.stft);
  const ltftSeries = history.map((p) => p.ltft);
  const mafSeries = history.map((p) => p.maf);

  // Dominios seguros
  const rpmDomain = computeAxisDomain([rpmSeries], {
    floorMin: 500,
    ceilMax: 1200,
    minSpan: 300,
  });
  const trimDomain = computeAxisDomain([stftSeries, ltftSeries], {
    floorMin: -15,
    ceilMax: 25,
    minSpan: 20,
  });
  const mafDomain = computeAxisDomain([mafSeries], {
    floorMin: 0,
    ceilMax: 6,
    minSpan: 3,
  });

  // Geometrías de trazado
  const rpmPlot = buildSeriesPlot(rpmSeries, rpmDomain, CHART_GEOMETRY, maxSlots);
  const stftPlot = buildSeriesPlot(stftSeries, trimDomain, CHART_GEOMETRY, maxSlots);
  const ltftPlot = buildSeriesPlot(ltftSeries, trimDomain, CHART_GEOMETRY, maxSlots);
  const mafPlot = buildSeriesPlot(mafSeries, mafDomain, CHART_GEOMETRY, maxSlots);

  const rpmSpread = computeRecentSpread(rpmSeries);
  const isRpmUnstable = rpmSpread !== null && rpmSpread >= 50;

  const totalTrim =
    latest && latest.stft !== null && latest.ltft !== null
      ? Math.round((latest.stft + latest.ltft) * 10) / 10
      : null;
  const isTrimAbnormal = totalTrim !== null && Math.abs(totalTrim) >= 15;

  const isMafLowIdle =
    latest != null &&
    latest.maf !== null &&
    (latest.rpm === null || latest.rpm < 1200) &&
    latest.maf < 2.1;

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View style={styles.titleWrap}>
          <View
            style={[
              styles.liveDot,
              { backgroundColor: isLivePolling ? '#22C55E' : '#64748B' },
            ]}
          />
          <Text style={styles.sectionTitle}>Telemetría en Vivo</Text>
          <Text style={styles.samplesBadge}>{history.length} muestras</Text>
        </View>

        <Pressable onPress={onTogglePolling} style={styles.toggleBtn}>
          <Text style={styles.toggleText}>
            {isLivePolling ? 'Pausar' : 'Reanudar'}
          </Text>
        </Pressable>
      </View>

      {/* 1. Gráfica RPM */}
      <View style={styles.chartCard}>
        <View style={styles.cardTop}>
          <View>
            <Text style={styles.cardTitle}>RPM del Motor (PID 010C)</Text>
            <Text style={styles.cardSub}>Banda verde: ralentí nominal 650–950 rpm</Text>
          </View>
          <View style={styles.valueCol}>
            <Text style={styles.primaryValue}>
              {latest?.rpm !== null && latest?.rpm !== undefined ? `${latest.rpm} rpm` : '--'}
            </Text>
            {rpmSpread !== null ? (
              <Text
                style={[
                  styles.statusTag,
                  { color: isRpmUnstable ? '#F87171' : '#34D399' },
                ]}
              >
                {isRpmUnstable ? `Inestable (±${Math.round(rpmSpread / 2)})` : 'Ralentí estable'}
              </Text>
            ) : null}
          </View>
        </View>

        <Svg
          width="100%"
          height={CHART_GEOMETRY.height}
          viewBox={`0 0 ${CHART_GEOMETRY.width} ${CHART_GEOMETRY.height}`}
        >
          <Defs>
            <LinearGradient id="rpmGrad" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#38BDF8" stopOpacity="0.35" />
              <Stop offset="1" stopColor="#38BDF8" stopOpacity="0.02" />
            </LinearGradient>
          </Defs>

          <ReferenceBand
            minVal={650}
            maxVal={950}
            domain={rpmDomain}
            fill="rgba(34, 197, 94, 0.12)"
          />
          <YAxisTicks domain={rpmDomain} />

          {rpmPlot.areaPath ? <Path d={rpmPlot.areaPath} fill="url(#rpmGrad)" /> : null}
          {rpmPlot.linePath ? (
            <Path
              d={rpmPlot.linePath}
              stroke={isRpmUnstable ? '#F87171' : '#38BDF8'}
              strokeWidth={2.2}
              fill="none"
            />
          ) : null}
          {rpmPlot.lastPoint ? (
            <Circle
              cx={rpmPlot.lastPoint.x}
              cy={rpmPlot.lastPoint.y}
              r={4}
              fill={isRpmUnstable ? '#EF4444' : '#38BDF8'}
              stroke="#0B1120"
              strokeWidth={1.5}
            />
          ) : null}
        </Svg>
      </View>

      {/* 2. Gráfica Fuel Trim STFT + LTFT */}
      <View style={styles.chartCard}>
        <View style={styles.cardTop}>
          <View>
            <Text style={styles.cardTitle}>Ajuste de Combustible (STFT / LTFT)</Text>
            <View style={styles.legendRow}>
              <LegendDot color="#38BDF8" label={`STFT: ${formatSigned(latest?.stft)}%`} />
              <LegendDot color="#F59E0B" label={`LTFT: ${formatSigned(latest?.ltft)}%`} />
            </View>
          </View>
          <View style={styles.valueCol}>
            <Text
              style={[
                styles.primaryValue,
                { color: isTrimAbnormal ? '#FBBF24' : '#34D399' },
              ]}
            >
              {totalTrim !== null ? `Σ ${formatSigned(totalTrim)}%` : '--'}
            </Text>
            <Text style={styles.statusTag}>
              {isTrimAbnormal ? 'Fuera de ±10%' : 'Rango óptimo'}
            </Text>
          </View>
        </View>

        <Svg
          width="100%"
          height={CHART_GEOMETRY.height}
          viewBox={`0 0 ${CHART_GEOMETRY.width} ${CHART_GEOMETRY.height}`}
        >
          <ReferenceBand
            minVal={-10}
            maxVal={10}
            domain={trimDomain}
            fill="rgba(34, 197, 94, 0.12)"
          />
          {/* Línea base estequiométrica 0% */}
          <Line
            x1={CHART_GEOMETRY.paddingLeft}
            x2={CHART_GEOMETRY.width - CHART_GEOMETRY.paddingRight}
            y1={valueToSvgY(0, trimDomain, CHART_GEOMETRY)}
            y2={valueToSvgY(0, trimDomain, CHART_GEOMETRY)}
            stroke="#475569"
            strokeWidth={1}
            strokeDasharray="4 4"
          />
          <YAxisTicks domain={trimDomain} suffix="%" />

          {ltftPlot.linePath ? (
            <Path d={ltftPlot.linePath} stroke="#F59E0B" strokeWidth={2.2} fill="none" />
          ) : null}
          {stftPlot.linePath ? (
            <Path d={stftPlot.linePath} stroke="#38BDF8" strokeWidth={2} fill="none" />
          ) : null}

          {ltftPlot.lastPoint ? (
            <Circle
              cx={ltftPlot.lastPoint.x}
              cy={ltftPlot.lastPoint.y}
              r={3.8}
              fill="#F59E0B"
              stroke="#0B1120"
              strokeWidth={1.2}
            />
          ) : null}
          {stftPlot.lastPoint ? (
            <Circle
              cx={stftPlot.lastPoint.x}
              cy={stftPlot.lastPoint.y}
              r={3.8}
              fill="#38BDF8"
              stroke="#0B1120"
              strokeWidth={1.2}
            />
          ) : null}
        </Svg>
      </View>

      {/* 3. Gráfica Flujo MAF */}
      <View style={styles.chartCard}>
        <View style={styles.cardTop}>
          <View>
            <Text style={styles.cardTitle}>Flujo de Aire Masivo MAF (PID 0110)</Text>
            <Text style={styles.cardSub}>Banda verde: ralentí típico 2.2–4.5 g/s</Text>
          </View>
          <View style={styles.valueCol}>
            <Text
              style={[
                styles.primaryValue,
                { color: isMafLowIdle ? '#FBBF24' : '#C4B5FD' },
              ]}
            >
              {latest?.maf !== null && latest?.maf !== undefined
                ? `${latest.maf.toFixed(2)} g/s`
                : '--'}
            </Text>
            <Text
              style={[
                styles.statusTag,
                { color: isMafLowIdle ? '#FBBF24' : '#94A3B8' },
              ]}
            >
              {isMafLowIdle ? 'Lectura baja (revisar MAF)' : 'Flujo normal'}
            </Text>
          </View>
        </View>

        <Svg
          width="100%"
          height={CHART_GEOMETRY.height}
          viewBox={`0 0 ${CHART_GEOMETRY.width} ${CHART_GEOMETRY.height}`}
        >
          <Defs>
            <LinearGradient id="mafGrad" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#A78BFA" stopOpacity="0.35" />
              <Stop offset="1" stopColor="#A78BFA" stopOpacity="0.02" />
            </LinearGradient>
          </Defs>

          <ReferenceBand
            minVal={2.2}
            maxVal={4.5}
            domain={mafDomain}
            fill="rgba(34, 197, 94, 0.12)"
          />
          <YAxisTicks domain={mafDomain} />

          {mafPlot.areaPath ? <Path d={mafPlot.areaPath} fill="url(#mafGrad)" /> : null}
          {mafPlot.linePath ? (
            <Path
              d={mafPlot.linePath}
              stroke={isMafLowIdle ? '#F59E0B' : '#A78BFA'}
              strokeWidth={2.2}
              fill="none"
            />
          ) : null}
          {mafPlot.lastPoint ? (
            <Circle
              cx={mafPlot.lastPoint.x}
              cy={mafPlot.lastPoint.y}
              r={4}
              fill={isMafLowIdle ? '#F59E0B' : '#A78BFA'}
              stroke="#0B1120"
              strokeWidth={1.5}
            />
          ) : null}
        </Svg>
      </View>

      {/* 4. Barras compactas de Refrigerante y Voltaje */}
      <View style={styles.gaugesRow}>
        <RangeGaugeCard
          label="Refrigerante (0105)"
          valueText={
            latest?.coolantTempC !== null && latest?.coolantTempC !== undefined
              ? `${latest.coolantTempC} °C`
              : '--'
          }
          ratio={
            latest?.coolantTempC !== null && latest?.coolantTempC !== undefined
              ? clamp01((latest.coolantTempC - 40) / 80)
              : 0
          }
          barColor={
            (latest?.coolantTempC ?? 90) >= 106
              ? '#EF4444'
              : (latest?.coolantTempC ?? 90) < 75
                ? '#F59E0B'
                : '#22C55E'
          }
          safeHint="Óptimo: 85–102 °C"
        />

        <RangeGaugeCard
          label="Voltaje Carga (0142)"
          valueText={
            latest?.voltageV !== null && latest?.voltageV !== undefined
              ? `${latest.voltageV.toFixed(2)} V`
              : '--'
          }
          ratio={
            latest?.voltageV !== null && latest?.voltageV !== undefined
              ? clamp01((latest.voltageV - 10) / 6)
              : 0
          }
          barColor={
            latest?.voltageV !== null &&
            latest?.voltageV !== undefined &&
            (latest.voltageV < 12.8 || latest.voltageV > 15.1)
              ? '#EF4444'
              : '#22C55E'
          }
          safeHint="Óptimo: 13.5–14.6 V"
        />
      </View>
    </View>
  );
}

function ReferenceBand({
  minVal,
  maxVal,
  domain,
  fill,
}: {
  minVal: number;
  maxVal: number;
  domain: { min: number; max: number };
  fill: string;
}) {
  const topY = valueToSvgY(maxVal, domain, CHART_GEOMETRY);
  const bottomY = valueToSvgY(minVal, domain, CHART_GEOMETRY);
  const height = Math.max(2, bottomY - topY);

  return (
    <Rect
      x={CHART_GEOMETRY.paddingLeft}
      y={topY}
      width={CHART_GEOMETRY.width - CHART_GEOMETRY.paddingLeft - CHART_GEOMETRY.paddingRight}
      height={height}
      fill={fill}
    />
  );
}

function YAxisTicks({
  domain,
  suffix = '',
}: {
  domain: { min: number; max: number };
  suffix?: string;
}) {
  const mid = Math.round(((domain.min + domain.max) / 2) * 10) / 10;
  const ticks = [
    { val: Math.round(domain.max * 10) / 10, y: CHART_GEOMETRY.paddingTop + 4 },
    {
      val: mid,
      y:
        CHART_GEOMETRY.paddingTop +
        (CHART_GEOMETRY.height - CHART_GEOMETRY.paddingTop - CHART_GEOMETRY.paddingBottom) / 2 +
        3,
    },
    { val: Math.round(domain.min * 10) / 10, y: CHART_GEOMETRY.height - CHART_GEOMETRY.paddingBottom },
  ];

  return (
    <>
      {ticks.map((t, idx) => (
        <React.Fragment key={`tick-${idx}`}>
          <Line
            x1={CHART_GEOMETRY.paddingLeft}
            x2={CHART_GEOMETRY.width - CHART_GEOMETRY.paddingRight}
            y1={t.y - 3}
            y2={t.y - 3}
            stroke="#1E293B"
            strokeWidth={1}
          />
          <SvgText
            x={CHART_GEOMETRY.paddingLeft - 4}
            y={t.y}
            fill="#64748B"
            fontSize={9}
            textAnchor="end"
          >
            {`${t.val}${suffix}`}
          </SvgText>
        </React.Fragment>
      ))}
    </>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendSwatch, { backgroundColor: color }]} />
      <Text style={styles.cardSub}>{label}</Text>
    </View>
  );
}

function RangeGaugeCard({
  label,
  valueText,
  ratio,
  barColor,
  safeHint,
}: {
  label: string;
  valueText: string;
  ratio: number;
  barColor: string;
  safeHint: string;
}) {
  return (
    <View style={styles.gaugeCard}>
      <Text style={styles.gaugeLabel}>{label}</Text>
      <Text style={styles.gaugeValue}>{valueText}</Text>
      <View style={styles.gaugeTrack}>
        <View
          style={[
            styles.gaugeFill,
            { width: `${Math.round(ratio * 100)}%`, backgroundColor: barColor },
          ]}
        />
      </View>
      <Text style={styles.gaugeHint}>{safeHint}</Text>
    </View>
  );
}

function formatSigned(val: number | null | undefined): string {
  if (val === null || val === undefined) return '--';
  const rounded = Math.round(val * 10) / 10;
  return `${rounded >= 0 ? '+' : ''}${rounded}`;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

const styles = StyleSheet.create({
  container: { gap: 10 },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  titleWrap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  liveDot: { width: 8, height: 8, borderRadius: 4 },
  sectionTitle: { color: '#F8FAFC', fontSize: 16, fontWeight: '700' },
  samplesBadge: { color: '#64748B', fontSize: 11 },
  toggleBtn: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  toggleText: { color: '#38BDF8', fontSize: 12, fontWeight: '700' },
  chartCard: {
    backgroundColor: '#111827',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1F2937',
    padding: 12,
    gap: 6,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  cardTitle: { color: '#F1F5F9', fontSize: 13, fontWeight: '700' },
  cardSub: { color: '#94A3B8', fontSize: 11, marginTop: 2 },
  valueCol: { alignItems: 'flex-end' },
  primaryValue: { color: '#F8FAFC', fontSize: 15, fontWeight: '800' },
  statusTag: { color: '#94A3B8', fontSize: 11, fontWeight: '600', marginTop: 1 },
  legendRow: { flexDirection: 'row', gap: 10, marginTop: 3 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendSwatch: { width: 8, height: 8, borderRadius: 4 },
  gaugesRow: { flexDirection: 'row', gap: 10 },
  gaugeCard: {
    flex: 1,
    backgroundColor: '#111827',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1F2937',
    padding: 12,
    gap: 5,
  },
  gaugeLabel: { color: '#94A3B8', fontSize: 11, fontWeight: '600' },
  gaugeValue: { color: '#F8FAFC', fontSize: 16, fontWeight: '800' },
  gaugeTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: '#1E293B',
    overflow: 'hidden',
  },
  gaugeFill: { height: '100%', borderRadius: 3 },
  gaugeHint: { color: '#64748B', fontSize: 10 },
});
