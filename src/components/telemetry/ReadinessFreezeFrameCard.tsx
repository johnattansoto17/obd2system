import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { FreezeFrameSnapshot, ReadinessReport } from '../../types/obd';

interface ReadinessFreezeFrameCardProps {
  readiness: ReadinessReport | null;
  freezeFrame: FreezeFrameSnapshot | null;
}

export function ReadinessFreezeFrameCard({
  readiness,
  freezeFrame,
}: ReadinessFreezeFrameCardProps) {
  if (!readiness && !freezeFrame) {
    return null;
  }

  const supportedMonitors = readiness
    ? readiness.monitors.filter((m) => m.status !== 'not_supported')
    : [];

  return (
    <View style={styles.wrapper}>
      {readiness && (
        <View style={styles.card}>
          <View style={styles.headerRow}>
            <View style={styles.flexOne}>
              <Text style={styles.kicker}>MONITORES DE VERIFICACIÓN (PID 0101)</Text>
              <Text style={styles.title}>I/M Readiness</Text>
            </View>
            <View
              style={[
                styles.statusBadge,
                readiness.smogReady ? styles.badgeGreen : styles.badgeAmber,
              ]}
            >
              <Text
                style={[
                  styles.statusBadgeText,
                  readiness.smogReady ? styles.textGreen : styles.textAmber,
                ]}
              >
                {readiness.smogReady ? 'LISTO' : 'PENDIENTE'}
              </Text>
            </View>
          </View>

          <Text style={styles.metaLine}>
            Check Engine (MIL):{' '}
            <Text style={readiness.milOn ? styles.textRed : styles.textGreen}>
              {readiness.milOn ? 'ENCENDIDO' : 'Apagado'}
            </Text>
            {'  •  '}
            {readiness.readyCount} listos / {readiness.incompleteCount} pendientes
          </Text>

          <View style={styles.pillGrid}>
            {supportedMonitors.map((m) => {
              const listo = m.status === 'ready';
              return (
                <View
                  key={m.id}
                  style={[styles.monitorPill, listo ? styles.pillReady : styles.pillPending]}
                >
                  <Text style={styles.monitorDot}>{listo ? '●' : '○'}</Text>
                  <Text style={[styles.monitorLabel, listo ? styles.textGreen : styles.textAmber]}>
                    {m.label}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>
      )}

      {freezeFrame && (
        <View style={styles.card}>
          <View style={styles.headerRow}>
            <View style={styles.flexOne}>
              <Text style={styles.kicker}>CUADRO CONGELADO (MODO 02)</Text>
              <Text style={styles.title}>Condiciones al fallar</Text>
            </View>
            <View style={[styles.statusBadge, styles.badgeRed]}>
              <Text style={[styles.statusBadgeText, styles.textRed]}>{freezeFrame.dtcCode}</Text>
            </View>
          </View>

          <View style={styles.metricGrid}>
            <MetricBox
              label="RPM"
              value={freezeFrame.rpm !== null ? `${Math.round(freezeFrame.rpm)}` : '—'}
            />
            <MetricBox
              label="Temp."
              value={freezeFrame.coolantTempC !== null ? `${freezeFrame.coolantTempC} °C` : '—'}
            />
            <MetricBox
              label="Velocidad"
              value={freezeFrame.speedKmh !== null ? `${freezeFrame.speedKmh} km/h` : '—'}
            />
            <MetricBox
              label="Carga"
              value={freezeFrame.engineLoadPct !== null ? `${freezeFrame.engineLoadPct}%` : '—'}
            />
            <MetricBox
              label="STFT"
              value={
                freezeFrame.shortTermFuelTrimPct !== null
                  ? `${freezeFrame.shortTermFuelTrimPct > 0 ? '+' : ''}${freezeFrame.shortTermFuelTrimPct}%`
                  : '—'
              }
            />
            <MetricBox
              label="LTFT"
              value={
                freezeFrame.longTermFuelTrimPct !== null
                  ? `${freezeFrame.longTermFuelTrimPct > 0 ? '+' : ''}${freezeFrame.longTermFuelTrimPct}%`
                  : '—'
              }
            />
            <MetricBox
              label="MAF"
              value={
                freezeFrame.mafGramsPerSec !== null ? `${freezeFrame.mafGramsPerSec} g/s` : '—'
              }
            />
          </View>
        </View>
      )}
    </View>
  );
}

function MetricBox({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metricBox}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 12,
  },
  card: {
    backgroundColor: '#111827',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1F2937',
    padding: 14,
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  flexOne: {
    flex: 1,
  },
  kicker: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.7,
    color: '#38BDF8',
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: '#F8FAFC',
    marginTop: 1,
  },
  metaLine: {
    fontSize: 12,
    color: '#94A3B8',
    fontWeight: '600',
  },
  statusBadge: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeGreen: {
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    borderColor: 'rgba(16, 185, 129, 0.45)',
  },
  badgeAmber: {
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
    borderColor: 'rgba(245, 158, 11, 0.45)',
  },
  badgeRed: {
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    borderColor: 'rgba(239, 68, 68, 0.45)',
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  textGreen: {
    color: '#34D399',
  },
  textAmber: {
    color: '#FBBF24',
  },
  textRed: {
    color: '#F87171',
  },
  pillGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  monitorPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  pillReady: {
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
    borderColor: 'rgba(16, 185, 129, 0.3)',
  },
  pillPending: {
    backgroundColor: 'rgba(245, 158, 11, 0.08)',
    borderColor: 'rgba(245, 158, 11, 0.3)',
  },
  monitorDot: {
    fontSize: 9,
    color: '#CBD5E1',
  },
  monitorLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  metricGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  metricBox: {
    minWidth: 74,
    flexGrow: 1,
    backgroundColor: '#0B1220',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#1E293B',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  metricLabel: {
    fontSize: 10,
    color: '#94A3B8',
    fontWeight: '600',
  },
  metricValue: {
    fontSize: 13,
    color: '#F8FAFC',
    fontWeight: '700',
    marginTop: 2,
  },
});
