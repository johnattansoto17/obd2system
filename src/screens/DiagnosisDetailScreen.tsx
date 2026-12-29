import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { UrgencyBadge } from '../components/common/UrgencyBadge';
import type { DiagnosticFinding } from '../diagnostics/DiagnosticRuleEngine';
import type { MaintenanceActionType } from '../services/ScanHistoryService';
import { useDiagnosticStore } from '../store/useDiagnosticStore';
import { VEHICLE_ZONE_LABELS } from '../types/obd';

interface DiagnosisDetailScreenProps {
  finding: DiagnosticFinding;
  onBack: () => void;
}

export function DiagnosisDetailScreen({ finding, onBack }: DiagnosisDetailScreenProps) {
  const { planDeAccion } = finding;
  const recordActionOnCurrentScan = useDiagnosticStore((s) => s.recordActionOnCurrentScan);
  const [loggedFeedback, setLoggedFeedback] = useState<string | null>(null);

  const handleQuickLog = async (type: MaintenanceActionType) => {
    await recordActionOnCurrentScan({
      type,
      componente: VEHICLE_ZONE_LABELS[finding.zonaPrincipal],
      zona: finding.zonaPrincipal,
      findingId: finding.id,
      nota: `Acción "${type}" registrada desde detalle: ${finding.titulo}`,
    });
    setLoggedFeedback(`Registrado como "${type}" en la bitácora del escaneo.`);
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Pressable onPress={onBack} style={styles.backBtn}>
        <Text style={styles.backText}>← Volver al tablero</Text>
      </Pressable>

      <UrgencyBadge level={planDeAccion.urgencia} />
      <Text style={styles.title}>{finding.titulo}</Text>
      <Text style={styles.meta}>
        Zona principal: {VEHICLE_ZONE_LABELS[finding.zonaPrincipal]} • Confianza: {finding.confianzaPct}%
      </Text>
      <Text style={styles.explanation}>{finding.explicacionClara}</Text>

      {finding.evidenciaEnVivo.length > 0 ? (
        <StepBlock title="Evidencia de Sensores y Códigos" items={finding.evidenciaEnVivo} />
      ) : null}

      <StepBlock title="1. Qué inspeccionar primero" items={planDeAccion.inspeccionarPrimero} />
      <StepBlock title="2. Qué se puede limpiar antes de comprar piezas" items={planDeAccion.sePuedeLimpiar} />
      <StepBlock title="3. Qué pieza reemplazar si persiste" items={planDeAccion.reemplazarSiPersiste} />

      <View style={styles.adviceBox}>
        <Text style={styles.adviceTitle}>4. Consejo de conducción y urgencia</Text>
        <Text style={styles.adviceText}>{planDeAccion.consejoConduccion}</Text>
      </View>

      <View style={styles.block}>
        <Text style={styles.blockTitle}>Registrar avance en bitácora</Text>
        <View style={styles.quickLogRow}>
          {(['inspeccionado', 'limpiado', 'reemplazado'] as const).map((actionType) => (
            <Pressable
              key={actionType}
              style={styles.quickLogBtn}
              onPress={() => void handleQuickLog(actionType)}
            >
              <Text style={styles.quickLogText}>{actionType.toUpperCase()}</Text>
            </Pressable>
          ))}
        </View>
        {loggedFeedback ? <Text style={styles.feedbackText}>{loggedFeedback}</Text> : null}
      </View>
    </ScrollView>
  );
}

function StepBlock({ title, items }: { title: string; items: readonly string[] }) {
  return (
    <View style={styles.block}>
      <Text style={styles.blockTitle}>{title}</Text>
      {items.map((item, idx) => (
        <Text key={`${title}-${idx}`} style={styles.bullet}>
          • {item}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 18, gap: 14, backgroundColor: '#0B1120', flexGrow: 1 },
  backBtn: { alignSelf: 'flex-start', paddingVertical: 6 },
  backText: { color: '#38BDF8', fontWeight: '700', fontSize: 14 },
  title: { color: '#F8FAFC', fontSize: 20, fontWeight: '800' },
  meta: { color: '#94A3B8', fontSize: 12 },
  explanation: { color: '#E2E8F0', fontSize: 14, lineHeight: 21 },
  block: {
    backgroundColor: '#111827',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#1F2937',
    gap: 6,
  },
  blockTitle: { color: '#38BDF8', fontSize: 14, fontWeight: '700' },
  bullet: { color: '#CBD5E1', fontSize: 13, lineHeight: 19 },
  adviceBox: {
    backgroundColor: '#1E293B',
    borderRadius: 12,
    padding: 14,
    gap: 6,
  },
  adviceTitle: { color: '#FBBF24', fontSize: 14, fontWeight: '700' },
  adviceText: { color: '#F8FAFC', fontSize: 13, lineHeight: 19 },
  quickLogRow: { flexDirection: 'row', gap: 6, marginTop: 4 },
  quickLogBtn: {
    flex: 1,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: 'center',
  },
  quickLogText: { color: '#38BDF8', fontSize: 11, fontWeight: '700' },
  feedbackText: { color: '#34D399', fontSize: 12, marginTop: 4 },
});
