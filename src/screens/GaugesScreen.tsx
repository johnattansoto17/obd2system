import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AppIcon } from '../components/common/AppIcon';
import { GaugeDial } from '../components/telemetry/GaugeDial';
import { LiveTelemetryCharts } from '../components/telemetry/LiveTelemetryCharts';
import { useDiagnosticStore } from '../store/useDiagnosticStore';
import { COLORS, FONT_FAMILY, RADIUS } from '../theme/tokens';

interface GaugesScreenProps {
  onBack: () => void;
  onOpenLiveData?: () => void;
  onOpenSensors?: () => void;
}

export function GaugesScreen({ onBack, onOpenLiveData, onOpenSensors }: GaugesScreenProps) {
  const {
    telemetry,
    telemetryHistory,
    isLivePolling,
    activeAdapterName,
    activeTransportType,
    startLivePolling,
    stopLivePolling,
  } = useDiagnosticStore();

  const [mode, setMode] = useState<'relojes' | 'curvas'>('relojes');

  useEffect(() => {
    startLivePolling(1000);
    return () => {
      stopLivePolling();
    };
  }, [startLivePolling, stopLivePolling]);

  const rpm = telemetry?.rpm ?? null;
  const speed = telemetry?.speedKmh ?? null;
  const coolant = telemetry?.coolantTempC ?? null;
  const voltage = telemetry?.controlModuleVoltageV ?? null;
  const maf = telemetry?.mafGramsPerSec ?? null;
  const load = telemetry?.engineLoadPct ?? null;
  const tps = telemetry?.throttlePositionPct ?? null;
  const stft = telemetry?.shortTermFuelTrimPct ?? null;
  const ltft = telemetry?.longTermFuelTrimPct ?? null;
  const totalFt =
    stft !== null || ltft !== null ? Number(((stft ?? 0) + (ltft ?? 0)).toFixed(1)) : null;

  const isDemo = activeTransportType === 'mock_simulator';

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.inner}>
        <View style={styles.topRow}>
          <Pressable style={styles.backBtn} onPress={onBack}>
            <AppIcon name="arrowLeft" size={14} color={COLORS.textSecondary} />
            <Text style={styles.backText}>Menú</Text>
          </Pressable>
          <View style={styles.navRight}>
            {onOpenLiveData ? (
              <Pressable style={styles.navPill} onPress={onOpenLiveData}>
                <Text style={styles.navPillText}>Tiempo real</Text>
              </Pressable>
            ) : null}
            {onOpenSensors ? (
              <Pressable style={styles.navPill} onPress={onOpenSensors}>
                <Text style={styles.navPillText}>Sensores</Text>
              </Pressable>
            ) : null}
            <View style={styles.statusPill}>
              <View style={[styles.dot, isLivePolling ? styles.dotLive : styles.dotIdle]} />
              <Text style={styles.statusText}>
                {isDemo ? 'SIM' : 'LIVE'} · {isLivePolling ? '1s' : 'PAUSA'}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.titleRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Tablero de instrumentos</Text>
            <Text style={styles.subtitle}>{activeAdapterName ?? 'Sin adaptador'}</Text>
          </View>
          <Pressable
            style={[styles.pauseBtn, isLivePolling && styles.pauseBtnActive]}
            onPress={() => (isLivePolling ? stopLivePolling() : startLivePolling(1000))}
          >
            <AppIcon
              name={isLivePolling ? 'pause' : 'play'}
              size={13}
              color={COLORS.textPrimary}
            />
            <Text style={styles.pauseBtnText}>{isLivePolling ? 'Pausar' : 'Reanudar'}</Text>
          </Pressable>
        </View>

        {/* Segment control sobrio */}
        <View style={styles.switcher}>
          <Pressable
            style={[styles.switchItem, mode === 'relojes' && styles.switchItemActive]}
            onPress={() => setMode('relojes')}
          >
            <Text style={[styles.switchText, mode === 'relojes' && styles.switchTextActive]}>
              Instrumentos
            </Text>
          </Pressable>
          <Pressable
            style={[styles.switchItem, mode === 'curvas' && styles.switchItemActive]}
            onPress={() => setMode('curvas')}
          >
            <Text style={[styles.switchText, mode === 'curvas' && styles.switchTextActive]}>
              Curvas en vivo
            </Text>
          </Pressable>
        </View>

        {mode === 'relojes' ? (
          <View style={styles.gaugesSection}>
            <View style={styles.dialRow}>
              <GaugeDial
                label="RPM Motor"
                value={rpm}
                unit="rpm"
                min={0}
                max={6000}
                size={152}
                accentColor={COLORS.accent}
                dangerFrom={5000}
                subtitle="Ralentí: 600–950"
              />
              <GaugeDial
                label="Velocidad"
                value={speed}
                unit="km/h"
                min={0}
                max={200}
                size={152}
                accentColor={COLORS.ok}
                dangerFrom={150}
                subtitle="Sensor VSS"
              />
            </View>

            <View style={styles.dialRow}>
              <GaugeDial
                label="Refrigerante"
                value={coolant}
                unit="°C"
                min={20}
                max={130}
                size={152}
                accentColor={coolant !== null && coolant >= 103 ? COLORS.danger : COLORS.ok}
                dangerFrom={104}
                subtitle="Óptimo: 85–102 °C"
              />
              <GaugeDial
                label="Batería / Alt."
                value={voltage}
                unit="V"
                min={9}
                max={16}
                size={152}
                decimals={1}
                accentColor={
                  voltage !== null && voltage < 13.0
                    ? COLORS.warn
                    : voltage !== null && voltage > 15.1
                      ? COLORS.danger
                      : COLORS.accent
                }
                dangerFrom={15.1}
                subtitle="Carga: 13.5–14.6 V"
              />
            </View>

            <View style={styles.barCard}>
              <View style={styles.barHeader}>
                <Text style={styles.barLabel}>Mezcla de combustible (STFT + LTFT)</Text>
                <Text
                  style={[
                    styles.barValue,
                    {
                      color:
                        totalFt !== null && Math.abs(totalFt) >= 15 ? COLORS.warn : COLORS.ok,
                    },
                  ]}
                >
                  {totalFt !== null ? `${totalFt > 0 ? '+' : ''}${totalFt}%` : '—'}
                </Text>
              </View>
              <View style={styles.barTrackCenter}>
                <View style={styles.centerTick} />
                {totalFt !== null && (
                  <View
                    style={[
                      styles.barFillCenter,
                      {
                        backgroundColor: Math.abs(totalFt) >= 15 ? COLORS.warn : COLORS.ok,
                        left: totalFt >= 0 ? '50%' : `${Math.max(0, 50 + totalFt * 1.4)}%`,
                        width: `${Math.min(50, Math.abs(totalFt) * 1.4)}%`,
                      },
                    ]}
                  />
                )}
              </View>
              <Text style={styles.barSub}>
                STFT {stft !== null ? `${stft > 0 ? '+' : ''}${stft}%` : '—'} · LTFT{' '}
                {ltft !== null ? `${ltft > 0 ? '+' : ''}${ltft}%` : '—'} · Nominal ±10%
              </Text>
            </View>

            <View style={styles.barCard}>
              <View style={styles.barHeader}>
                <Text style={styles.barLabel}>Flujo de aire (MAF)</Text>
                <Text style={styles.barValue}>
                  {maf !== null ? `${maf.toFixed(2)} g/s` : '—'}
                </Text>
              </View>
              <View style={styles.barTrack}>
                <View
                  style={[
                    styles.barFill,
                    {
                      width: `${maf !== null ? Math.min(100, (maf / 20) * 100) : 0}%`,
                      backgroundColor: COLORS.accent,
                    },
                  ]}
                />
              </View>
              <Text style={styles.barSub}>
                Ralentí típico: 2.2–4.5 g/s según cilindrada.
              </Text>
            </View>

            <View style={styles.dualBarRow}>
              <View style={[styles.barCard, { flex: 1 }]}>
                <View style={styles.barHeader}>
                  <Text style={styles.barLabel}>Carga motor</Text>
                  <Text style={styles.barValue}>{load !== null ? `${load.toFixed(0)}%` : '—'}</Text>
                </View>
                <View style={styles.barTrack}>
                  <View
                    style={[
                      styles.barFill,
                      {
                        width: `${load !== null ? Math.min(100, load) : 0}%`,
                        backgroundColor: COLORS.steel,
                      },
                    ]}
                  />
                </View>
              </View>
              <View style={[styles.barCard, { flex: 1 }]}>
                <View style={styles.barHeader}>
                  <Text style={styles.barLabel}>Acelerador (TPS)</Text>
                  <Text style={styles.barValue}>{tps !== null ? `${tps.toFixed(0)}%` : '—'}</Text>
                </View>
                <View style={styles.barTrack}>
                  <View
                    style={[
                      styles.barFill,
                      {
                        width: `${tps !== null ? Math.min(100, tps) : 0}%`,
                        backgroundColor: COLORS.ok,
                      },
                    ]}
                  />
                </View>
              </View>
            </View>
          </View>
        ) : (
          <LiveTelemetryCharts
            history={telemetryHistory}
            isLivePolling={isLivePolling}
            onTogglePolling={() => (isLivePolling ? stopLivePolling() : startLivePolling(1000))}
          />
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 18, paddingBottom: 42, alignItems: 'center' },
  inner: { width: '100%', maxWidth: 740, gap: 14 },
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
  navRight: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  navPill: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  navPillText: { fontFamily: FONT_FAMILY.sans, color: COLORS.textSecondary, fontSize: 11, fontWeight: '500' },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.surfaceInset,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.xs,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  dotLive: { backgroundColor: COLORS.ok },
  dotIdle: { backgroundColor: COLORS.warn },
  statusText: { fontFamily: FONT_FAMILY.mono, fontSize: 9.5, fontWeight: '600', color: COLORS.textSecondary, letterSpacing: 0.6 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { fontFamily: FONT_FAMILY.sans, fontSize: 20, fontWeight: '600', color: COLORS.textPrimary, letterSpacing: -0.3 },
  subtitle: { fontFamily: FONT_FAMILY.sans, fontSize: 11.5, color: COLORS.textMuted, marginTop: 2 },
  pauseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: COLORS.accentBorder,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  pauseBtnActive: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.borderStrong,
  },
  pauseBtnText: { fontFamily: FONT_FAMILY.sans, color: COLORS.textPrimary, fontSize: 11.5, fontWeight: '600' },
  switcher: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceInset,
    borderRadius: RADIUS.md,
    padding: 3,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  switchItem: { flex: 1, borderRadius: RADIUS.sm, paddingVertical: 8, alignItems: 'center' },
  switchItemActive: { backgroundColor: COLORS.surfaceElevated, borderWidth: 1, borderColor: COLORS.borderStrong },
  switchText: { fontFamily: FONT_FAMILY.sans, fontSize: 12, fontWeight: '500', color: COLORS.textMuted },
  switchTextActive: { color: COLORS.textPrimary, fontWeight: '600' },
  gaugesSection: { gap: 10 },
  dialRow: { flexDirection: 'row', justifyContent: 'space-around', gap: 10 },
  dualBarRow: { flexDirection: 'row', gap: 10 },
  barCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 13,
    gap: 8,
  },
  barHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  barLabel: { fontFamily: FONT_FAMILY.sans, fontSize: 11.5, fontWeight: '500', color: COLORS.textSecondary },
  barValue: {
    fontFamily: FONT_FAMILY.mono,
    fontSize: 13.5,
    fontWeight: '600',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  barTrack: { height: 5, borderRadius: 3, backgroundColor: '#1A2230', overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 3 },
  barTrackCenter: {
    height: 5,
    borderRadius: 3,
    backgroundColor: '#1A2230',
    position: 'relative',
    overflow: 'hidden',
  },
  centerTick: { position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1.5, backgroundColor: '#475569', zIndex: 2 },
  barFillCenter: { position: 'absolute', top: 0, bottom: 0, borderRadius: 3 },
  barSub: { fontFamily: FONT_FAMILY.mono, fontSize: 10, color: COLORS.textMuted },
});
