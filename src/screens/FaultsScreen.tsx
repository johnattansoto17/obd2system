import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { AppIcon } from '../components/common/AppIcon';
import { UrgencyBadge } from '../components/common/UrgencyBadge';
import { OtherLightsInfoCard } from '../components/telemetry/OtherLightsInfoCard';
import { ReadinessFreezeFrameCard } from '../components/telemetry/ReadinessFreezeFrameCard';
import type { DiagnosticFinding } from '../diagnostics/DiagnosticRuleEngine';
import { DTC_KNOWLEDGE_BASE } from '../diagnostics/knowledgeBase';
import { useDiagnosticStore } from '../store/useDiagnosticStore';
import { COLORS, FONT_FAMILY, RADIUS } from '../theme/tokens';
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
        'Si el motor vibra fuerte, se calienta o el Check Engine parpadea, detén la marcha pronto.',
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
        ? 'Estás en modo simulador: solo se borrarán los códigos de prueba.'
        : 'Se enviará la orden Modo 04 para apagar el Check Engine y borrar códigos activos/pendientes. Los monitores I/M se reiniciarán. ¿Continuar?',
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
    : 'Sin leer';

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.inner}>
        <View style={styles.topRow}>
          <Pressable style={styles.backBtn} onPress={onBack}>
            <AppIcon name="arrowLeft" size={14} color={COLORS.textSecondary} />
            <Text style={styles.backText}>Menú</Text>
          </Pressable>
          <Pressable style={styles.navPill} onPress={onOpenDiagnosis}>
            <Text style={styles.navPillText}>Mapa y guía</Text>
            <AppIcon name="arrowRight" size={13} color={COLORS.textSecondary} />
          </Pressable>
        </View>

        <View style={styles.heroCard}>
          <View style={styles.heroTop}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Fallas (DTCs)</Text>
              <Text style={styles.subtitle}>
                {isDemo ? 'Simulador · ' : ''}Modos 03 / 07 / 0A · Lectura {lastReadText}
              </Text>
            </View>
            {report ? <UrgencyBadge level={report.overallUrgency} /> : null}
          </View>

          <View style={styles.countersRow}>
            <CounterPill label="ACTIVAS (03)" count={activeDtcs.length} color={COLORS.danger} />
            <CounterPill label="PENDIENTES (07)" count={pendingDtcs.length} color={COLORS.warn} />
            <CounterPill label="PERMANENTES (0A)" count={permanentDtcs.length} color={COLORS.steel} />
          </View>

          <View style={styles.actionsRow}>
            <Pressable
              style={[styles.btn, styles.btnPrimary]}
              onPress={() => void runScan()}
              disabled={isScanning}
            >
              {isScanning ? (
                <ActivityIndicator size="small" color={COLORS.textPrimary} />
              ) : (
                <>
                  <AppIcon name="refresh" size={13} color="#93C5FD" />
                  <Text style={[styles.btnText, { color: '#93C5FD' }]}>Escanear fallas</Text>
                </>
              )}
            </Pressable>
            <Pressable
              style={[styles.btn, styles.btnDanger]}
              onPress={handleClearDtcs}
              disabled={isScanning}
            >
              <AppIcon name="trash" size={13} color="#F3B4B4" />
              <Text style={[styles.btnText, { color: '#F3B4B4' }]}>Borrar códigos (04)</Text>
            </Pressable>
          </View>

          <Pressable style={styles.shareBtn} onPress={() => void shareCurrentReport()}>
            <AppIcon name="share" size={13} color={COLORS.textSecondary} />
            <Text style={styles.shareBtnText}>Compartir informe técnico</Text>
          </Pressable>
        </View>

        {statsNotice ? (
          <Pressable style={styles.noticeBox} onPress={clearStatsNotice}>
            <AppIcon name="check" size={13} color={COLORS.ok} />
            <Text style={styles.noticeText}>{statsNotice}</Text>
          </Pressable>
        ) : null}

        {errorMessage ? (
          <View style={styles.errorBox}>
            <AppIcon name="alert" size={13} color={COLORS.danger} />
            <Text style={styles.errorText}>{errorMessage}</Text>
          </View>
        ) : null}

        {totalCodes === 0 && !isScanning ? (
          <View style={styles.cleanCard}>
            <View style={styles.cleanHeader}>
              <AppIcon name="check" size={16} color={COLORS.ok} />
              <Text style={styles.cleanTitle}>Sin códigos registrados</Text>
            </View>
            <Text style={styles.cleanSub}>
              No se detectaron fallas activas (03), pendientes (07) ni permanentes (0A) en el módulo
              de motor. Las luces de Bolsa de aire, ABS o TPMS corresponden a módulos propietarios.
            </Text>
          </View>
        ) : (
          <>
            <DtcGroup
              title="ACTIVAS / CONFIRMADAS · MODO 03"
              subtitle="Códigos que encendieron el testigo Check Engine."
              accent={COLORS.danger}
              dtcs={activeDtcs}
              onPressDtc={(dtc) => onSelectFinding(findGuide(dtc))}
            />
            <DtcGroup
              title="PENDIENTES / EN OBSERVACIÓN · MODO 07"
              subtitle="Fallas detectadas recientemente que aún no se confirman."
              accent={COLORS.warn}
              dtcs={pendingDtcs}
              onPressDtc={(dtc) => onSelectFinding(findGuide(dtc))}
            />
            <DtcGroup
              title="PERMANENTES · MODO 0A"
              subtitle="No se borran con Modo 04; la ECU los elimina tras ciclos de manejo válidos."
              accent={COLORS.steel}
              dtcs={permanentDtcs}
              onPressDtc={(dtc) => onSelectFinding(findGuide(dtc))}
            />
          </>
        )}

        <ReadinessFreezeFrameCard readiness={readiness} freezeFrame={freezeFrame} />
        <OtherLightsInfoCard />
      </View>
    </ScrollView>
  );
}

function CounterPill({ label, count, color }: { label: string; count: number; color: string }) {
  return (
    <View
      style={[
        styles.counterCard,
        { borderColor: count > 0 ? `${color}4D` : COLORS.border },
      ]}
    >
      <Text style={[styles.counterNum, { color: count > 0 ? color : COLORS.textMuted }]}>
        {count}
      </Text>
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
              <View style={[styles.codePill, { borderColor: `${accent}44`, backgroundColor: `${accent}14` }]}>
                <Text style={[styles.codeText, { color: accent }]}>{dtc.code}</Text>
              </View>
              <Text style={styles.dtcTitle}>{kb?.titulo ?? 'Código OBD-II registrado'}</Text>
              <AppIcon name="arrowRight" size={14} color={COLORS.textMuted} />
            </View>
            <Text style={styles.dtcDesc} numberOfLines={3}>
              {kb?.explicacionClara ??
                'Toca para consultar pasos de inspección, limpieza y diagnóstico.'}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 18, paddingBottom: 42, alignItems: 'center' },
  inner: { width: '100%', maxWidth: 740, gap: 12 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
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
  navPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  navPillText: { fontFamily: FONT_FAMILY.sans, color: COLORS.textSecondary, fontSize: 11, fontWeight: '500' },
  heroCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    gap: 12,
  },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  title: { fontFamily: FONT_FAMILY.sans, fontSize: 20, fontWeight: '600', color: COLORS.textPrimary, letterSpacing: -0.3 },
  subtitle: { fontFamily: FONT_FAMILY.mono, fontSize: 10, color: COLORS.textMuted, marginTop: 2 },
  countersRow: { flexDirection: 'row', gap: 8 },
  counterCard: {
    flex: 1,
    backgroundColor: COLORS.surfaceInset,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  counterNum: { fontFamily: FONT_FAMILY.mono, fontSize: 20, fontWeight: '600', fontVariant: ['tabular-nums'] },
  counterLabel: { fontFamily: FONT_FAMILY.mono, fontSize: 8.5, color: COLORS.textMuted, fontWeight: '600', letterSpacing: 0.7, marginTop: 2, textAlign: 'center' },
  actionsRow: { flexDirection: 'row', gap: 8 },
  btn: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnPrimary: { backgroundColor: COLORS.accentSoft, borderColor: COLORS.accentBorder },
  btnDanger: { backgroundColor: COLORS.dangerSoft, borderColor: COLORS.dangerBorder },
  btnText: { fontFamily: FONT_FAMILY.sans, fontSize: 12, fontWeight: '600' },
  shareBtn: {
    flexDirection: 'row',
    gap: 6,
    backgroundColor: COLORS.surfaceInset,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.sm,
    paddingVertical: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shareBtnText: { fontFamily: FONT_FAMILY.sans, color: COLORS.textSecondary, fontSize: 11.5, fontWeight: '500' },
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
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.dangerSoft,
    borderWidth: 1,
    borderColor: COLORS.dangerBorder,
    borderRadius: RADIUS.md,
    padding: 10,
  },
  errorText: { flex: 1, fontFamily: FONT_FAMILY.sans, color: '#F3B4B4', fontSize: 11.5, fontWeight: '500' },
  cleanCard: {
    backgroundColor: COLORS.okSoft,
    borderWidth: 1,
    borderColor: COLORS.okBorder,
    borderRadius: RADIUS.lg,
    padding: 15,
    gap: 6,
  },
  cleanHeader: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  cleanTitle: { fontFamily: FONT_FAMILY.sans, color: COLORS.ok, fontSize: 13.5, fontWeight: '600' },
  cleanSub: { fontFamily: FONT_FAMILY.sans, color: COLORS.textSecondary, fontSize: 11.5, lineHeight: 17 },
  groupWrap: { gap: 7 },
  groupHeader: { gap: 2, marginTop: 4 },
  groupTitle: { fontFamily: FONT_FAMILY.mono, fontSize: 10, fontWeight: '600', letterSpacing: 1.1 },
  groupSub: { fontFamily: FONT_FAMILY.sans, fontSize: 11, color: COLORS.textMuted },
  dtcCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderLeftWidth: 3,
    padding: 13,
    gap: 7,
  },
  dtcTop: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  codePill: { borderRadius: RADIUS.xs, borderWidth: 1, paddingHorizontal: 8, paddingVertical: 3 },
  codeText: { fontFamily: FONT_FAMILY.mono, fontSize: 12, fontWeight: '600', letterSpacing: 0.5 },
  dtcTitle: { fontFamily: FONT_FAMILY.sans, color: COLORS.textPrimary, fontSize: 12.5, fontWeight: '600', flex: 1 },
  dtcDesc: { fontFamily: FONT_FAMILY.sans, color: COLORS.textSecondary, fontSize: 11.5, lineHeight: 16.5 },
});
