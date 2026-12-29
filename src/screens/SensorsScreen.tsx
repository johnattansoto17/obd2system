import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ALL_STANDARD_PIDS, STANDARD_PID_REGISTRY } from '../protocol/ObdProtocolEngine';
import { useDiagnosticStore } from '../store/useDiagnosticStore';
import type { PidCode, SensorCategory } from '../types/obd';
import { confirmAction } from '../utils/confirmDialog';

interface SensorsScreenProps {
  onBack: () => void;
  onOpenGauges: () => void;
  onOpenLiveData: () => void;
}

const CATEGORY_TABS: Array<{ id: 'todos' | SensorCategory; label: string }> = [
  { id: 'todos', label: 'Todos' },
  { id: 'motor', label: 'Motor' },
  { id: 'combustible', label: 'Combustible' },
  { id: 'aire', label: 'Aire' },
  { id: 'temperatura', label: 'Temp.' },
  { id: 'electrico', label: 'Eléctrico' },
  { id: 'diagnostico', label: 'Diagnóstico' },
];

export function SensorsScreen({
  onBack,
  onOpenGauges,
  onOpenLiveData,
}: SensorsScreenProps) {
  const {
    sensorReadings,
    sensorStats,
    unsupportedSensorPids,
    isReadingAllSensors,
    activeAdapterName,
    activeTransportType,
    statsNotice,
    readAllSensorsOnce,
    resetSensorStats,
    clearAllStatistics,
    clearStatsNotice,
  } = useDiagnosticStore();

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'todos' | SensorCategory>('todos');
  const [onlyReadable, setOnlyReadable] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);

  useEffect(() => {
    void readAllSensorsOnce();
  }, [readAllSensorsOnce]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = setInterval(() => {
      void readAllSensorsOnce();
    }, 3000);
    return () => clearInterval(timer);
  }, [autoRefresh, readAllSensorsOnce]);

  const unsupportedSet = useMemo(() => new Set<string>(unsupportedSensorPids), [unsupportedSensorPids]);

  const filteredPids = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ALL_STANDARD_PIDS.filter((pid) => {
      const def = STANDARD_PID_REGISTRY[pid];
      if (category !== 'todos' && def.category !== category) return false;
      const reading = sensorReadings[pid];
      if (onlyReadable && !reading) return false;
      if (q) {
        const hay = `${def.label} ${pid} ${def.unit} ${def.normalHint ?? ''}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [category, onlyReadable, query, sensorReadings]);

  const readableCount = Object.keys(sensorReadings).length;
  const isDemo = activeTransportType === 'mock_simulator';

  const handleResetStats = () => {
    resetSensorStats();
  };

  const handleClearAllStats = () => {
    confirmAction(
      'Borrar toda la estadística',
      'Se reiniciarán los valores Mín / Prom / Máx de todos los sensores, las gráficas en vivo y se borrará el historial local de escaneos. No afecta los códigos del carro.',
      'Borrar todo',
      () => {
        void clearAllStatistics();
      }
    );
  };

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
            <Pressable style={styles.navPill} onPress={onOpenLiveData}>
              <Text style={styles.navPillText}>Tiempo real</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.headerCard}>
          <View style={styles.headerTop}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Todos los sensores</Text>
              <Text style={styles.subtitle}>
                {isDemo ? 'SIMULADOR · ' : ''}
                {activeAdapterName ?? 'Sin adaptador'}
              </Text>
            </View>
            <View style={styles.countBadge}>
              <Text style={styles.countText}>
                {readableCount}/{ALL_STANDARD_PIDS.length}
              </Text>
              <Text style={styles.countSub}>activos</Text>
            </View>
          </View>

          <View style={styles.actionRow}>
            <Pressable
              style={[styles.actionBtn, styles.actionPrimary]}
              onPress={() => void readAllSensorsOnce()}
              disabled={isReadingAllSensors}
            >
              {isReadingAllSensors ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.actionBtnText}>Leer ahora</Text>
              )}
            </Pressable>
            <Pressable
              style={[styles.actionBtn, autoRefresh && styles.actionActive]}
              onPress={() => setAutoRefresh((v) => !v)}
            >
              <Text style={styles.actionBtnText}>
                {autoRefresh ? 'Auto: ON (3s)' : 'Auto: OFF'}
              </Text>
            </Pressable>
            <Pressable style={styles.actionBtn} onPress={handleResetStats}>
              <Text style={styles.actionBtnText}>Reset Mín/Máx</Text>
            </Pressable>
          </View>
        </View>

        {statsNotice ? (
          <Pressable style={styles.noticeBox} onPress={clearStatsNotice}>
            <Text style={styles.noticeText}>{statsNotice}</Text>
          </Pressable>
        ) : null}

        {/* Buscador y filtros */}
        <View style={styles.filterBox}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Buscar sensor o PID (ej. RPM, MAF, 010C, temp)..."
            placeholderTextColor="#64748B"
            style={styles.searchInput}
          />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsRow}
          >
            {CATEGORY_TABS.map((tab) => {
              const active = category === tab.id;
              return (
                <Pressable
                  key={tab.id}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setCategory(tab.id)}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {tab.label}
                  </Text>
                </Pressable>
              );
            })}
            <Pressable
              style={[styles.chip, onlyReadable && styles.chipReadable]}
              onPress={() => setOnlyReadable((v) => !v)}
            >
              <Text style={[styles.chipText, onlyReadable && styles.chipTextActive]}>
                {onlyReadable ? '✓ Solo activos' : 'Solo activos'}
              </Text>
            </Pressable>
          </ScrollView>
        </View>

        {/* Lista de sensores */}
        <View style={styles.sensorList}>
          {filteredPids.map((pid: PidCode) => {
            const def = STANDARD_PID_REGISTRY[pid];
            const reading = sensorReadings[pid];
            const stat = sensorStats[pid];
            const isUnsupported = !reading && unsupportedSet.has(pid);

            let status: 'ok' | 'warn' | 'none' = 'none';
            if (reading) {
              const below = def.expectedMin !== undefined && reading.value < def.expectedMin;
              const above = def.expectedMax !== undefined && reading.value > def.expectedMax;
              status = below || above ? 'warn' : 'ok';
            }

            const dotColor =
              status === 'ok' ? '#34D399' : status === 'warn' ? '#FBBF24' : '#475569';
            const valueColor =
              status === 'warn' ? '#FBBF24' : status === 'ok' ? '#F8FAFC' : '#64748B';

            return (
              <View key={pid} style={styles.sensorCard}>
                <View style={styles.sensorTop}>
                  <View style={styles.sensorMeta}>
                    <View style={styles.sensorTitleRow}>
                      <View style={[styles.statusDot, { backgroundColor: dotColor }]} />
                      <Text style={styles.sensorLabel}>{def.label}</Text>
                    </View>
                    <View style={styles.sensorSubRow}>
                      <View style={styles.pidTag}>
                        <Text style={styles.pidText}>PID {pid}</Text>
                      </View>
                      <Text style={styles.hintText}>
                        {isUnsupported
                          ? 'No reportado por esta ECU'
                          : def.normalHint ?? def.category}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.valueCol}>
                    <Text style={[styles.valueText, { color: valueColor }]}>
                      {reading ? formatSensorVal(reading.value) : '—'}
                    </Text>
                    <Text style={styles.unitText}>{def.unit}</Text>
                  </View>
                </View>

                {stat ? (
                  <View style={styles.statsStrip}>
                    <Text style={styles.statPill}>Mín: {formatSensorVal(stat.min)}</Text>
                    <Text style={styles.statPill}>Prom: {formatSensorVal(stat.avg)}</Text>
                    <Text style={styles.statPill}>Máx: {formatSensorVal(stat.max)}</Text>
                    <Text style={styles.statCount}>{stat.count} lect.</Text>
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>

        <Pressable style={styles.dangerBtn} onPress={handleClearAllStats}>
          <Text style={styles.dangerBtnText}>Borrar toda la estadística e historial</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

function formatSensorVal(val: number): string {
  if (Math.abs(val) >= 100 || Number.isInteger(val)) return String(Math.round(val));
  return val.toFixed(Math.abs(val) < 10 ? 2 : 1);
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
    backgroundColor: '#111827',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 16,
    gap: 12,
  },
  headerTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontSize: 22, fontWeight: '800', color: '#F8FAFC' },
  subtitle: { fontSize: 12, color: '#94A3B8', marginTop: 2 },
  countBadge: {
    backgroundColor: 'rgba(56, 189, 248, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.4)',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 7,
    alignItems: 'center',
  },
  countText: { color: '#38BDF8', fontSize: 16, fontWeight: '800' },
  countSub: { color: '#BAE6FD', fontSize: 10, fontWeight: '600' },
  actionRow: { flexDirection: 'row', gap: 8 },
  actionBtn: {
    flex: 1,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionPrimary: { backgroundColor: '#0284C7', borderColor: '#0284C7' },
  actionActive: { backgroundColor: '#064E3B', borderColor: '#10B981' },
  actionBtnText: { color: '#F8FAFC', fontSize: 11, fontWeight: '800' },
  noticeBox: {
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.45)',
    borderRadius: 12,
    padding: 10,
  },
  noticeText: { color: '#A7F3D0', fontSize: 12, fontWeight: '700' },
  filterBox: { gap: 8 },
  searchInput: {
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 10,
    color: '#F8FAFC',
    fontSize: 13,
  },
  chipsRow: { gap: 6, paddingVertical: 2 },
  chip: {
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipActive: { backgroundColor: '#0284C7', borderColor: '#0284C7' },
  chipReadable: { backgroundColor: '#065F46', borderColor: '#10B981' },
  chipText: { color: '#94A3B8', fontSize: 12, fontWeight: '700' },
  chipTextActive: { color: '#FFFFFF' },
  sensorList: { gap: 8 },
  sensorCard: {
    backgroundColor: '#111827',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 13,
    gap: 8,
  },
  sensorTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  sensorMeta: { flex: 1, gap: 5 },
  sensorTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  sensorLabel: { color: '#F1F5F9', fontSize: 13, fontWeight: '700', flex: 1 },
  sensorSubRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  pidTag: {
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  pidText: { color: '#38BDF8', fontSize: 10, fontWeight: '800' },
  hintText: { color: '#64748B', fontSize: 11 },
  valueCol: { alignItems: 'flex-end', minWidth: 68 },
  valueText: { fontSize: 20, fontWeight: '800', fontVariant: ['tabular-nums'] },
  unitText: { color: '#94A3B8', fontSize: 10, fontWeight: '700' },
  statsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 7,
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
    flexWrap: 'wrap',
  },
  statPill: {
    color: '#CBD5E1',
    fontSize: 11,
    fontWeight: '600',
    backgroundColor: '#0B1220',
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
    fontVariant: ['tabular-nums'],
  },
  statCount: { color: '#64748B', fontSize: 10, marginLeft: 'auto' },
  dangerBtn: {
    marginTop: 6,
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.5)',
    backgroundColor: 'rgba(248, 113, 113, 0.1)',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  dangerBtnText: { color: '#FCA5A5', fontSize: 12, fontWeight: '800' },
});
