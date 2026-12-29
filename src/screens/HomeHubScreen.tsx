import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { OtherLightsInfoCard } from '../components/telemetry/OtherLightsInfoCard';
import { ALL_STANDARD_PIDS } from '../protocol/ObdProtocolEngine';
import { useDiagnosticStore } from '../store/useDiagnosticStore';
import { confirmAction } from '../utils/confirmDialog';

interface HomeHubScreenProps {
  onOpenGauges: () => void;
  onOpenLiveData: () => void;
  onOpenSensors: () => void;
  onOpenFaults: () => void;
  onOpenDiagnosis: () => void;
  onOpenHistory: () => void;
  onOpenConnection: () => void;
}

/**
 * Menú principal gráfico estilo Car Scanner:
 * Se muestra directo al abrir la app (conectado o desconectado).
 */
export function HomeHubScreen({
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
    connectDemo,
    clearAllStatistics,
    clearStatsNotice,
    disconnect,
  } = useDiagnosticStore();

  const isConnected = connectionStatus === 'connected';
  const isDemo = isConnected && activeTransportType === 'mock_simulator';
  const totalFaults =
    (report ? report.rawCounts.activeDtcs + report.rawCounts.pendingDtcs : 0) +
    permanentDtcs.length;
  const readableSensors = Object.keys(sensorReadings).length;

  const handleClearAllStats = () => {
    confirmAction(
      'Borrar toda la estadística',
      'Se reiniciarán los valores Mín / Prom / Máx de todos los sensores, las gráficas en vivo y se borrará todo el historial local de escaneos. No afecta los códigos del carro.',
      'Borrar todo',
      () => {
        void clearAllStatistics();
      }
    );
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.inner}>
        {/* Cabecera principal */}
        <View style={styles.headerCard}>
          <View style={styles.flexOne}>
            <Text style={styles.brand}>OBDSystem</Text>
            <View style={styles.statusRow}>
              <View
                style={[
                  styles.dot,
                  !isConnected ? styles.dotOff : isDemo ? styles.dotDemo : styles.dotReal,
                ]}
              />
              <Text style={styles.statusText}>
                {!isConnected
                  ? 'Sin escáner conectado'
                  : isDemo
                    ? 'SIMULADOR (Datos de prueba)'
                    : activeAdapterName ?? 'Conectado'}
              </Text>
            </View>
          </View>
          {isConnected ? (
            <Pressable style={styles.disconnectBtn} onPress={() => void disconnect()}>
              <Text style={styles.disconnectText}>Desconectar</Text>
            </Pressable>
          ) : (
            <Pressable style={styles.connectBtn} onPress={onOpenConnection}>
              <Text style={styles.connectBtnText}>Conectar</Text>
            </Pressable>
          )}
        </View>

        {/* Barra rápida cuando no estás conectado */}
        {!isConnected && (
          <View style={styles.quickConnectRow}>
            <Pressable style={styles.quickWifiBtn} onPress={onOpenConnection}>
              <Text style={styles.quickWifiTitle}>Conectar ELM327 WiFi</Text>
              <Text style={styles.quickWifiSub}>192.168.0.10:35000 · Bluetooth BLE</Text>
            </Pressable>
            <Pressable
              style={styles.quickDemoBtn}
              onPress={() => void connectDemo('lean_maf_dirty')}
            >
              <Text style={styles.quickDemoTitle}>Ver Demo</Text>
              <Text style={styles.quickDemoSub}>Probar todo</Text>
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
            <Text style={styles.demoStripText}>
              Estás en SIMULADOR (datos de prueba). Toca aquí para conectar tu escáner WiFi real →
            </Text>
          </Pressable>
        )}

        {statsNotice ? (
          <Pressable style={styles.noticeBox} onPress={clearStatsNotice}>
            <Text style={styles.noticeText}>{statsNotice}</Text>
          </Pressable>
        ) : null}

        <Text style={styles.sectionLabel}>MONITOREO Y DIAGNÓSTICO</Text>

        {/* Grid 2x3 de tarjetas principales */}
        <View style={styles.grid}>
          <HubTile
            accent="#38BDF8"
            badge="RELOJES"
            icon="◉"
            title="Tablero de instrumentos"
            subtitle="Agujas SVG de RPM, Velocidad, Temp., Voltaje y Carga"
            onPress={onOpenGauges}
          />
          <HubTile
            accent="#22D3EE"
            badge={telemetryHistory.length > 0 ? `${telemetryHistory.length} PTS` : 'GRÁFICAS'}
            icon="∿"
            title="Datos en tiempo real"
            subtitle="Curvas en vivo, promedios y valores Mín / Máx"
            onPress={onOpenLiveData}
          />
          <HubTile
            accent="#818CF8"
            badge={
              isConnected
                ? `${readableSensors}/${ALL_STANDARD_PIDS.length}`
                : `${ALL_STANDARD_PIDS.length} PIDS`
            }
            icon="⊞"
            title="Todos los sensores"
            subtitle="Lista completa con búsqueda, filtros y Mín/Máx"
            onPress={onOpenSensors}
          />
          <HubTile
            accent={isConnected ? (totalFaults > 0 ? '#F87171' : '#34D399') : '#F59E0B'}
            badge={
              isConnected
                ? totalFaults > 0
                  ? `${totalFaults} FALLA${totalFaults === 1 ? '' : 'S'}`
                  : 'LIMPIO'
                : '03/07/0A'
            }
            icon="▲"
            title="Fallas (DTCs)"
            subtitle="Activas, pendientes y permanentes + borrar (04)"
            onPress={onOpenFaults}
          />
          <HubTile
            accent="#34D399"
            badge="GUÍA"
            icon="✦"
            title="Diagnóstico inteligente"
            subtitle="Mapa del vehículo, qué tiene y pasos claros"
            onPress={onOpenDiagnosis}
          />
          <HubTile
            accent="#A78BFA"
            badge={`${scanHistory.length}`}
            icon="☰"
            title="Historial y reportes"
            subtitle="Antes vs. Después y compartir al mecánico"
            onPress={onOpenHistory}
          />
        </View>

        <Text style={styles.sectionLabel}>CONFIGURACIÓN Y ESTADÍSTICA</Text>

        <View style={styles.utilityRow}>
          <Pressable style={styles.utilityCard} onPress={onOpenConnection}>
            <Text style={styles.utilityIcon}>⚙</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.utilityTitle}>Conexión</Text>
              <Text style={styles.utilitySub}>WiFi TCP, BLE o Demo</Text>
            </View>
          </Pressable>

          <Pressable style={[styles.utilityCard, styles.utilityDanger]} onPress={handleClearAllStats}>
            <Text style={[styles.utilityIcon, { color: '#F87171' }]}>🗑</Text>
            <View style={{ flex: 1 }}>
              <Text style={[styles.utilityTitle, { color: '#FCA5A5' }]}>Borrar estadística</Text>
              <Text style={styles.utilitySub}>Sensores, gráficas e historial</Text>
            </View>
          </Pressable>
        </View>

        <OtherLightsInfoCard />
      </View>
    </ScrollView>
  );
}

function HubTile({
  accent,
  badge,
  icon,
  title,
  subtitle,
  onPress,
}: {
  accent: string;
  badge: string;
  icon: string;
  title: string;
  subtitle: string;
  onPress: () => void;
}) {
  return (
    <Pressable style={styles.tile} onPress={onPress}>
      <View style={styles.tileTop}>
        <View style={[styles.iconCircle, { backgroundColor: `${accent}22`, borderColor: `${accent}66` }]}>
          <Text style={[styles.iconText, { color: accent }]}>{icon}</Text>
        </View>
        <View style={[styles.badge, { backgroundColor: `${accent}22` }]}>
          <Text style={[styles.badgeText, { color: accent }]}>{badge}</Text>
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
    padding: 16,
    paddingBottom: 38,
    alignItems: 'center',
  },
  inner: {
    width: '100%',
    maxWidth: 720,
    gap: 12,
  },
  flexOne: {
    flex: 1,
  },
  headerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: '#111827',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 16,
  },
  brand: {
    fontSize: 22,
    fontWeight: '800',
    color: '#F8FAFC',
    letterSpacing: 0.2,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  dotOff: { backgroundColor: '#64748B' },
  dotDemo: { backgroundColor: '#FBBF24' },
  dotReal: { backgroundColor: '#34D399' },
  statusText: { fontSize: 12, fontWeight: '600', color: '#CBD5E1' },
  connectBtn: {
    backgroundColor: '#0284C7',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  connectBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  disconnectBtn: {
    borderWidth: 1,
    borderColor: '#334155',
    backgroundColor: '#0B1220',
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  disconnectText: { color: '#E2E8F0', fontSize: 11, fontWeight: '700' },
  quickConnectRow: { flexDirection: 'row', gap: 10 },
  quickWifiBtn: {
    flex: 2,
    backgroundColor: '#0284C7',
    borderRadius: 16,
    paddingVertical: 13,
    paddingHorizontal: 14,
  },
  quickWifiTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  quickWifiSub: { color: '#BAE6FD', fontSize: 11, marginTop: 2 },
  quickDemoBtn: {
    flex: 1,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 16,
    paddingVertical: 13,
    paddingHorizontal: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  quickDemoTitle: { color: '#F8FAFC', fontSize: 13, fontWeight: '800' },
  quickDemoSub: { color: '#94A3B8', fontSize: 10, marginTop: 2 },
  demoStrip: {
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.5)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  demoStripText: { color: '#FDE68A', fontSize: 12, fontWeight: '700' },
  noticeBox: {
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.45)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  noticeText: { color: '#A7F3D0', fontSize: 12, fontWeight: '700' },
  sectionLabel: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.9,
    marginTop: 4,
    paddingHorizontal: 2,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
  },
  tile: {
    width: '48.3%',
    backgroundColor: '#111827',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 15,
    minHeight: 140,
    justifyContent: 'space-between',
    gap: 10,
  },
  tileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  iconCircle: {
    width: 42,
    height: 42,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconText: { fontSize: 20, fontWeight: '800' },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.4 },
  tileCopy: { gap: 3 },
  tileTitle: { fontSize: 14, fontWeight: '800', color: '#F8FAFC' },
  tileSub: { fontSize: 11, color: '#94A3B8', lineHeight: 15 },
  utilityRow: {
    flexDirection: 'row',
    gap: 10,
  },
  utilityCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 16,
    padding: 13,
  },
  utilityDanger: {
    borderColor: 'rgba(248, 113, 113, 0.35)',
    backgroundColor: 'rgba(248, 113, 113, 0.06)',
  },
  utilityIcon: {
    fontSize: 20,
    color: '#94A3B8',
  },
  utilityTitle: {
    color: '#F1F5F9',
    fontSize: 13,
    fontWeight: '800',
  },
  utilitySub: {
    color: '#94A3B8',
    fontSize: 10,
    marginTop: 1,
  },
});
