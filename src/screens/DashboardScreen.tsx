import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { UrgencyBadge } from '../components/common/UrgencyBadge';
import { LiveTelemetryCharts } from '../components/telemetry/LiveTelemetryCharts';
import { OtherLightsInfoCard } from '../components/telemetry/OtherLightsInfoCard';
import { PlainSummaryCard } from '../components/telemetry/PlainSummaryCard';
import { ReadinessFreezeFrameCard } from '../components/telemetry/ReadinessFreezeFrameCard';
import { VehicleProfileCard } from '../components/telemetry/VehicleProfileCard';
import { VehicleZoneMap } from '../components/vehicle-map/VehicleZoneMap';
import type { DiagnosticFinding } from '../diagnostics/DiagnosticRuleEngine';
import { useDiagnosticStore } from '../store/useDiagnosticStore';
import { MockSimulatorTransport } from '../transport';
import type { VehicleZone } from '../types/obd';

interface DashboardScreenProps {
  onSelectFinding: (finding: DiagnosticFinding) => void;
  onOpenHistory?: (entryId?: string | null) => void;
  onBack?: () => void;
}

const SCENARIOS = MockSimulatorTransport.getAvailableScenarios();

export function DashboardScreen({
  onSelectFinding,
  onOpenHistory,
  onBack,
}: DashboardScreenProps) {
  const {
    report,
    readiness,
    freezeFrame,
    telemetry,
    telemetryHistory,
    isLivePolling,
    activeAdapterName,
    activeTransportType,
    simulatorScenario,
    isScanning,
    lastSavedEntryId,
    reportNotice,
    switchDemoScenario,
    runScan,
    startLivePolling,
    stopLivePolling,
    clearDtcsAndRescan,
    saveCurrentScanToHistory,
    shareCurrentReport,
    disconnect,
  } = useDiagnosticStore();

  const [selectedZone, setSelectedZone] = useState<VehicleZone | null>(null);

  // Inicia el muestreo en vivo (1s) al entrar al tablero y lo limpia al salir
  useEffect(() => {
    startLivePolling(1000);
    return () => {
      stopLivePolling();
    };
  }, [startLivePolling, stopLivePolling]);

  if (!report || !telemetry) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyText}>Ejecutando escaneo diagnóstico inteligente...</Text>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {onBack && (
        <Pressable
          onPress={onBack}
          style={{
            alignSelf: 'flex-start',
            backgroundColor: '#111827',
            borderWidth: 1,
            borderColor: '#1E293B',
            borderRadius: 10,
            paddingHorizontal: 12,
            paddingVertical: 7,
            marginBottom: 4,
          }}
        >
          <Text style={{ color: '#E2E8F0', fontSize: 12, fontWeight: '700' }}>← Menú</Text>
        </Pressable>
      )}
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.adapterText}>{activeAdapterName}</Text>
          <Text style={styles.vinText}>VIN: {report.vin ?? 'No disponible'}</Text>
        </View>
        <UrgencyBadge level={report.overallUrgency} />
      </View>

      <VehicleProfileCard vin={report.vin} />

      <PlainSummaryCard
        report={report}
        isDemoMode={activeTransportType === 'mock_simulator'}
        onSelectFinding={onSelectFinding}
        onSwitchToRealScanner={() => void disconnect()}
        onShareWorkshopReport={() => void shareCurrentReport()}
      />

      <OtherLightsInfoCard />

      <View style={styles.summaryCard}>
        <View style={styles.headerRow}>
          <Text style={styles.scoreText}>Salud del Vehículo: {report.healthScore}/100</Text>
          <Text style={styles.dtcCountText}>
            DTCs: {report.rawCounts.activeDtcs} act. / {report.rawCounts.pendingDtcs} pend.
          </Text>
        </View>
        <Text style={styles.summaryText}>{report.resumenEjecutivo}</Text>

        <View style={styles.historyToolbar}>
          <Pressable
            style={[styles.toolBtn, lastSavedEntryId && styles.toolBtnSaved]}
            onPress={() => {
              if (lastSavedEntryId && onOpenHistory) {
                onOpenHistory(lastSavedEntryId);
              } else {
                void saveCurrentScanToHistory();
              }
            }}
          >
            <Text style={styles.toolBtnText}>
              {lastSavedEntryId ? 'Guardado ✓ (Ver)' : 'Guardar escaneo'}
            </Text>
          </Pressable>

          <Pressable
            style={styles.toolBtn}
            onPress={() => void shareCurrentReport()}
          >
            <Text style={styles.toolBtnText}>Mandar al mecánico</Text>
          </Pressable>

          {onOpenHistory ? (
            <Pressable
              style={styles.toolBtn}
              onPress={() => onOpenHistory(null)}
            >
              <Text style={styles.toolBtnText}>Historial</Text>
            </Pressable>
          ) : null}
        </View>

        {reportNotice ? <Text style={styles.noticeText}>{reportNotice}</Text> : null}
      </View>

      {/* Selector rápido de escenarios cuando está activo el Simulador */}
      {activeTransportType === 'mock_simulator' ? (
        <View style={styles.scenarioSwitcher}>
          {SCENARIOS.map((sc) => (
            <Pressable
              key={sc.id}
              onPress={() => {
                setSelectedZone(null);
                void switchDemoScenario(sc.id);
              }}
              style={[
                styles.chip,
                sc.id === simulatorScenario && styles.chipActive,
              ]}
            >
              <Text style={styles.chipText}>
                Esc. {sc.code}: {sc.code === 'A' ? 'Sano' : sc.code === 'B' ? 'MAF/Pobre' : 'VVT/Misfire'}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {/* Mapa Visual SVG Interactivo del Vehículo */}
      <VehicleZoneMap
        zoneMap={report.vehicleZoneMap}
        findings={report.findings}
        selectedZone={selectedZone}
        onSelectZone={setSelectedZone}
        onSelectFinding={onSelectFinding}
      />

      {/* Gráficas de Telemetría en Vivo (RPM, STFT/LTFT, MAF, Refrigerante, Voltaje) */}
      <LiveTelemetryCharts
        history={telemetryHistory}
        isLivePolling={isLivePolling}
        onTogglePolling={() => (isLivePolling ? stopLivePolling() : startLivePolling(1000))}
      />

      {/* Monitores de Verificación (I/M Readiness 0101) y Cuadro Congelado (Mode 02) */}
      <ReadinessFreezeFrameCard readiness={readiness} freezeFrame={freezeFrame} />

      {/* Hallazgos y Diagnósticos Correlacionados */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Diagnósticos Correlacionados</Text>
        {report.findings.map((finding) => (
          <Pressable
            key={finding.id}
            onPress={() => onSelectFinding(finding)}
            style={styles.findingCard}
          >
            <View style={styles.headerRow}>
              <Text style={styles.findingTitle}>{finding.titulo}</Text>
              <UrgencyBadge level={finding.planDeAccion.urgencia} />
            </View>
            <Text style={styles.findingDesc} numberOfLines={3}>
              {finding.explicacionClara}
            </Text>
            <Text style={styles.cta}>Ver pasos: Inspeccionar → Limpiar → Reemplazar →</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.actionsRow}>
        <Pressable style={styles.btn} onPress={runScan} disabled={isScanning}>
          <Text style={styles.btnText}>{isScanning ? 'Escaneando...' : 'Re-escanear'}</Text>
        </Pressable>
        <Pressable style={styles.btnWarn} onPress={clearDtcsAndRescan} disabled={isScanning}>
          <Text style={styles.btnText}>Borrar DTCs (04)</Text>
        </Pressable>
        <Pressable style={styles.btnGhost} onPress={disconnect}>
          <Text style={styles.btnText}>Desconectar</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 16, backgroundColor: '#0B1120', flexGrow: 1 },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#0B1120' },
  emptyText: { color: '#94A3B8' },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  adapterText: { color: '#F8FAFC', fontWeight: '700', fontSize: 15 },
  vinText: { color: '#94A3B8', fontSize: 12 },
  summaryCard: {
    backgroundColor: '#111827',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#1F2937',
    gap: 6,
  },
  scoreText: { color: '#38BDF8', fontSize: 15, fontWeight: '800' },
  dtcCountText: { color: '#94A3B8', fontSize: 11, fontWeight: '600' },
  summaryText: { color: '#E2E8F0', fontSize: 13, lineHeight: 19 },
  historyToolbar: { flexDirection: 'row', gap: 6, marginTop: 4 },
  toolBtn: {
    flex: 1,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 8,
    alignItems: 'center',
  },
  toolBtnSaved: { borderColor: '#22C55E', backgroundColor: '#052E16' },
  toolBtnText: { color: '#E2E8F0', fontSize: 11, fontWeight: '700' },
  noticeText: { color: '#34D399', fontSize: 11, fontWeight: '600', marginTop: 2 },
  scenarioSwitcher: { flexDirection: 'row', gap: 6, justifyContent: 'space-between' },
  chip: {
    flex: 1,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#1E293B',
    alignItems: 'center',
  },
  chipActive: { backgroundColor: '#0284C7' },
  chipText: { color: '#F8FAFC', fontSize: 11, fontWeight: '700' },
  section: { gap: 10 },
  sectionTitle: { color: '#F8FAFC', fontSize: 16, fontWeight: '700' },
  findingCard: {
    backgroundColor: '#111827',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#263042',
    gap: 8,
  },
  findingTitle: { color: '#F8FAFC', fontSize: 14, fontWeight: '700', flex: 1 },
  findingDesc: { color: '#CBD5E1', fontSize: 13, lineHeight: 18 },
  cta: { color: '#38BDF8', fontSize: 12, fontWeight: '600' },
  actionsRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  btn: { flex: 1, backgroundColor: '#0284C7', padding: 11, borderRadius: 10, alignItems: 'center' },
  btnWarn: { flex: 1, backgroundColor: '#B45309', padding: 11, borderRadius: 10, alignItems: 'center' },
  btnGhost: { backgroundColor: '#334155', padding: 11, borderRadius: 10, alignItems: 'center' },
  btnText: { color: '#FFF', fontSize: 12, fontWeight: '700' },
});
