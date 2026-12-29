import React, { useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { CloudAuthCard } from '../components/common/CloudAuthCard';
import { UrgencyBadge } from '../components/common/UrgencyBadge';
import type {
  MaintenanceActionType,
  ScanHistoryEntry,
} from '../services/ScanHistoryService';
import { formatReportAsText } from '../services/WorkshopReportService';
import { useDiagnosticStore } from '../store/useDiagnosticStore';
import { VEHICLE_ZONE_LABELS } from '../types/obd';
import type { UrgencyLevel, VehicleZone } from '../types/obd';

interface HistoryScreenProps {
  onBack: () => void;
  initialEntryId?: string | null;
}

const ACTION_TYPES: ReadonlyArray<{ type: MaintenanceActionType; label: string }> = [
  { type: 'inspeccionado', label: 'Inspeccionado' },
  { type: 'limpiado', label: 'Limpiado' },
  { type: 'reemplazado', label: 'Reemplazado' },
];

const QUICK_COMPONENTS_BY_ZONE: Record<VehicleZone, readonly string[]> = {
  admision: ['Sensor MAF', 'Cuerpo de aceleración', 'Filtro / ducto de aire'],
  encendido: ['Bobina Cilindro 1', 'Juego de bujías', 'Conector de bobina'],
  distribucion_vvt: ['Solenoide VVT (OCV)', 'Malla filtrante VVT', 'Aceite y filtro'],
  combustible: ['Inyectores', 'Válvula PCV', 'Filtro / bomba combustible'],
  escape_o2: ['Sensor O2 delantero', 'Sensor O2 trasero', 'Catalizador / escape'],
  enfriamiento: ['Termostato', 'Anticongelante / purga', 'Motoventilador'],
  electrico: ['Bornes de batería', 'Alternador', 'Tierras al chasis'],
};

export function HistoryScreen({ onBack, initialEntryId = null }: HistoryScreenProps) {
  const {
    scanHistory,
    historyLoaded,
    reportNotice,
    cloudSyncConfigured,
    isSyncingCloud,
    loadHistory,
    recordMaintenanceAction,
    getPreviousEntryForEntry,
    getComparisonForEntry,
    deleteHistoryEntry,
    shareHistoryEntryReport,
    syncEntryToVps,
    clearReportNotice,
  } = useDiagnosticStore();

  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(initialEntryId);
  const [searchQuery, setSearchQuery] = useState('');
  const [urgencyFilter, setUrgencyFilter] = useState<UrgencyLevel | 'all'>('all');

  // Formulario rápido de bitácora
  const [actionType, setActionType] = useState<MaintenanceActionType>('limpiado');
  const [componentText, setComponentText] = useState('');
  const [actionNote, setActionNote] = useState('');
  const [selectedZone, setSelectedZone] = useState<VehicleZone | undefined>(undefined);
  const [showTextPreview, setShowTextPreview] = useState(false);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toUpperCase();
    return scanHistory.filter((entry) => {
      if (urgencyFilter !== 'all' && entry.overallUrgency !== urgencyFilter) {
        return false;
      }
      if (!q) return true;

      const vinMatch = (entry.vin ?? '').toUpperCase().includes(q);
      const labelMatch = (entry.vehicleLabel ?? '').toUpperCase().includes(q);
      const dtcMatch =
        entry.activeDtcs.some((d) => d.code.toUpperCase().includes(q)) ||
        entry.pendingDtcs.some((d) => d.code.toUpperCase().includes(q));
      return vinMatch || labelMatch || dtcMatch;
    });
  }, [scanHistory, searchQuery, urgencyFilter]);

  const selectedEntry: ScanHistoryEntry | null = useMemo(
    () => scanHistory.find((e) => e.id === selectedEntryId) ?? null,
    [scanHistory, selectedEntryId]
  );

  // ============================================================================
  // VISTA DE DETALLE DE UN ESCANEO + ANTES/DESPUÉS + BITÁCORA + REPORTE TALLER
  // ============================================================================
  if (selectedEntry) {
    const previousEntry = getPreviousEntryForEntry(selectedEntry.id);
    const comparison = getComparisonForEntry(selectedEntry.id);
    const primaryZone = selectedEntry.findings[0]?.zonaPrincipal ?? 'admision';
    const quickComponents = QUICK_COMPONENTS_BY_ZONE[primaryZone];
    const reportPreviewText = showTextPreview
      ? formatReportAsText(selectedEntry, previousEntry)
      : '';

    const handleLogAction = async () => {
      const comp = componentText.trim() || quickComponents[0] || 'Componente revisado';
      await recordMaintenanceAction(selectedEntry.id, {
        type: actionType,
        componente: comp,
        zona: selectedZone ?? primaryZone,
        findingId: selectedEntry.findings[0]?.id,
        nota: actionNote.trim(),
      });
      setComponentText('');
      setActionNote('');
    };

    return (
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.headerRow}>
          <Pressable
            onPress={() => {
              setSelectedEntryId(null);
              setShowTextPreview(false);
              clearReportNotice();
            }}
            style={styles.backBtn}
          >
            <Text style={styles.backText}>← Historial</Text>
          </Pressable>
          <UrgencyBadge level={selectedEntry.overallUrgency} />
        </View>

        <View style={styles.card}>
          <Text style={styles.title}>
            {selectedEntry.vehicleLabel ?? selectedEntry.vin ?? 'Vehículo sin VIN'}
          </Text>
          <Text style={styles.metaText}>
            VIN: {selectedEntry.vin ?? 'No disponible'} • {formatDate(selectedEntry.timestamp)}
          </Text>
          <Text style={styles.scoreText}>Salud: {selectedEntry.healthScore}/100</Text>
          <Text style={styles.bodyText}>{selectedEntry.resumenEjecutivo}</Text>

          <View style={styles.dtcRow}>
            {selectedEntry.activeDtcs.length === 0 && selectedEntry.pendingDtcs.length === 0 ? (
              <View style={styles.okPill}>
                <Text style={styles.okPillText}>0 códigos DTC</Text>
              </View>
            ) : (
              <>
                {selectedEntry.activeDtcs.map((d) => (
                  <View key={`act-${d.code}`} style={styles.dtcPillRed}>
                    <Text style={styles.dtcPillRedText}>{d.code} (Activo)</Text>
                  </View>
                ))}
                {selectedEntry.pendingDtcs.map((d) => (
                  <View key={`pend-${d.code}`} style={styles.dtcPillAmber}>
                    <Text style={styles.dtcPillAmberText}>{d.code} (Pendiente)</Text>
                  </View>
                ))}
              </>
            )}
          </View>
        </View>

        {/* Comparativa Antes vs. Después (mismo VIN) */}
        {comparison && previousEntry ? (
          <View style={styles.compareCard}>
            <Text style={styles.sectionTitle}>Comparativa Antes vs. Después</Text>
            <Text style={styles.metaText}>
              Comparado contra escaneo del {formatDate(previousEntry.timestamp)}
            </Text>

            <View style={styles.deltaRow}>
              <DeltaPill
                label="Salud"
                value={`${comparison.healthScoreDelta >= 0 ? '+' : ''}${comparison.healthScoreDelta} pts`}
                positive={comparison.healthScoreDelta >= 0}
              />
              <DeltaPill
                label="Fuel Trim Σ"
                value={
                  comparison.telemetryDeltas.totalFuelTrimDeltaPct !== null
                    ? `${comparison.telemetryDeltas.totalFuelTrimDeltaPct >= 0 ? '+' : ''}${
                        comparison.telemetryDeltas.totalFuelTrimDeltaPct
                      }%`
                    : '--'
                }
                positive={
                  comparison.telemetryDeltas.totalFuelTrimAfterPct !== null &&
                  Math.abs(comparison.telemetryDeltas.totalFuelTrimAfterPct) <= 10
                }
              />
              <DeltaPill
                label="MAF"
                value={
                  comparison.telemetryDeltas.mafDeltaGramsPerSec !== null
                    ? `${comparison.telemetryDeltas.mafDeltaGramsPerSec >= 0 ? '+' : ''}${
                        comparison.telemetryDeltas.mafDeltaGramsPerSec
                      } g/s`
                    : '--'
                }
                positive={(comparison.telemetryDeltas.mafDeltaGramsPerSec ?? 0) >= 0}
              />
            </View>

            {comparison.resolvedDtcs.length > 0 ? (
              <Text style={styles.resolvedText}>
                ✓ Desaparecieron: {comparison.resolvedDtcs.join(', ')}
              </Text>
            ) : null}
            {comparison.persistingDtcs.length > 0 ? (
              <Text style={styles.persistText}>
                • Persisten: {comparison.persistingDtcs.join(', ')}
              </Text>
            ) : null}
            {comparison.newDtcs.length > 0 ? (
              <Text style={styles.newCodeText}>
                ! Nuevos: {comparison.newDtcs.join(', ')}
              </Text>
            ) : null}
          </View>
        ) : (
          <View style={styles.infoBanner}>
            <Text style={styles.metaText}>
              Guarda otro escaneo del mismo VIN tras realizar limpieza o reparación para ver la comparativa automática Antes vs. Después.
            </Text>
          </View>
        )}

        {/* Registro rápido de mantenimiento */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Bitácora de Mantenimiento</Text>
          <View style={styles.typeRow}>
            {ACTION_TYPES.map((item) => (
              <Pressable
                key={item.type}
                onPress={() => setActionType(item.type)}
                style={[styles.typeChip, actionType === item.type && styles.typeChipActive]}
              >
                <Text
                  style={[
                    styles.typeChipText,
                    actionType === item.type && styles.typeChipTextActive,
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.quickRow}>
            {quickComponents.map((comp) => (
              <Pressable
                key={comp}
                onPress={() => {
                  setComponentText(comp);
                  setSelectedZone(primaryZone);
                }}
                style={styles.quickChip}
              >
                <Text style={styles.quickChipText}>+ {comp}</Text>
              </Pressable>
            ))}
          </View>

          <TextInput
            value={componentText}
            onChangeText={setComponentText}
            placeholder="Componente (ej. Sensor MAF, Solenoide VVT)"
            placeholderTextColor="#64748B"
            style={styles.input}
          />
          <TextInput
            value={actionNote}
            onChangeText={setActionNote}
            placeholder="Nota técnica opcional (ej. limpiado con spray dieléctrico)"
            placeholderTextColor="#64748B"
            style={styles.input}
          />

          <Pressable style={styles.primaryBtn} onPress={() => void handleLogAction()}>
            <Text style={styles.primaryBtnText}>Registrar en bitácora</Text>
          </Pressable>

          {selectedEntry.maintenanceActions.length > 0 ? (
            <View style={styles.logList}>
              {selectedEntry.maintenanceActions.map((act) => (
                <View key={act.id} style={styles.logItem}>
                  <View style={styles.headerRow}>
                    <Text style={styles.logBadge}>{act.type.toUpperCase()}</Text>
                    <Text style={styles.metaText}>{formatDate(act.date)}</Text>
                  </View>
                  <Text style={styles.logComponent}>
                    {act.componente}
                    {act.zona ? ` • ${VEHICLE_ZONE_LABELS[act.zona]}` : ''}
                  </Text>
                  {act.nota ? <Text style={styles.bodyText}>{act.nota}</Text> : null}
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.metaText}>Aún no hay acciones registradas en este escaneo.</Text>
          )}
        </View>

        {/* Exportar / Compartir Reporte para Taller */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Reporte para Taller</Text>
          {reportNotice ? <Text style={styles.noticeText}>{reportNotice}</Text> : null}

          <Pressable
            style={styles.shareBtn}
            onPress={() => void shareHistoryEntryReport(selectedEntry.id)}
          >
            <Text style={styles.primaryBtnText}>Compartir reporte de taller</Text>
          </Pressable>

          {cloudSyncConfigured ? (
            <Pressable
              style={styles.primaryBtn}
              disabled={isSyncingCloud}
              onPress={() => void syncEntryToVps(selectedEntry.id)}
            >
              <Text style={styles.primaryBtnText}>
                {isSyncingCloud ? 'Sincronizando con VPS...' : 'Sincronizar y generar link VPS'}
              </Text>
            </Pressable>
          ) : null}

          <View style={styles.actionFooterRow}>
            <Pressable
              style={styles.secondaryBtn}
              onPress={() => setShowTextPreview((prev) => !prev)}
            >
              <Text style={styles.secondaryBtnText}>
                {showTextPreview ? 'Ocultar vista previa' : 'Ver texto del reporte'}
              </Text>
            </Pressable>

            <Pressable
              style={styles.dangerBtn}
              onPress={async () => {
                await deleteHistoryEntry(selectedEntry.id);
                setSelectedEntryId(null);
              }}
            >
              <Text style={styles.dangerBtnText}>Eliminar</Text>
            </Pressable>
          </View>

          {showTextPreview ? (
            <View style={styles.previewBox}>
              <Text style={styles.previewText} selectable>
                {reportPreviewText}
              </Text>
            </View>
          ) : null}
        </View>
      </ScrollView>
    );
  }

  // ============================================================================
  // VISTA DE LISTADO DEL HISTORIAL PERSISTENTE
  // ============================================================================
  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.headerRow}>
        <Pressable onPress={onBack} style={styles.backBtn}>
          <Text style={styles.backText}>← Volver</Text>
        </Pressable>
        <Text style={styles.metaText}>{scanHistory.length} escaneos</Text>
      </View>

      <Text style={styles.title}>Historial y Bitácora</Text>
      <CloudAuthCard />
      <Text style={styles.metaText}>
        Filtra por VIN o código DTC, registra limpiezas/reemplazos y comparte reportes técnicos.
      </Text>

      <TextInput
        value={searchQuery}
        onChangeText={setSearchQuery}
        placeholder="Buscar por VIN o código DTC (ej. P0171, P0301)..."
        placeholderTextColor="#64748B"
        autoCapitalize="characters"
        style={styles.input}
      />

      <View style={styles.typeRow}>
        {(['all', 'rojo', 'amarillo', 'verde'] as const).map((level) => (
          <Pressable
            key={level}
            onPress={() => setUrgencyFilter(level)}
            style={[styles.typeChip, urgencyFilter === level && styles.typeChipActive]}
          >
            <Text
              style={[
                styles.typeChipText,
                urgencyFilter === level && styles.typeChipTextActive,
              ]}
            >
              {level === 'all' ? 'Todos' : level.toUpperCase()}
            </Text>
          </Pressable>
        ))}
      </View>

      {!historyLoaded ? (
        <Text style={styles.metaText}>Cargando historial...</Text>
      ) : filteredEntries.length === 0 ? (
        <View style={styles.card}>
          <Text style={styles.bodyText}>
            No hay escaneos guardados que coincidan con el filtro actual. Guarda un escaneo desde el Tablero para iniciar tu bitácora.
          </Text>
        </View>
      ) : (
        filteredEntries.map((entry) => {
          const dtcSummary =
            entry.activeDtcs.length > 0
              ? entry.activeDtcs.map((d) => d.code).join(', ')
              : 'Sin DTCs activos';
          return (
            <Pressable
              key={entry.id}
              onPress={() => setSelectedEntryId(entry.id)}
              style={styles.entryCard}
            >
              <View style={styles.headerRow}>
                <Text style={styles.entryTitle}>
                  {entry.vehicleLabel ?? entry.vin ?? 'Vehículo OBD-II'}
                </Text>
                <UrgencyBadge level={entry.overallUrgency} />
              </View>
              <Text style={styles.metaText}>
                {formatDate(entry.timestamp)} • Salud: {entry.healthScore}/100
              </Text>
              <Text style={styles.bodyText} numberOfLines={2}>
                {entry.resumenEjecutivo}
              </Text>
              <View style={styles.headerRow}>
                <Text style={styles.dtcInlineText}>DTCs: {dtcSummary}</Text>
                <Text style={styles.ctaText}>
                  {entry.maintenanceActions.length} acciones →
                </Text>
              </View>
            </Pressable>
          );
        })
      )}
    </ScrollView>
  );
}

function DeltaPill({
  label,
  value,
  positive,
}: {
  label: string;
  value: string;
  positive: boolean;
}) {
  return (
    <View style={styles.deltaPill}>
      <Text style={styles.metaText}>{label}</Text>
      <Text style={[styles.deltaValue, { color: positive ? '#34D399' : '#FBBF24' }]}>
        {value}
      </Text>
    </View>
  );
}

function formatDate(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, backgroundColor: '#0B1120', flexGrow: 1 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  backBtn: { paddingVertical: 4 },
  backText: { color: '#38BDF8', fontSize: 14, fontWeight: '700' },
  title: { color: '#F8FAFC', fontSize: 20, fontWeight: '800' },
  sectionTitle: { color: '#F8FAFC', fontSize: 15, fontWeight: '700' },
  metaText: { color: '#94A3B8', fontSize: 12, lineHeight: 17 },
  bodyText: { color: '#CBD5E1', fontSize: 13, lineHeight: 19 },
  scoreText: { color: '#38BDF8', fontSize: 14, fontWeight: '800' },
  card: {
    backgroundColor: '#111827',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1F2937',
    padding: 14,
    gap: 8,
  },
  compareCard: {
    backgroundColor: '#0F172A',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1E3A5F',
    padding: 14,
    gap: 8,
  },
  infoBanner: {
    backgroundColor: '#111827',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 12,
  },
  entryCard: {
    backgroundColor: '#111827',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#263042',
    padding: 14,
    gap: 6,
  },
  entryTitle: { color: '#F8FAFC', fontSize: 14, fontWeight: '700', flex: 1 },
  dtcRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  okPill: { backgroundColor: '#052E16', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  okPillText: { color: '#34D399', fontSize: 11, fontWeight: '700' },
  dtcPillRed: { backgroundColor: '#450A0A', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  dtcPillRedText: { color: '#F87171', fontSize: 11, fontWeight: '700' },
  dtcPillAmber: { backgroundColor: '#422006', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  dtcPillAmberText: { color: '#FBBF24', fontSize: 11, fontWeight: '700' },
  dtcInlineText: { color: '#94A3B8', fontSize: 11, fontWeight: '600' },
  ctaText: { color: '#38BDF8', fontSize: 12, fontWeight: '700' },
  deltaRow: { flexDirection: 'row', gap: 8 },
  deltaPill: {
    flex: 1,
    backgroundColor: '#111827',
    borderRadius: 8,
    padding: 8,
    borderWidth: 1,
    borderColor: '#1F2937',
  },
  deltaValue: { fontSize: 14, fontWeight: '800', marginTop: 2 },
  resolvedText: { color: '#34D399', fontSize: 12, fontWeight: '700' },
  persistText: { color: '#FBBF24', fontSize: 12, fontWeight: '600' },
  newCodeText: { color: '#F87171', fontSize: 12, fontWeight: '700' },
  typeRow: { flexDirection: 'row', gap: 6 },
  typeChip: {
    flex: 1,
    backgroundColor: '#1E293B',
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  typeChipActive: { backgroundColor: '#0284C7' },
  typeChipText: { color: '#94A3B8', fontSize: 11, fontWeight: '700' },
  typeChipTextActive: { color: '#FFFFFF' },
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  quickChip: {
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#334155',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },
  quickChipText: { color: '#CBD5E1', fontSize: 11 },
  input: {
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 9,
    paddingHorizontal: 11,
    paddingVertical: 9,
    color: '#F8FAFC',
    fontSize: 13,
  },
  primaryBtn: {
    backgroundColor: '#0284C7',
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: 'center',
  },
  shareBtn: {
    backgroundColor: '#059669',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  actionFooterRow: { flexDirection: 'row', gap: 8 },
  secondaryBtn: {
    flex: 1,
    backgroundColor: '#1E293B',
    paddingVertical: 10,
    borderRadius: 9,
    alignItems: 'center',
  },
  secondaryBtnText: { color: '#38BDF8', fontSize: 12, fontWeight: '700' },
  dangerBtn: {
    backgroundColor: '#450A0A',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 9,
    alignItems: 'center',
  },
  dangerBtnText: { color: '#F87171', fontSize: 12, fontWeight: '700' },
  logList: { gap: 8, marginTop: 4 },
  logItem: {
    backgroundColor: '#0F172A',
    borderRadius: 9,
    padding: 10,
    borderWidth: 1,
    borderColor: '#1E293B',
    gap: 3,
  },
  logBadge: { color: '#38BDF8', fontSize: 11, fontWeight: '800' },
  logComponent: { color: '#F8FAFC', fontSize: 13, fontWeight: '700' },
  noticeText: { color: '#34D399', fontSize: 12, fontWeight: '600' },
  previewBox: {
    backgroundColor: '#020617',
    borderRadius: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  previewText: { color: '#CBD5E1', fontSize: 11, fontFamily: 'monospace', lineHeight: 16 },
});
