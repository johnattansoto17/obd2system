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
import { AppIcon } from '../components/common/AppIcon';
import { ALL_STANDARD_PIDS, STANDARD_PID_REGISTRY } from '../protocol/ObdProtocolEngine';
import { useDiagnosticStore } from '../store/useDiagnosticStore';
import { COLORS, FONT_FAMILY, RADIUS } from '../theme/tokens';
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

  const handleClearAllStats = () => {
    confirmAction(
      'Borrar toda la estadística',
      'Se reiniciarán los valores Mín / Prom / Máx de todos los sensores, las gráficas en vivo y el historial local de escaneos. No afecta los códigos del vehículo.',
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
            <AppIcon name="arrowLeft" size={14} color={COLORS.textSecondary} />
            <Text style={styles.backText}>Menú</Text>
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
                {isDemo ? 'Simulador · ' : ''}
                {activeAdapterName ?? 'Sin adaptador'}
              </Text>
            </View>
            <View style={styles.countBadge}>
              <Text style={styles.countText}>
                {readableCount}/{ALL_STANDARD_PIDS.length}
              </Text>
              <Text style={styles.countSub}>ACTIVOS</Text>
            </View>
          </View>

          <View style={styles.actionRow}>
            <Pressable
              style={[styles.actionBtn, styles.actionPrimary]}
              onPress={() => void readAllSensorsOnce()}
              disabled={isReadingAllSensors}
            >
              {isReadingAllSensors ? (
                <ActivityIndicator size="small" color={COLORS.textPrimary} />
              ) : (
                <>
                  <AppIcon name="refresh" size={12} color="#93C5FD" />
                  <Text style={[styles.actionBtnText, { color: '#93C5FD' }]}>Leer ahora</Text>
                </>
              )}
            </Pressable>
            <Pressable
              style={[styles.actionBtn, autoRefresh && styles.actionActive]}
              onPress={() => setAutoRefresh((v) => !v)}
            >
              <Text style={[styles.actionBtnText, autoRefresh && { color: COLORS.ok }]}>
                {autoRefresh ? 'Auto: 3s' : 'Auto: OFF'}
              </Text>
            </Pressable>
            <Pressable style={styles.actionBtn} onPress={resetSensorStats}>
              <Text style={styles.actionBtnText}>Reset Mín/Máx</Text>
            </Pressable>
          </View>
        </View>

        {statsNotice ? (
          <Pressable style={styles.noticeBox} onPress={clearStatsNotice}>
            <AppIcon name="check" size={13} color={COLORS.ok} />
            <Text style={styles.noticeText}>{statsNotice}</Text>
          </Pressable>
        ) : null}

        <View style={styles.filterBox}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Filtrar por nombre o PID (ej. MAF, 010C, temp)..."
            placeholderTextColor={COLORS.textMuted}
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
              <Text style={[styles.chipText, onlyReadable && { color: COLORS.ok }]}>
                {onlyReadable ? 'Solo activos' : 'Todos los PIDs'}
              </Text>
            </Pressable>
          </ScrollView>
        </View>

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
              status === 'ok' ? COLORS.ok : status === 'warn' ? COLORS.warn : COLORS.textMuted;
            const valueColor =
              status === 'warn'
                ? COLORS.warn
                : status === 'ok'
                  ? COLORS.textPrimary
                  : COLORS.textMuted;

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
                        <Text style={styles.pidText}>{pid}</Text>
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
                    <Text style={styles.unitText}>{def.unit.toUpperCase()}</Text>
                  </View>
                </View>

                {stat ? (
                  <View style={styles.statsStrip}>
                    <Text style={styles.statPill}>MIN {formatSensorVal(stat.min)}</Text>
                    <Text style={styles.statPill}>AVG {formatSensorVal(stat.avg)}</Text>
                    <Text style={styles.statPill}>MAX {formatSensorVal(stat.max)}</Text>
                    <Text style={styles.statCount}>{stat.count} lect.</Text>
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>

        <Pressable style={styles.dangerBtn} onPress={handleClearAllStats}>
          <AppIcon name="trash" size={14} color={COLORS.danger} />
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
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 15,
    gap: 12,
  },
  headerTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontFamily: FONT_FAMILY.sans, fontSize: 20, fontWeight: '600', color: COLORS.textPrimary, letterSpacing: -0.3 },
  subtitle: { fontFamily: FONT_FAMILY.sans, fontSize: 11.5, color: COLORS.textMuted, marginTop: 2 },
  countBadge: {
    backgroundColor: COLORS.surfaceInset,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.md,
    paddingHorizontal: 11,
    paddingVertical: 6,
    alignItems: 'center',
  },
  countText: { fontFamily: FONT_FAMILY.mono, color: COLORS.textPrimary, fontSize: 14, fontWeight: '600' },
  countSub: { fontFamily: FONT_FAMILY.mono, color: COLORS.textMuted, fontSize: 8.5, letterSpacing: 0.9 },
  actionRow: { flexDirection: 'row', gap: 7 },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    gap: 5,
    backgroundColor: COLORS.surfaceInset,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.sm,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionPrimary: { backgroundColor: COLORS.accentSoft, borderColor: COLORS.accentBorder },
  actionActive: { backgroundColor: COLORS.okSoft, borderColor: COLORS.okBorder },
  actionBtnText: { fontFamily: FONT_FAMILY.sans, color: COLORS.textSecondary, fontSize: 11, fontWeight: '600' },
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
  filterBox: { gap: 8 },
  searchInput: {
    fontFamily: FONT_FAMILY.sans,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
    color: COLORS.textPrimary,
    fontSize: 12.5,
  },
  chipsRow: { gap: 6, paddingVertical: 2 },
  chip: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  chipActive: { backgroundColor: COLORS.surfaceElevated, borderColor: COLORS.borderStrong },
  chipReadable: { backgroundColor: COLORS.okSoft, borderColor: COLORS.okBorder },
  chipText: { fontFamily: FONT_FAMILY.sans, color: COLORS.textMuted, fontSize: 11.5, fontWeight: '500' },
  chipTextActive: { color: COLORS.textPrimary, fontWeight: '600' },
  sensorList: { gap: 7 },
  sensorCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    gap: 8,
  },
  sensorTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  sensorMeta: { flex: 1, gap: 4 },
  sensorTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  sensorLabel: { fontFamily: FONT_FAMILY.sans, color: COLORS.textPrimary, fontSize: 12.5, fontWeight: '500', flex: 1 },
  sensorSubRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  pidTag: {
    backgroundColor: COLORS.surfaceInset,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.xs,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
  },
  pidText: { fontFamily: FONT_FAMILY.mono, color: COLORS.accent, fontSize: 9.5, fontWeight: '600' },
  hintText: { fontFamily: FONT_FAMILY.sans, color: COLORS.textMuted, fontSize: 10.5 },
  valueCol: { alignItems: 'flex-end', minWidth: 68 },
  valueText: { fontFamily: FONT_FAMILY.mono, fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] },
  unitText: { fontFamily: FONT_FAMILY.mono, color: COLORS.textMuted, fontSize: 9, fontWeight: '600', letterSpacing: 0.7 },
  statsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 7,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    flexWrap: 'wrap',
  },
  statPill: {
    fontFamily: FONT_FAMILY.mono,
    color: COLORS.textSecondary,
    fontSize: 9.5,
    backgroundColor: COLORS.surfaceInset,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.xs,
    paddingHorizontal: 6,
    paddingVertical: 2,
    fontVariant: ['tabular-nums'],
  },
  statCount: { fontFamily: FONT_FAMILY.mono, color: COLORS.textMuted, fontSize: 9.5, marginLeft: 'auto' },
  dangerBtn: {
    marginTop: 6,
    flexDirection: 'row',
    gap: 7,
    borderWidth: 1,
    borderColor: COLORS.dangerBorder,
    backgroundColor: COLORS.dangerSoft,
    borderRadius: RADIUS.md,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dangerBtnText: { fontFamily: FONT_FAMILY.sans, color: '#F3B4B4', fontSize: 12, fontWeight: '600' },
});
