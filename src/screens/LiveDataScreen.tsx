import React, { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LiveTelemetryCharts } from '../components/telemetry/LiveTelemetryCharts';
import { useDiagnosticStore } from '../store/useDiagnosticStore';
import type { PidCode } from '../types/obd';

interface LiveDataScreenProps {
  onBack: () => void;
  onOpenGauges: () => void;
  onOpenSensors: () => void;
}

const LIVE_KPI_PIDS: Array<{ pid: PidCode; title: string; unit: string; color: string }> = [
  { pid: '010C', title: 'RPM', unit: 'rpm', color: '#38BDF8' },
  { pid: '0105', title: 'Refrigerante', unit: '°C', color: '#34D399' },
  { pid: '0142', title: 'Voltaje', unit: 'V', color: '#60A5FA' },
  { pid: '0110', title: 'MAF', unit: 'g/s', color: '#A78BFA' },
  { pid: '0106', title: 'STFT B1', unit: '%', color: '#FBBF24' },
  { pid: '0107', title: 'LTFT B1', unit: '%', color: '#F59E0B' },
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
            <Text style={styles.backText}>← Menú</Text>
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
              {isDemo ? 'SIMULADOR · ' : ''}
              {activeAdapterName ?? 'Sin adaptador'} · {telemetryHistory.length} muestras
            </Text>
          </View>
          <View style={styles.headerBtns}>
            <Pressable
              style={[styles.ctrlBtn, isLivePolling && styles.ctrlBtnPause]}
              onPress={() => (isLivePolling ? stopLivePolling() : startLivePolling(1000))}
            >
              <Text style={styles.ctrlBtnText}>{isLivePolling ? 'Pausar' : 'Reanudar'}</Text>
            </Pressable>
            <Pressable style={styles.ctrlBtnGhost} onPress={resetSensorStats}>
              <Text style={styles.ctrlBtnGhostText}>Limpiar</Text>
            </Pressable>
          </View>
        </View>

        {statsNotice ? (
          <Pressable style={styles.noticeBox} onPress={clearStatsNotice}>
            <Text style={styles.noticeText}>{statsNotice}</Text>
          </Pressable>
        ) : null}

        {/* Tarjetas KPI con Mín / Prom / Máx */}
        <View style={styles.kpiGrid}>
          {LIVE_KPI_PIDS.map((item) => {
            const val = sensorReadings[item.pid]?.value ?? null;
            const st = sensorStats[item.pid];
            return (
              <View key={item.pid} style={styles.kpiCard}>
                <Text style={styles.kpiTitle}>{item.title}</Text>
                <Text style={[styles.kpiVal, { color: item.color }]}>
                  {val !== null ? formatNum(val) : '—'}{' '}
                  <Text style={styles.kpiUnit}>{item.unit}</Text>
                </Text>
                <Text style={styles.kpiMeta}>
                  {st
                    ? `Mín ${formatNum(st.min)} · Máx ${formatNum(st.max)}`
                    : 'Esperando lectura'}
                </Text>
              </View>
            );
          })}
        </View>

        {/* Gráficas SVG en vivo */}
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
  container: { padding: 16, paddingBottom: 38, alignItems: 'center' },
  inner: { width: '100%', maxWidth: 720, gap: 12 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  backBtn: {
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  backText: { color: '#E2E8F0', fontSize: 12, fontWeight: '700' },
  navPills: { flexDirection: 'row', gap: 6 },
  navPill: {
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  navPillText: { color: '#38BDF8', fontSize: 11, fontWeight: '700' },
  headerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: '#111827',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 15,
    flexWrap: 'wrap',
  },
  title: { fontSize: 21, fontWeight: '800', color: '#F8FAFC' },
  subtitle: { fontSize: 12, color: '#94A3B8', marginTop: 2 },
  headerBtns: { flexDirection: 'row', gap: 6 },
  ctrlBtn: {
    backgroundColor: '#0284C7',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  ctrlBtnPause: { backgroundColor: '#1E293B', borderWidth: 1, borderColor: '#334155' },
  ctrlBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  ctrlBtnGhost: {
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  ctrlBtnGhostText: { color: '#CBD5E1', fontSize: 12, fontWeight: '700' },
  noticeBox: {
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.45)',
    borderRadius: 12,
    padding: 10,
  },
  noticeText: { color: '#A7F3D0', fontSize: 12, fontWeight: '700' },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 8,
  },
  kpiCard: {
    width: '31.5%',
    minWidth: 102,
    backgroundColor: '#111827',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 11,
    gap: 2,
  },
  kpiTitle: { color: '#94A3B8', fontSize: 10, fontWeight: '700', textTransform: 'uppercase' },
  kpiVal: { fontSize: 18, fontWeight: '800', fontVariant: ['tabular-nums'] },
  kpiUnit: { fontSize: 11, color: '#94A3B8', fontWeight: '600' },
  kpiMeta: { color: '#64748B', fontSize: 9, fontWeight: '600' },
});
