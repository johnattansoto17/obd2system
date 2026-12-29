import React, { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AppIcon } from '../components/common/AppIcon';
import type { AppIconName } from '../components/common/AppIcon';
import { OtherLightsInfoCard } from '../components/telemetry/OtherLightsInfoCard';
import { ALL_STANDARD_PIDS } from '../protocol/ObdProtocolEngine';
import { useDiagnosticStore } from '../store/useDiagnosticStore';
import { COLORS, FONT_FAMILY, RADIUS } from '../theme/tokens';
import { confirmAction } from '../utils/confirmDialog';

interface HomeHubScreenProps {
  onOpenVehicle: () => void;
  onOpenGauges: () => void;
  onOpenLiveData: () => void;
  onOpenSensors: () => void;
  onOpenFaults: () => void;
  onOpenDiagnosis: () => void;
  onOpenHistory: () => void;
  onOpenConnection: () => void;
}

/**
 * Menú principal de estética sobria / instrumento automotriz de precisión.
 */
export function HomeHubScreen({
  onOpenVehicle,
  onOpenGauges,
  onOpenLiveData,
  onOpenSensors,
  onOpenFaults,
  onOpenDiagnosis,
  onOpenHistory,
  onOpenConnection,
}: HomeHubScreenProps) {
  const {
    connectionStatus,
    activeAdapterName,
    activeTransportType,
    report,
    permanentDtcs,
    sensorReadings,
    scanHistory,
    telemetryHistory,
    statsNotice,
    vehicleProfilesLoaded,
    loadVehicleProfiles,
    getActiveVehicleSpec,
    connectDemo,
    clearAllStatistics,
    clearStatsNotice,
    disconnect,
  } = useDiagnosticStore();

  useEffect(() => {
    if (!vehicleProfilesLoaded) {
      void loadVehicleProfiles();
    }
  }, [vehicleProfilesLoaded, loadVehicleProfiles]);

  const { trim, profile } = getActiveVehicleSpec();
  const tankLiters = profile?.customTankLiters ?? trim.fuelTankLiters;
  const obdFuelPct = sensorReadings['012F']?.value ?? null;
  const fuelPct = obdFuelPct ?? profile?.manualFuelPct ?? null;
  const fuelLeftL = fuelPct !== null ? (tankLiters * fuelPct) / 100 : null;

  const isConnected = connectionStatus === 'connected';
  const isDemo = isConnected && activeTransportType === 'mock_simulator';
  const totalFaults =
    (report ? report.rawCounts.activeDtcs + report.rawCounts.pendingDtcs : 0) +
    permanentDtcs.length;
  const readableSensors = Object.keys(sensorReadings).length;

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
        {/* Barra superior de marca y estado */}
        <View style={styles.headerCard}>
          <View style={styles.brandGroup}>
            <View style={styles.brandMark}>
              <AppIcon name="brand" size={18} color={COLORS.accent} strokeWidth={1.7} />
            </View>
            <View style={styles.flexOne}>
              <Text style={styles.brand}>
                OBD<Text style={styles.brandLight}>SYSTEM</Text>
              </Text>
              <View style={styles.statusRow}>
                <View
                  style={[
                    styles.dot,
                    !isConnected
                      ? styles.dotOff
                      : isDemo
                        ? styles.dotDemo
                        : styles.dotReal,
                  ]}
                />
                <Text style={styles.statusText} numberOfLines={1}>
                  {!isConnected
                    ? 'Sin escáner vinculado'
                    : isDemo
                      ? 'Modo simulador'
                      : activeAdapterName ?? 'Conectado'}
                </Text>
              </View>
            </View>
          </View>

          {isConnected ? (
            <Pressable style={styles.ghostActionBtn} onPress={() => void disconnect()}>
              <Text style={styles.ghostActionText}>Desconectar</Text>
            </Pressable>
          ) : (
            <Pressable style={styles.primaryActionBtn} onPress={onOpenConnection}>
              <Text style={styles.primaryActionText}>Conectar</Text>
            </Pressable>
          )}
        </View>

        {/* Acceso rápido cuando no hay escáner conectado */}
        {!isConnected && (
          <View style={styles.quickConnectRow}>
            <Pressable style={styles.quickPrimaryCard} onPress={onOpenConnection}>
              <View style={styles.quickIconWrap}>
                <AppIcon name="wifi" size={16} color={COLORS.accent} />
              </View>
              <View style={styles.flexOne}>
                <Text style={styles.quickTitle}>Conectar escáner ELM327</Text>
                <Text style={styles.quickSub}>192.168.0.10:35000 · WiFi TCP / BLE</Text>
              </View>
              <AppIcon name="arrowRight" size={15} color={COLORS.textMuted} />
            </Pressable>

            <Pressable
              style={styles.quickDemoCard}
              onPress={() => void connectDemo('lean_maf_dirty')}
            >
              <AppIcon name="play" size={14} color={COLORS.textPrimary} />
              <Text style={styles.quickDemoTitle}>Demo</Text>
            </Pressable>
          </View>
        )}

        {isDemo && (
          <Pressable
            style={styles.demoStrip}
            onPress={() => {
              void disconnect().then(() => onOpenConnection());
            }}
          >
            <View style={styles.demoDot} />
            <Text style={styles.demoStripText}>
              Sesión en simulador. Toca para vincular tu escáner WiFi real.
            </Text>
            <AppIcon name="arrowRight" size={14} color={COLORS.warn} />
          </Pressable>
        )}

        {statsNotice ? (
          <Pressable style={styles.noticeBox} onPress={clearStatsNotice}>
            <AppIcon name="check" size={14} color={COLORS.ok} />
            <Text style={styles.noticeText}>{statsNotice}</Text>
          </Pressable>
        ) : null}

        {/* Tarjeta del vehículo seleccionado / Ficha técnica */}
        <Pressable style={styles.vehicleBanner} onPress={onOpenVehicle}>
          <View style={styles.vehicleIconBox}>
            <AppIcon name="truck" size={17} color={COLORS.accent} strokeWidth={1.6} />
          </View>
          <View style={styles.flexOne}>
            <Text style={styles.vehicleKicker}>
              {profile?.nickname ? profile.nickname.toUpperCase() : 'VEHÍCULO ACTIVO'}
            </Text>
            <Text style={styles.vehicleName} numberOfLines={1}>
              {trim.displayName}
            </Text>
            <Text style={styles.vehicleMeta}>
              {trim.cabType} · Tanque {fuelLeftL !== null ? `${fuelLeftL.toFixed(1)}/` : ''}
              {tankLiters} L · Aceite {trim.oil.capacityLiters} L ({trim.oil.viscosity})
            </Text>
          </View>
          <View style={styles.vehicleCta}>
            <Text style={styles.vehicleCtaText}>Ficha</Text>
            <AppIcon name="arrowRight" size={13} color={COLORS.textMuted} />
          </View>
        </Pressable>

        <Text style={styles.sectionLabel}>INSTRUMENTACIÓN Y DIAGNÓSTICO</Text>

        {/* Cuadrícula sobria 2×3 */}
        <View style={styles.grid}>
          <HubTile
            icon="gauge"
            badge="RELOJES"
            title="Tablero de instrumentos"
            subtitle="Indicadores analógicos de RPM, velocidad, temperatura y carga."
            onPress={onOpenGauges}
          />
          <HubTile
            icon="activity"
            badge={telemetryHistory.length > 0 ? `${telemetryHistory.length} PTS` : 'EN VIVO'}
            title="Datos en tiempo real"
            subtitle="Curvas de telemetría continua con registros Mín y Máx."
            onPress={onOpenLiveData}
          />
          <HubTile
            icon="sensors"
            badge={
              isConnected
                ? `${readableSensors}/${ALL_STANDARD_PIDS.length}`
                : `${ALL_STANDARD_PIDS.length} PIDS`
            }
            title="Todos los sensores"
            subtitle="Catálogo completo con búsqueda, categorías y estadísticas."
            onPress={onOpenSensors}
          />
          <HubTile
            icon="alert"
            accent={
              isConnected
                ? totalFaults > 0
                  ? COLORS.danger
                  : COLORS.ok
                : COLORS.warn
            }
            highlightBorder={isConnected && totalFaults > 0}
            badge={
              isConnected
                ? totalFaults > 0
                  ? `${totalFaults} DTC`
                  : 'OK'
                : '03/07/0A'
            }
            title="Fallas (DTCs)"
            subtitle="Códigos activos, pendientes y permanentes. Borrado Modo 04."
            onPress={onOpenFaults}
          />
          <HubTile
            icon="diagnostics"
            badge="ANÁLISIS"
            title="Diagnóstico guiado"
            subtitle="Mapa de sistemas, causa probable y plan de revisión."
            onPress={onOpenDiagnosis}
          />
          <HubTile
            icon="history"
            badge={`${scanHistory.length}`}
            title="Historial y reportes"
            subtitle="Comparativa antes/después e informe técnico compartible."
            onPress={onOpenHistory}
          />
        </View>

        <Text style={styles.sectionLabel}>SISTEMA</Text>

        <View style={styles.utilityRow}>
          <Pressable style={styles.utilityCard} onPress={onOpenConnection}>
            <View style={styles.utilityIconBox}>
              <AppIcon name="settings" size={16} color={COLORS.steel} />
            </View>
            <View style={styles.flexOne}>
              <Text style={styles.utilityTitle}>Conexión</Text>
              <Text style={styles.utilitySub}>WiFi TCP · BLE · Simulador</Text>
            </View>
          </Pressable>

          <Pressable
            style={[styles.utilityCard, styles.utilityDanger]}
            onPress={handleClearAllStats}
          >
            <View style={[styles.utilityIconBox, styles.utilityIconDanger]}>
              <AppIcon name="trash" size={16} color={COLORS.danger} />
            </View>
            <View style={styles.flexOne}>
              <Text style={[styles.utilityTitle, { color: '#F3B4B4' }]}>
                Borrar estadística
              </Text>
              <Text style={styles.utilitySub}>Mín/Máx, gráficas e historial</Text>
            </View>
          </Pressable>
        </View>

        <OtherLightsInfoCard />
      </View>
    </ScrollView>
  );
}

function HubTile({
  icon,
  badge,
  title,
  subtitle,
  accent,
  highlightBorder,
  onPress,
}: {
  icon: AppIconName;
  badge: string;
  title: string;
  subtitle: string;
  accent?: string;
  highlightBorder?: boolean;
  onPress: () => void;
}) {
  const iconColor = accent ?? COLORS.textPrimary;
  const badgeColor = accent ?? COLORS.textSecondary;

  return (
    <Pressable
      style={[
        styles.tile,
        highlightBorder && { borderColor: COLORS.dangerBorder },
      ]}
      onPress={onPress}
    >
      <View style={styles.tileTop}>
        <View style={styles.iconBox}>
          <AppIcon name={icon} size={17} color={iconColor} strokeWidth={1.6} />
        </View>
        <View
          style={[
            styles.badge,
            accent
              ? { borderColor: `${accent}44`, backgroundColor: `${accent}14` }
              : null,
          ]}
        >
          <Text style={[styles.badgeText, { color: badgeColor }]}>{badge}</Text>
        </View>
      </View>

      <View style={styles.tileCopy}>
        <Text style={styles.tileTitle}>{title}</Text>
        <Text style={styles.tileSub}>{subtitle}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 18,
    paddingBottom: 42,
    alignItems: 'center',
  },
  inner: {
    width: '100%',
    maxWidth: 740,
    gap: 12,
  },
  flexOne: {
    flex: 1,
  },
  headerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  brandGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  brandMark: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brand: {
    fontFamily: FONT_FAMILY.sans,
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
    letterSpacing: 1.8,
  },
  brandLight: {
    fontWeight: '400',
    color: COLORS.textSecondary,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 3,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  dotOff: { backgroundColor: COLORS.textMuted },
  dotDemo: { backgroundColor: COLORS.warn },
  dotReal: { backgroundColor: COLORS.ok },
  statusText: {
    fontFamily: FONT_FAMILY.sans,
    fontSize: 11,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  primaryActionBtn: {
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: COLORS.accentBorder,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 13,
    paddingVertical: 8,
  },
  primaryActionText: {
    fontFamily: FONT_FAMILY.sans,
    color: '#93C5FD',
    fontSize: 12,
    fontWeight: '600',
  },
  ghostActionBtn: {
    backgroundColor: COLORS.surfaceInset,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  ghostActionText: {
    fontFamily: FONT_FAMILY.sans,
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  quickConnectRow: {
    flexDirection: 'row',
    gap: 10,
  },
  quickPrimaryCard: {
    flex: 3,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.accentBorder,
    borderRadius: RADIUS.lg,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  quickIconWrap: {
    width: 32,
    height: 32,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickTitle: {
    fontFamily: FONT_FAMILY.sans,
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  quickSub: {
    fontFamily: FONT_FAMILY.mono,
    color: COLORS.textMuted,
    fontSize: 10,
    marginTop: 2,
  },
  quickDemoCard: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 10,
  },
  quickDemoTitle: {
    fontFamily: FONT_FAMILY.sans,
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  demoStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.warnSoft,
    borderWidth: 1,
    borderColor: COLORS.warnBorder,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  demoDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.warn,
  },
  demoStripText: {
    flex: 1,
    fontFamily: FONT_FAMILY.sans,
    color: '#F3D08B',
    fontSize: 11.5,
    fontWeight: '500',
  },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.okSoft,
    borderWidth: 1,
    borderColor: COLORS.okBorder,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  noticeText: {
    flex: 1,
    fontFamily: FONT_FAMILY.sans,
    color: '#9BE5CA',
    fontSize: 11.5,
    fontWeight: '500',
  },
  vehicleBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  vehicleIconBox: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: COLORS.accentBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vehicleKicker: {
    fontFamily: FONT_FAMILY.mono,
    fontSize: 8.5,
    fontWeight: '600',
    color: COLORS.accent,
    letterSpacing: 0.9,
  },
  vehicleName: {
    fontFamily: FONT_FAMILY.sans,
    fontSize: 13.5,
    fontWeight: '600',
    color: COLORS.textPrimary,
    marginTop: 1,
  },
  vehicleMeta: {
    fontFamily: FONT_FAMILY.mono,
    fontSize: 9.5,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  vehicleCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  vehicleCtaText: {
    fontFamily: FONT_FAMILY.sans,
    fontSize: 11,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  sectionLabel: {
    fontFamily: FONT_FAMILY.mono,
    color: COLORS.textMuted,
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 1.4,
    marginTop: 6,
    paddingHorizontal: 2,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
  },
  tile: {
    width: '48.6%',
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 15,
    minHeight: 132,
    justifyContent: 'space-between',
    gap: 14,
  },
  tileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    borderRadius: RADIUS.xs,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surfaceInset,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  badgeText: {
    fontFamily: FONT_FAMILY.mono,
    fontSize: 9.5,
    fontWeight: '600',
    letterSpacing: 0.6,
  },
  tileCopy: {
    gap: 4,
  },
  tileTitle: {
    fontFamily: FONT_FAMILY.sans,
    fontSize: 13.5,
    fontWeight: '600',
    color: COLORS.textPrimary,
    letterSpacing: -0.1,
  },
  tileSub: {
    fontFamily: FONT_FAMILY.sans,
    fontSize: 11.5,
    color: COLORS.textSecondary,
    lineHeight: 16,
  },
  utilityRow: {
    flexDirection: 'row',
    gap: 10,
  },
  utilityCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    padding: 13,
  },
  utilityDanger: {
    borderColor: COLORS.dangerBorder,
  },
  utilityIconBox: {
    width: 32,
    height: 32,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  utilityIconDanger: {
    backgroundColor: COLORS.dangerSoft,
    borderColor: COLORS.dangerBorder,
  },
  utilityTitle: {
    fontFamily: FONT_FAMILY.sans,
    color: COLORS.textPrimary,
    fontSize: 12.5,
    fontWeight: '600',
  },
  utilitySub: {
    fontFamily: FONT_FAMILY.sans,
    color: COLORS.textMuted,
    fontSize: 10.5,
    marginTop: 1,
  },
});
