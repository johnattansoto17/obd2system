import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GaugeDial } from '../components/telemetry/GaugeDial';
import { LiveTelemetryCharts } from '../components/telemetry/LiveTelemetryCharts';
import { useDiagnosticStore } from '../store/useDiagnosticStore';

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
          <Text style={styles.backText}>← Menú</Text>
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
              {isDemo ? 'DEMO' : 'VIVO'} · {isLivePolling ? '1s' : 'Pausa'}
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
          <Text style={styles.pauseBtnText}>{isLivePolling ? 'Pausar' : 'Reanudar'}</Text>
        </Pressable>
      </View>

      {/* Switcher Relojes vs Curvas */}
      <View style={styles.switcher}>
        <Pressable
          style={[styles.switchItem, mode === 'relojes' && styles.switchItemActive]}
          onPress={() => setMode('relojes')}
        >
          <Text style={[styles.switchText, mode === 'relojes' && styles.switchTextActive]}>
            Relojes
          </Text>
        </Pressable>
        <Pressable
          style={[styles.switchItem, mode === 'curvas' && styles.switchItemActive]}
          onPress={() => setMode('curvas')}
        >
          <Text style={[styles.switchText, mode === 'curvas' && styles.switchTextActive]}>
            Gráficas en Vivo
          </Text>
        </Pressable>
      </View>

      {mode === 'relojes' ? (
        <View style={styles.gaugesSection}>
          {/* 2 relojes principales */}
          <View style={styles.dialRow}>
            <GaugeDial
              label="RPM Motor"
              value={rpm}
              unit="rpm"
              min={0}
              max={6000}
              size={150}
              accentColor="#38BDF8"
              dangerFrom={5000}
              subtitle="Ralentí: 600–950"
            />
            <GaugeDial
              label="Velocidad"
              value={speed}
              unit="km/h"
              min={0}
              max={200}
              size={150}
              accentColor="#34D399"
              dangerFrom={150}
              subtitle="Sensor VSS"
            />
          </View>

          {/* 2 relojes secundarios */}
          <View style={styles.dialRow}>
            <GaugeDial
              label="Refrigerante"
              value={coolant}
              unit="°C"
              min={20}
              max={130}
              size={150}
              accentColor={coolant !== null && coolant >= 103 ? '#F87171' : '#34D399'}
              dangerFrom={104}
              subtitle="Óptimo: 85–102 °C"
            />
            <GaugeDial
              label="Batería / Alt."
              value={voltage}
              unit="V"
              min={9}
              max={16}
              size={150}
              decimals={1}
              accentColor={
                voltage !== null && voltage < 13.0
                  ? '#FBBF24'
                  : voltage !== null && voltage > 15.1
                    ? '#F87171'
                    : '#38BDF8'
              }
              dangerFrom={15.1}
              subtitle="Encendido: 13.5–14.6 V"
            />
          </View>

          {/* Barras horizontales MAF y Mezcla */}
          <View style={styles.barCard}>
            <View style={styles.barHeader}>
              <Text style={styles.barLabel}>Mezcla de Gasolina (STFT + LTFT)</Text>
              <Text
                style={[
                  styles.barValue,
                  {
                    color:
                      totalFt !== null && Math.abs(totalFt) >= 15
                        ? '#FBBF24'
                        : '#34D399',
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
                      backgroundColor: Math.abs(totalFt) >= 15 ? '#FBBF24' : '#34D399',
                      left: totalFt >= 0 ? '50%' : `${Math.max(0, 50 + totalFt * 1.4)}%`,
                      width: `${Math.min(50, Math.abs(totalFt) * 1.4)}%`,
                    },
                  ]}
                />
              )}
            </View>
            <Text style={styles.barSub}>
              STFT: {stft !== null ? `${stft > 0 ? '+' : ''}${stft}%` : '—'} · LTFT:{' '}
              {ltft !== null ? `${ltft > 0 ? '+' : ''}${ltft}%` : '—'} · Normal: ±10%
            </Text>
          </View>

          <View style={styles.barCard}>
            <View style={styles.barHeader}>
              <Text style={styles.barLabel}>Flujo de Aire (MAF)</Text>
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
                    backgroundColor: '#38BDF8',
                  },
                ]}
              />
            </View>
            <Text style={styles.barSub}>
              En ralentí suele rondar 2.2–4.5 g/s (varía según el tamaño del motor).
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
                      backgroundColor: '#A78BFA',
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
                      backgroundColor: '#34D399',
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
  container: {
    padding: 16,
    paddingBottom: 36,
    alignItems: 'center',
  },
  inner: {
    width: '100%',
    maxWidth: 720,
    gap: 14,
  },
  navRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  navPill: {
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  navPillText: {
    color: '#38BDF8',
    fontSize: 11,
    fontWeight: '700',
  },
  dualBarRow: {
    flexDirection: 'row',
    gap: 10,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backBtn: {
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  backText: {
    color: '#E2E8F0',
    fontSize: 12,
    fontWeight: '700',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  dotLive: {
    backgroundColor: '#34D399',
  },
  dotIdle: {
    backgroundColor: '#FBBF24',
  },
  statusText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#CBD5E1',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: '#F8FAFC',
  },
  subtitle: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 1,
  },
  pauseBtn: {
    backgroundColor: '#0284C7',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  pauseBtnActive: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
  },
  pauseBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  switcher: {
    flexDirection: 'row',
    backgroundColor: '#111827',
    borderRadius: 12,
    padding: 4,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  switchItem: {
    flex: 1,
    borderRadius: 9,
    paddingVertical: 9,
    alignItems: 'center',
  },
  switchItemActive: {
    backgroundColor: '#0284C7',
  },
  switchText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#94A3B8',
  },
  switchTextActive: {
    color: '#FFFFFF',
  },
  gaugesSection: {
    gap: 12,
  },
  dialRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    gap: 10,
  },
  barCard: {
    backgroundColor: '#111827',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 14,
    gap: 8,
  },
  barHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  barLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#E2E8F0',
  },
  barValue: {
    fontSize: 15,
    fontWeight: '800',
    color: '#38BDF8',
    fontVariant: ['tabular-nums'],
  },
  barTrack: {
    height: 10,
    borderRadius: 5,
    backgroundColor: '#1E293B',
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 5,
  },
  barTrackCenter: {
    height: 10,
    borderRadius: 5,
    backgroundColor: '#1E293B',
    position: 'relative',
    overflow: 'hidden',
  },
  centerTick: {
    position: 'absolute',
    left: '50%',
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: '#475569',
    zIndex: 2,
  },
  barFillCenter: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderRadius: 5,
  },
  barSub: {
    fontSize: 11,
    color: '#94A3B8',
  },
});
