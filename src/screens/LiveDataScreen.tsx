import React, { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AppIcon } from '../components/common/AppIcon';
import { LiveTelemetryCharts } from '../components/telemetry/LiveTelemetryCharts';
import { useDiagnosticStore } from '../store/useDiagnosticStore';
import { COLORS, FONT_FAMILY, RADIUS } from '../theme/tokens';
import type { PidCode } from '../types/obd';

interface LiveDataScreenProps {
  onBack: () => void;
  onOpenGauges: () => void;
  onOpenSensors: () => void;
}

const LIVE_KPI_PIDS: Array<{ pid: PidCode; title: string; unit: string; color: string }> = [
  { pid: '010C', title: 'RPM', unit: 'rpm', color: COLORS.accent },
  { pid: '0105', title: 'REFRIGERANTE', unit: '°C', color: COLORS.ok },
  { pid: '0142', title: 'VOLTAJE', unit: 'V', color: COLORS.accent },
  { pid: '0110', title: 'MAF', unit: 'g/s', color: COLORS.steel },
  { pid: '0106', title: 'STFT B1', unit: '%', color: COLORS.warn },
  { pid: '0107', title: 'LTFT B1', unit: '%', color: COLORS.warn },
];

export function LiveDataScreen({
  onBack,
  onOpenGauges,
  onOpenSensors,
}: LiveDataScreenProps) {
  const {
    telemetryHistory,
    sensorReadings,
    sensorStats,
    isLivePolling,
    activeAdapterName,
    activeTransportType,
    statsNotice,
    startLivePolling,
    stopLivePolling,
    resetSensorStats,
    clearStatsNotice,
  } = useDiagnosticStore();

  useEffect(() => {
    startLivePolling(1000);
    return () => {
      stopLivePolling();
    };
  }, [startLivePolling, stopLivePolling]);

  const isDemo = activeTransportType === 'mock_simulator';

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.inner}>
        <View style={styles.topRow}>
          <Pressable style={styles.backBtn} onPress={onBack}>
            <AppIcon name="arrowLeft" size={14} color={COLORS.textSecondary} />
            <Text style={styles.backText}>Menú</Text>
          </Pressable>
          <View style={styles.navPills}>
            <Pressable style={styles.navPill} onPress={onOpenGauges}>
              <Text style={styles.navPillText}>Tablero</Text>
            </Pressable>
            <Pressable style={styles.navPill} onPress={onOpenSensors}>
              <Text style={styles.navPillText}>Sensores</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.headerCard}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Datos en tiempo real</Text>
            <Text style={styles.subtitle}>
              {isDemo ? 'Simulador · ' : ''}
              {activeAdapterName ?? 'Sin adaptador'} · {telemetryHistory.length} muestras
            </Text>
          </View>
          <View style={styles.headerBtns}>
            <Pressable
              style={[styles.ctrlBtn, isLivePolling && styles.ctrlBtnPause]}
              onPress={() => (isLivePolling ? stopLivePolling() : startLivePolling(1000))}
            >
              <AppIcon
                name={isLivePolling ? 'pause' : 'play'}
                size={12}
                color={COLORS.textPrimary}
              />
              <Text style={styles.ctrlBtnText}>{isLivePolling ? 'Pausar' : 'Reanudar'}</Text>
            </Pressable>
            <Pressable style={styles.ctrlBtnGhost} onPress={resetSensorStats}>
              <AppIcon name="refresh" size={12} color={COLORS.textSecondary} />
              <Text style={styles.ctrlBtnGhostText}>Limpiar</Text>
            </Pressable>
          </View>
        </View>

        {statsNotice ? (
          <Pressable style={styles.noticeBox} onPress={clearStatsNotice}>
            <AppIcon name="check" size={13} color={COLORS.ok} />
            <Text style={styles.noticeText}>{statsNotice}</Text>
          </Pressable>
        ) : null}

        <View style={styles.kpiGrid}>
          {LIVE_KPI_PIDS.map((item) => {
            const val = sensorReadings[item.pid]?.value ?? null;
            const st = sensorStats[item.pid];
            return (
              <View key={item.pid} style={styles.kpiCard}>
                <Text style={styles.kpiTitle}>{item.title}</Text>
                <Text style={[styles.kpiVal, { color: val !== null ? item.color : COLORS.textMuted }]}>
                  {val !== null ? formatNum(val) : '—'}{' '}
                  <Text style={styles.kpiUnit}>{item.unit}</Text>
                </Text>
                <Text style={styles.kpiMeta}>
                  {st
                    ? `MIN ${formatNum(st.min)} · MAX ${formatNum(st.max)}`
                    : 'Sin lectura'}
                </Text>
              </View>
            );
          })}
        </View>

        <LiveTelemetryCharts
          history={telemetryHistory}
          isLivePolling={isLivePolling}
          onTogglePolling={() => (isLivePolling ? stopLivePolling() : startLivePolling(1000))}
        />
      </View>
    </ScrollView>
  );
}

function formatNum(v: number): string {
  if (Math.abs(v) >= 100 || Number.isInteger(v)) return String(Math.round(v));
  return v.toFixed(Math.abs(v) < 10 ? 2 : 1);
}

const styles = StyleSheet.create({
  container: { padding: 18, paddingBottom: 42, alignItems: 'center' },
  inner: { width: '100%', maxWidth: 740, gap: 12 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  backText: { fontFamily: FONT_FAMILY.sans, color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },
  navPills: { flexDirection: 'row', gap: 6 },
  navPill: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  navPillText: { fontFamily: FONT_FAMILY.sans, color: COLORS.textSecondary, fontSize: 11, fontWeight: '500' },
  headerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 15,
    flexWrap: 'wrap',
  },
  title: { fontFamily: FONT_FAMILY.sans, fontSize: 20, fontWeight: '600', color: COLORS.textPrimary, letterSpacing: -0.3 },
  subtitle: { fontFamily: FONT_FAMILY.sans, fontSize: 11.5, color: COLORS.textMuted, marginTop: 2 },
  headerBtns: { flexDirection: 'row', gap: 6 },
  ctrlBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: COLORS.accentBorder,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  ctrlBtnPause: { backgroundColor: COLORS.surfaceElevated, borderColor: COLORS.borderStrong },
  ctrlBtnText: { fontFamily: FONT_FAMILY.sans, color: COLORS.textPrimary, fontSize: 11.5, fontWeight: '600' },
  ctrlBtnGhost: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceInset,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  ctrlBtnGhostText: { fontFamily: FONT_FAMILY.sans, color: COLORS.textSecondary, fontSize: 11.5, fontWeight: '500' },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.okSoft,
    borderWidth: 1,
    borderColor: COLORS.okBorder,
    borderRadius: RADIUS.md,
    padding: 10,
  },
  noticeText: { flex: 1, fontFamily: FONT_FAMILY.sans, color: '#9BE5CA', fontSize: 11.5, fontWeight: '500' },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 },
  kpiCard: {
    width: '31.8%',
    minWidth: 102,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 11,
    gap: 3,
  },
  kpiTitle: { fontFamily: FONT_FAMILY.mono, color: COLORS.textMuted, fontSize: 9, fontWeight: '600', letterSpacing: 0.9 },
  kpiVal: { fontFamily: FONT_FAMILY.mono, fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] },
  kpiUnit: { fontSize: 10, color: COLORS.textMuted, fontWeight: '500' },
  kpiMeta: { fontFamily: FONT_FAMILY.mono, color: COLORS.textMuted, fontSize: 9 },
});
