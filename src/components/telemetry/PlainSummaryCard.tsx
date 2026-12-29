import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { DiagnosticFinding, DiagnosticReport } from '../../diagnostics/DiagnosticRuleEngine';

interface PlainSummaryCardProps {
  report: DiagnosticReport;
  isDemoMode: boolean;
  onSelectFinding: (finding: DiagnosticFinding) => void;
  onSwitchToRealScanner: () => void;
  onShareWorkshopReport: () => void;
}

export function PlainSummaryCard({
  report,
  isDemoMode,
  onSelectFinding,
  onSwitchToRealScanner,
  onShareWorkshopReport,
}: PlainSummaryCardProps) {
  const topFinding = report.findings[0] ?? null;

  const canDriveConfig =
    report.overallUrgency === 'rojo'
      ? {
          badge: 'NO RECOMENDADO MANEJAR LEJOS',
          title: 'Atención urgente — evita forzar el motor',
          color: '#F87171',
          bg: 'rgba(239, 68, 68, 0.14)',
          border: 'rgba(239, 68, 68, 0.45)',
        }
      : report.overallUrgency === 'amarillo'
        ? {
            badge: 'SÍ, PERO CON CUIDADO',
            title: 'Puedes moverte, revisa pronto para no dañar más piezas',
            color: '#FBBF24',
            bg: 'rgba(245, 158, 11, 0.14)',
            border: 'rgba(245, 158, 11, 0.45)',
          }
        : {
            badge: 'SÍ, TODO EN ORDEN',
            title: 'Sin fallas de motor detectadas',
            color: '#34D399',
            bg: 'rgba(16, 185, 129, 0.14)',
            border: 'rgba(16, 185, 129, 0.45)',
          };

  const steps: string[] = [];
  if (topFinding) {
    const plan = topFinding.planDeAccion;
    if (plan.inspeccionarPrimero[0]) {
      steps.push(`Revisar: ${plan.inspeccionarPrimero[0]}`);
    }
    if (plan.sePuedeLimpiar[0]) {
      steps.push(`Probar limpiar: ${plan.sePuedeLimpiar[0]}`);
    }
    if (plan.reemplazarSiPersiste[0]) {
      steps.push(`Solo si sigue fallando: ${plan.reemplazarSiPersiste[0]}`);
    }
  }

  return (
    <View style={styles.wrapper}>
      {isDemoMode && (
        <View style={styles.demoBanner}>
          <View style={styles.flexOne}>
            <Text style={styles.demoKicker}>ESTÁS EN MODO SIMULADOR</Text>
            <Text style={styles.demoText}>
              Estos datos son de prueba y NO son de tu carro. Borrar códigos aquí no apaga la luz de tu camioneta.
            </Text>
          </View>
          <Pressable style={styles.demoBtn} onPress={onSwitchToRealScanner}>
            <Text style={styles.demoBtnText}>Conectar mi escáner WiFi</Text>
          </Pressable>
        </View>
      )}

      <View style={[styles.card, { borderColor: canDriveConfig.border }]}>
        <Text style={styles.kicker}>EN PALABRAS SIMPLES</Text>

        <View style={[styles.drivePill, { backgroundColor: canDriveConfig.bg, borderColor: canDriveConfig.border }]}>
          <Text style={[styles.driveLabel, { color: canDriveConfig.color }]}>
            ¿Puedo manejar? · {canDriveConfig.badge}
          </Text>
          <Text style={styles.driveSub}>{canDriveConfig.title}</Text>
        </View>

        <View style={styles.block}>
          <Text style={styles.blockTitle}>¿Qué tiene?</Text>
          <Text style={styles.blockBody}>
            {topFinding
              ? `${topFinding.titulo}. ${topFinding.explicacionClara}`
              : report.resumenEjecutivo}
          </Text>
        </View>

        {steps.length > 0 && (
          <View style={styles.block}>
            <Text style={styles.blockTitle}>¿Qué hacer paso a paso?</Text>
            {steps.map((s, idx) => (
              <Text key={s} style={styles.stepText}>
                {idx + 1}. {s}
              </Text>
            ))}
          </View>
        )}

        <View style={styles.actionsRow}>
          {topFinding && (
            <Pressable
              style={styles.secondaryBtn}
              onPress={() => onSelectFinding(topFinding)}
            >
              <Text style={styles.secondaryBtnText}>Ver guía completa</Text>
            </Pressable>
          )}
          <Pressable style={styles.primaryBtn} onPress={onShareWorkshopReport}>
            <Text style={styles.primaryBtnText}>Mandar al mecánico</Text>
          </Pressable>
        </View>

        <Text style={styles.helperText}>
          “Mandar al mecánico” arma una hoja clara para WhatsApp: arriba en español simple para ti y abajo los datos técnicos para que revisen primero lo correcto y no te cambien piezas de más.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 10,
  },
  flexOne: {
    flex: 1,
  },
  demoBanner: {
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.55)',
    borderRadius: 14,
    padding: 12,
    gap: 10,
  },
  demoKicker: {
    color: '#FBBF24',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  demoText: {
    color: '#FEF3C7',
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  demoBtn: {
    backgroundColor: '#F59E0B',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  demoBtnText: {
    color: '#0F172A',
    fontSize: 12,
    fontWeight: '800',
  },
  card: {
    backgroundColor: '#111827',
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  kicker: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
    color: '#38BDF8',
  },
  drivePill: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 9,
    gap: 2,
  },
  driveLabel: {
    fontSize: 12,
    fontWeight: '800',
  },
  driveSub: {
    fontSize: 12,
    color: '#E2E8F0',
  },
  block: {
    gap: 4,
  },
  blockTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#F8FAFC',
  },
  blockBody: {
    fontSize: 12,
    color: '#CBD5E1',
    lineHeight: 18,
  },
  stepText: {
    fontSize: 12,
    color: '#E2E8F0',
    lineHeight: 18,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  secondaryBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#334155',
    backgroundColor: '#0B1220',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  secondaryBtnText: {
    color: '#E2E8F0',
    fontSize: 12,
    fontWeight: '700',
  },
  primaryBtn: {
    flex: 1,
    backgroundColor: '#0284C7',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  helperText: {
    fontSize: 11,
    color: '#94A3B8',
    lineHeight: 15,
  },
});
