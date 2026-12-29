import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { UrgencyBadge } from '../components/common/UrgencyBadge';
import { OtherLightsInfoCard } from '../components/telemetry/OtherLightsInfoCard';
import { ReadinessFreezeFrameCard } from '../components/telemetry/ReadinessFreezeFrameCard';
import type { DiagnosticFinding } from '../diagnostics/DiagnosticRuleEngine';
import { DTC_KNOWLEDGE_BASE } from '../diagnostics/knowledgeBase';
import { useDiagnosticStore } from '../store/useDiagnosticStore';
import type { DtcRecord } from '../types/obd';
import { confirmAction } from '../utils/confirmDialog';

interface FaultsScreenProps {
  onBack: () => void;
  onSelectFinding: (finding: DiagnosticFinding) => void;
  onOpenDiagnosis: () => void;
}

function buildFallbackFindingForDtc(dtc: DtcRecord): DiagnosticFinding {
  const entry = DTC_KNOWLEDGE_BASE[dtc.code.toUpperCase()];
  if (entry) {
    return {
      id: `dtc_${dtc.status}_${dtc.code}`,
      tipo: 'codigo_individual',
      titulo: `${dtc.code} · ${entry.titulo}`,
      explicacionClara: entry.explicacionClara,
      confianzaPct: 90,
      codigosRelacionados: [dtc.code],
      evidenciaEnVivo: [],
      zonaPrincipal: entry.zonaPrincipal,
      zonasSecundarias: entry.zonasSecundarias,
      planDeAccion: entry.planDeAccion,
    };
  }
  return {
    id: `dtc_${dtc.status}_${dtc.code}`,
    tipo: 'codigo_individual',
    titulo: `Código ${dtc.code} (${dtc.status})`,
    explicacionClara:
      'Código registrado por la computadora del vehículo. Revisa conectividad, mangueras y sensores asociados antes de reemplazar piezas.',
    confianzaPct: 60,
    codigosRelacionados: [dtc.code],
    evidenciaEnVivo: [],
    zonaPrincipal: 'electrico',
    zonasSecundarias: [],
    planDeAccion: {
      inspeccionarPrimero: [
        `Buscar la definición exacta de ${dtc.code} para la marca/año de tu vehículo.`,
        'Revisar conectores, fusibles y cableado visible.',
      ],
      sePuedeLimpiar: ['Limpiar conectores eléctricos con limpiador de contactos.'],
      reemplazarSiPersiste: ['Reemplazar solo tras comprobar voltaje/resistencia del componente.'],
      urgencia: dtc.status === 'active' ? 'amarillo' : 'verde',
      consejoConduccion:
        'Si el motor vibra fuerte, se calienta o el Check Engine parpadea, no sigas manejando.',
    },
  };
}

export function FaultsScreen({
  onBack,
  onSelectFinding,
  onOpenDiagnosis,
}: FaultsScreenProps) {
  const {
    report,
    permanentDtcs,
    readiness,
    freezeFrame,
    isScanning,
    activeTransportType,
    lastDtcReadAt,
    statsNotice,
    errorMessage,
    runScan,
    clearDtcsAndRescan,
    clearStatsNotice,
    shareCurrentReport,
  } = useDiagnosticStore();

  const isDemo = activeTransportType === 'mock_simulator';
  const activeDtcs = report?.activeDtcs ?? [];
  const pendingDtcs = report?.pendingDtcs ?? [];
  const totalCodes = activeDtcs.length + pendingDtcs.length + permanentDtcs.length;

  const findGuide = (dtc: DtcRecord): DiagnosticFinding => {
    const matched = report?.findings.find((f) =>
      f.codigosRelacionados.includes(dtc.code.toUpperCase())
    );
    return matched ?? buildFallbackFindingForDtc(dtc);
  };

  const handleClearDtcs = () => {
    confirmAction(
      'Borrar códigos de falla (Modo 04)',
      isDemo
        ? 'Estás en MODO SIMULADOR: solo se borrarán los códigos de prueba en el simulador.'
        : 'Se enviará la orden Modo 04 para apagar el Check Engine y borrar códigos activos/pendientes. Los monitores de verificación I/M se reiniciarán. ¿Continuar?',
      'Borrar códigos',
      () => {
        void clearDtcsAndRescan();
      }
    );
  };

  const lastReadText = lastDtcReadAt
    ? new Date(lastDtcReadAt).toLocaleTimeString('es-MX', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : 'Aún sin leer';

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.inner}>
        <View style={styles.topRow}>
          <Pressable style={styles.backBtn} onPress={onBack}>
            <Text style={styles.backText}>← Menú</Text>
          </Pressable>
          <Pressable style={styles.navPill} onPress={onOpenDiagnosis}>
            <Text style={styles.navPillText}>Ver mapa y guía →</Text>
          </Pressable>
        </View>

        {/* Tarjeta resumen de fallas */}
        <View style={styles.heroCard}>
          <View style={styles.heroTop}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Fallas (DTCs)</Text>
              <Text style={styles.subtitle}>
                {isDemo ? 'SIMULADOR · ' : ''}Lectura completa Modos 03, 07 y 0A · {lastReadText}
              </Text>
            </View>
            {report ? <UrgencyBadge level={report.overallUrgency} /> : null}
          </View>

          <View style={styles.countersRow}>
            <CounterPill label="Activas (03)" count={activeDtcs.length} color="#F87171" />
            <CounterPill label="Pendientes (07)" count={pendingDtcs.length} color="#FBBF24" />
            <CounterPill label="Permanentes (0A)" count={permanentDtcs.length} color="#A78BFA" />
          </View>

          <View style={styles.actionsRow}>
            <Pressable
              style={[styles.btn, styles.btnPrimary]}
              onPress={() => void runScan()}
              disabled={isScanning}
            >
              {isScanning ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.btnText}>Escanear fallas</Text>
              )}
            </Pressable>
            <Pressable
              style={[styles.btn, styles.btnDanger]}
              onPress={handleClearDtcs}
              disabled={isScanning}
            >
              <Text style={styles.btnText}>Borrar códigos (04)</Text>
            </Pressable>
          </View>
          <Pressable style={styles.shareBtn} onPress={() => void shareCurrentReport()}>
            <Text style={styles.shareBtnText}>Compartir reporte al mecánico</Text>
          </Pressable>
        </View>

        {statsNotice ? (
          <Pressable style={styles.noticeBox} onPress={clearStatsNotice}>
            <Text style={styles.noticeText}>{statsNotice}</Text>
          </Pressable>
        ) : null}

        {errorMessage ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{errorMessage}</Text>
          </View>
        ) : null}

        {/* Estado limpio si no hay códigos */}
        {totalCodes === 0 && !isScanning ? (
          <View style={styles.cleanCard}>
            <Text style={styles.cleanTitle}>✓ Sin códigos de falla en el motor</Text>
            <Text style={styles.cleanSub}>
              No se encontraron códigos activos (03), pendientes (07) ni permanentes (0A) en la ECU de
              motor. Si sigue prendida alguna luz de Bolsa de aire, ABS o llantas, revisa la nota de
              abajo.
            </Text>
          </View>
        ) : (
          <>
            <DtcGroup
              title="Activas / Confirmadas (Modo 03)"
              subtitle="Códigos que ya encendieron la luz Check Engine."
              accent="#F87171"
              dtcs={activeDtcs}
              onPressDtc={(dtc) => onSelectFinding(findGuide(dtc))}
            />
            <DtcGroup
              title="Pendientes / En observación (Modo 07)"
              subtitle="Fallas detectadas recientemente que aún no se confirman."
              accent="#FBBF24"
              dtcs={pendingDtcs}
              onPressDtc={(dtc) => onSelectFinding(findGuide(dtc))}
            />
            <DtcGroup
              title="Permanentes (Modo 0A)"
              subtitle="No se borran con Modo 04; la ECU los quita sola al completar ciclos de manejo tras reparar."
              accent="#A78BFA"
              dtcs={permanentDtcs}
              onPressDtc={(dtc) => onSelectFinding(findGuide(dtc))}
            />
          </>
        )}

        {/* Monitores I/M y Freeze Frame */}
        <ReadinessFreezeFrameCard readiness={readiness} freezeFrame={freezeFrame} />

        {/* Explicación sobre Airbag/ABS/TPMS */}
        <OtherLightsInfoCard />
      </View>
    </ScrollView>
  );
}

function CounterPill({ label, count, color }: { label: string; count: number; color: string }) {
  return (
    <View style={[styles.counterCard, { borderColor: count > 0 ? `${color}66` : '#1E293B' }]}>
      <Text style={[styles.counterNum, { color: count > 0 ? color : '#64748B' }]}>{count}</Text>
      <Text style={styles.counterLabel}>{label}</Text>
    </View>
  );
}

function DtcGroup({
  title,
  subtitle,
  accent,
  dtcs,
  onPressDtc,
}: {
  title: string;
  subtitle: string;
  accent: string;
  dtcs: readonly DtcRecord[];
  onPressDtc: (dtc: DtcRecord) => void;
}) {
  if (dtcs.length === 0) return null;
  return (
    <View style={styles.groupWrap}>
      <View style={styles.groupHeader}>
        <Text style={[styles.groupTitle, { color: accent }]}>{title}</Text>
        <Text style={styles.groupSub}>{subtitle}</Text>
      </View>
      {dtcs.map((dtc) => {
        const kb = DTC_KNOWLEDGE_BASE[dtc.code.toUpperCase()];
        return (
          <Pressable
            key={`${dtc.status}_${dtc.code}`}
            style={[styles.dtcCard, { borderLeftColor: accent }]}
            onPress={() => onPressDtc(dtc)}
          >
            <View style={styles.dtcTop}>
              <View style={[styles.codePill, { backgroundColor: `${accent}22` }]}>
                <Text style={[styles.codeText, { color: accent }]}>{dtc.code}</Text>
              </View>
              <Text style={styles.dtcTitle}>{kb?.titulo ?? 'Código OBD-II registrado'}</Text>
            </View>
            <Text style={styles.dtcDesc} numberOfLines={3}>
              {kb?.explicacionClara ??
                'Toca para ver pasos básicos de inspección, limpieza y diagnóstico.'}
            </Text>
            <Text style={styles.dtcCta}>Ver qué hacer paso a paso →</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingBottom: 38, alignItems: 'center' },
  inner: { width: '100%', maxWidth: 720, gap: 12 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backBtn: {
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  backText: { color: '#E2E8F0', fontSize: 12, fontWeight: '700' },
  navPill: {
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  navPillText: { color: '#38BDF8', fontSize: 11, fontWeight: '700' },
  heroCard: {
    backgroundColor: '#111827',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 16,
    gap: 12,
  },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  title: { fontSize: 22, fontWeight: '800', color: '#F8FAFC' },
  subtitle: { fontSize: 11, color: '#94A3B8', marginTop: 2 },
  countersRow: { flexDirection: 'row', gap: 8 },
  counterCard: {
    flex: 1,
    backgroundColor: '#0B1220',
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  counterNum: { fontSize: 22, fontWeight: '800' },
  counterLabel: { fontSize: 10, color: '#94A3B8', fontWeight: '700', marginTop: 2, textAlign: 'center' },
  actionsRow: { flexDirection: 'row', gap: 8 },
  btn: {
    flex: 1,
    borderRadius: 11,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnPrimary: { backgroundColor: '#0284C7' },
  btnDanger: { backgroundColor: '#B45309' },
  btnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  shareBtn: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: 'center',
  },
  shareBtnText: { color: '#E2E8F0', fontSize: 12, fontWeight: '700' },
  noticeBox: {
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.45)',
    borderRadius: 12,
    padding: 11,
  },
  noticeText: { color: '#A7F3D0', fontSize: 12, fontWeight: '700' },
  errorBox: {
    backgroundColor: 'rgba(248, 113, 113, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.45)',
    borderRadius: 12,
    padding: 11,
  },
  errorText: { color: '#FCA5A5', fontSize: 12, fontWeight: '600' },
  cleanCard: {
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.35)',
    borderRadius: 16,
    padding: 16,
    gap: 5,
  },
  cleanTitle: { color: '#34D399', fontSize: 15, fontWeight: '800' },
  cleanSub: { color: '#CBD5E1', fontSize: 12, lineHeight: 18 },
  groupWrap: { gap: 8 },
  groupHeader: { gap: 2, marginTop: 2 },
  groupTitle: { fontSize: 14, fontWeight: '800' },
  groupSub: { fontSize: 11, color: '#94A3B8' },
  dtcCard: {
    backgroundColor: '#111827',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1E293B',
    borderLeftWidth: 4,
    padding: 13,
    gap: 7,
  },
  dtcTop: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  codePill: { borderRadius: 8, paddingHorizontal: 9, paddingVertical: 4 },
  codeText: { fontSize: 13, fontWeight: '800', letterSpacing: 0.4 },
  dtcTitle: { color: '#F8FAFC', fontSize: 13, fontWeight: '700', flex: 1 },
  dtcDesc: { color: '#CBD5E1', fontSize: 12, lineHeight: 17 },
  dtcCta: { color: '#38BDF8', fontSize: 11, fontWeight: '700' },
});
