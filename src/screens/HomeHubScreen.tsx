import React from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { OtherLightsInfoCard } from '../components/telemetry/OtherLightsInfoCard';
import { useDiagnosticStore } from '../store/useDiagnosticStore';

interface HomeHubScreenProps {
  onOpenGauges: () => void;
  onOpenDiagnosis: () => void;
  onOpenHistory: () => void;
  onOpenConnection: () => void;
}

/**
 * Menú principal gráfico estilo Car Scanner:
 * 6 tarjetas grandes y táctiles para usar fácil desde el carro.
 */
export function HomeHubScreen({
  onOpenGauges,
  onOpenDiagnosis,
  onOpenHistory,
  onOpenConnection,
}: HomeHubScreenProps) {
  const {
    activeAdapterName,
    activeTransportType,
    report,
    readiness,
    scanHistory,
    clearDtcsAndRescan,
    disconnect,
  } = useDiagnosticStore();

  const isDemo = activeTransportType === 'mock_simulator';
  const dtcTotal = report ? report.rawCounts.activeDtcs : 0;

  const confirmClear = () => {
    Alert.alert(
      'Borrar códigos de falla (Check Engine)',
      isDemo
        ? 'Estás en MODO SIMULADOR: esto solo borra códigos de prueba, NO apaga la luz de tu carro.'
        : 'Esto enviará la orden Modo 04 para apagar el Check Engine y reiniciar monitores. ¿Continuar?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Borrar ahora',
          style: 'destructive',
          onPress: () => {
            void clearDtcsAndRescan();
            onOpenDiagnosis();
          },
        },
      ]
    );
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {/* Cabecera de estado */}
      <View style={styles.headerCard}>
        <View style={styles.flexOne}>
          <Text style={styles.brand}>OBDSystem</Text>
          <View style={styles.statusRow}>
            <View style={[styles.dot, isDemo ? styles.dotDemo : styles.dotReal]} />
            <Text style={styles.statusText}>
              {isDemo ? 'SIMULADOR (No es tu carro)' : activeAdapterName ?? 'Conectado'}
            </Text>
          </View>
        </View>
        <Pressable style={styles.disconnectBtn} onPress={() => void disconnect()}>
          <Text style={styles.disconnectText}>Desconectar</Text>
        </Pressable>
      </View>

      {isDemo && (
        <Pressable style={styles.demoStrip} onPress={() => void disconnect()}>
          <Text style={styles.demoStripText}>
            Estás usando datos de prueba. Toca aquí para conectar tu escáner WiFi real →
          </Text>
        </Pressable>
      )}

      {/* Grid 2x3 estilo Car Scanner */}
      <View style={styles.grid}>
        <HubTile
          accent="#38BDF8"
          badge="EN VIVO"
          icon="◉"
          title="Tablero"
          subtitle="Relojes y gráficas de RPM, Temp, Voltaje"
          onPress={onOpenGauges}
        />
        <HubTile
          accent={dtcTotal > 0 ? '#F87171' : '#34D399'}
          badge={dtcTotal > 0 ? `${dtcTotal} FALLA${dtcTotal === 1 ? '' : 'S'}` : 'OK'}
          icon="▲"
          title="Códigos y Guía"
          subtitle="Qué tiene, si puedes manejar y qué hacer"
          onPress={onOpenDiagnosis}
        />
        <HubTile
          accent={readiness?.smogReady ? '#34D399' : '#FBBF24'}
          badge={readiness ? (readiness.smogReady ? 'LISTO' : 'PEND.') : 'OBD'}
          icon="✓"
          title="Verificación I/M"
          subtitle="Monitores de emisiones y cuadro congelado"
          onPress={onOpenDiagnosis}
        />
        <HubTile
          accent="#F59E0B"
          badge="MODO 04"
          icon="↺"
          title="Borrar Check Engine"
          subtitle="Apagar testigo y reiniciar monitores"
          onPress={confirmClear}
        />
        <HubTile
          accent="#A78BFA"
          badge={`${scanHistory.length}`}
          icon="☰"
          title="Historial y Reportes"
          subtitle="Antes vs. Después y mandar al mecánico"
          onPress={onOpenHistory}
        />
        <HubTile
          accent="#64748B"
          badge="CONFIG"
          icon="⚙"
          title="Conexión"
          subtitle="Cambiar entre WiFi TCP, BLE o Demo"
          onPress={onOpenConnection}
        />
      </View>

      <OtherLightsInfoCard />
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
        <View style={[styles.badge, { backgroundColor: `${accent}20` }]}>
          <Text style={[styles.badgeText, { color: accent }]}>{badge}</Text>
        </View>
      </View>
      <Text style={styles.tileTitle}>{title}</Text>
      <Text style={styles.tileSub}>{subtitle}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
    gap: 14,
    paddingBottom: 36,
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
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 14,
  },
  brand: {
    fontSize: 20,
    fontWeight: '800',
    color: '#F8FAFC',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 3,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  dotDemo: {
    backgroundColor: '#FBBF24',
  },
  dotReal: {
    backgroundColor: '#34D399',
  },
  statusText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#CBD5E1',
  },
  disconnectBtn: {
    borderWidth: 1,
    borderColor: '#334155',
    backgroundColor: '#0B1220',
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  disconnectText: {
    color: '#E2E8F0',
    fontSize: 11,
    fontWeight: '700',
  },
  demoStrip: {
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.5)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  demoStripText: {
    color: '#FDE68A',
    fontSize: 12,
    fontWeight: '700',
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
    padding: 14,
    minHeight: 138,
    justifyContent: 'space-between',
    gap: 8,
  },
  tileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconText: {
    fontSize: 18,
    fontWeight: '800',
  },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  tileTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#F8FAFC',
  },
  tileSub: {
    fontSize: 11,
    color: '#94A3B8',
    lineHeight: 15,
  },
});
