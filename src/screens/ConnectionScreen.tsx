import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { AppIcon } from '../components/common/AppIcon';
import { useDiagnosticStore } from '../store/useDiagnosticStore';
import { COLORS, FONT_FAMILY, RADIUS } from '../theme/tokens';
import { MockSimulatorTransport } from '../transport';

const SCENARIOS = MockSimulatorTransport.getAvailableScenarios();

type ConnectionTab = 'demo' | 'bluetooth' | 'wifi';

interface ConnectionScreenProps {
  onOpenHistory?: () => void;
  onBack?: () => void;
}

export function ConnectionScreen({ onOpenHistory, onBack }: ConnectionScreenProps = {}) {
  const {
    connectionStatus,
    simulatorScenario,
    errorMessage,
    isScanningBle,
    discoveredBleDevices,
    bleScanError,
    scanHistory,
    connectDemo,
    connectWifi,
    connectBluetooth,
    startBleScan,
    stopBleScan,
    loadHistory,
  } = useDiagnosticStore();

  const [activeTab, setActiveTab] = useState<ConnectionTab>('demo');
  const [wifiHost, setWifiHost] = useState('192.168.0.10');
  const [wifiPort, setWifiPort] = useState('35000');
  const [onlyObdDevices, setOnlyObdDevices] = useState(true);

  useEffect(() => {
    void loadHistory();
    return () => {
      stopBleScan();
    };
  }, [loadHistory, stopBleScan]);

  const handleWifiConnect = () => {
    const parsedPort = parseInt(wifiPort, 10);
    const validPort = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 35000;
    void connectWifi(wifiHost.trim() || '192.168.0.10', validPort);
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.inner}>
      {onBack && (
        <Pressable onPress={onBack} style={styles.backBtn}>
          <AppIcon name="arrowLeft" size={14} color={COLORS.textSecondary} />
          <Text style={styles.backText}>Menú</Text>
        </Pressable>
      )}
      <Text style={styles.title}>Conexión ELM327</Text>
      <Text style={styles.subtitle}>
        Vincula tu adaptador por WiFi TCP, Bluetooth BLE o inicia una sesión en modo simulador.
      </Text>

      {/* Selector de canal */}
      <View style={styles.tabBar}>
        <TabButton
          label="Modo Demo"
          active={activeTab === 'demo'}
          onPress={() => setActiveTab('demo')}
        />
        <TabButton
          label="Bluetooth BLE"
          active={activeTab === 'bluetooth'}
          onPress={() => setActiveTab('bluetooth')}
        />
        <TabButton
          label="WiFi TCP"
          active={activeTab === 'wifi'}
          onPress={() => setActiveTab('wifi')}
        />
      </View>

      {/* Pestaña 1: Modo Demo / Simulador ELM327 */}
      {activeTab === 'demo' ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Simulador ELM327 (3 Escenarios Reales)</Text>
          <Text style={styles.helperText}>
            Selecciona un escenario para simular respuestas hexadecimales OBD-II reales y ver el mapa visual + gráficas en vivo.
          </Text>
          {SCENARIOS.map((sc) => {
            const active = sc.id === simulatorScenario;
            return (
              <Pressable
                key={sc.id}
                onPress={() => connectDemo(sc.id)}
                style={[styles.scenarioBtn, active && styles.scenarioBtnActive]}
              >
                <Text style={styles.scenarioCode}>
                  Escenario {sc.code}: {sc.title}
                </Text>
                <Text style={styles.scenarioSub}>{sc.subtitle}</Text>
                <Text style={styles.vinHint}>VIN simulado: {sc.vin}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {/* Pestaña 2: Escáner Bluetooth BLE */}
      {activeTab === 'bluetooth' ? (
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>Adaptadores Bluetooth BLE</Text>
            {isScanningBle ? <ActivityIndicator size="small" color="#38BDF8" /> : null}
          </View>
          <Text style={styles.helperText}>
            Compatible con adaptadores BLE (Veepeak BLE+, Vgate iCar Pro, OBDLink CX, clones FFF0/FFE0) en iOS y Android.
          </Text>

          <View style={styles.rowBetween}>
            <Pressable
              style={[styles.primaryBtn, { flex: 1 }]}
              onPress={() =>
                isScanningBle
                  ? stopBleScan()
                  : startBleScan({ durationMs: 10000, onlyLikelyObd: onlyObdDevices })
              }
            >
              <Text style={styles.primaryBtnText}>
                {isScanningBle ? 'Detener búsqueda' : 'Buscar escáneres OBD-II'}
              </Text>
            </Pressable>

            <Pressable
              style={[styles.filterPill, onlyObdDevices && styles.filterPillActive]}
              onPress={() => setOnlyObdDevices((prev) => !prev)}
            >
              <Text style={styles.filterPillText}>
                {onlyObdDevices ? 'Filtro: OBD' : 'Todos BLE'}
              </Text>
            </Pressable>
          </View>

          {bleScanError ? <Text style={styles.errorText}>{bleScanError}</Text> : null}

          {discoveredBleDevices.length === 0 ? (
            <View style={styles.emptyListBox}>
              <Text style={styles.helperText}>
                {isScanningBle
                  ? 'Buscando adaptadores ELM327 cercanos con el switch del auto en ON...'
                  : 'Presiona "Buscar escáneres OBD-II" para detectar dispositivos BLE cercanos.'}
              </Text>
            </View>
          ) : (
            <View style={styles.deviceList}>
              {discoveredBleDevices.map((device) => (
                <Pressable
                  key={device.id}
                  style={styles.deviceItem}
                  onPress={() => connectBluetooth(device.id, device.name ?? undefined)}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={styles.deviceNameRow}>
                      <Text style={styles.deviceName}>
                        {device.name ?? 'Dispositivo BLE sin nombre'}
                      </Text>
                      {device.isRecommendedObd ? (
                        <View style={styles.obdTag}>
                          <Text style={styles.obdTagText}>OBD-II</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.deviceMeta}>
                      ID: {device.id} • Señal: {formatSignalBars(device.signalBars)} (
                      {device.rssi ?? '--'} dBm)
                    </Text>
                  </View>
                  <Text style={styles.connectAction}>Conectar →</Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      ) : null}

      {/* Pestaña 3: WiFi TCP directo */}
      {activeTab === 'wifi' ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Escáner WiFi TCP (Panlong / ELM327 WiFi)</Text>
          <Text style={styles.helperText}>
            1) Conecta tu teléfono a la red WiFi del escáner (ej. WiFi_OBDII). 2) Confirma la IP y puerto TCP abajo.
          </Text>

          <View style={styles.inputRow}>
            <View style={{ flex: 2 }}>
              <Text style={styles.inputLabel}>Dirección IP</Text>
              <TextInput
                value={wifiHost}
                onChangeText={setWifiHost}
                placeholder="192.168.0.10"
                placeholderTextColor="#64748B"
                autoCapitalize="none"
                keyboardType="numbers-and-punctuation"
                style={styles.input}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.inputLabel}>Puerto TCP</Text>
              <TextInput
                value={wifiPort}
                onChangeText={setWifiPort}
                placeholder="35000"
                placeholderTextColor="#64748B"
                keyboardType="number-pad"
                style={styles.input}
              />
            </View>
          </View>

          <Pressable style={styles.primaryBtn} onPress={handleWifiConnect}>
            <Text style={styles.primaryBtnText}>
              Conectar a {wifiHost || '192.168.0.10'}:{wifiPort || '35000'}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {/* Barra de estado inferior + acceso rápido al historial offline */}
      <View style={styles.statusFooter}>
        {onOpenHistory ? (
          <Pressable style={styles.historyBtn} onPress={onOpenHistory}>
            <Text style={styles.historyBtnText}>
              Ver Historial y Bitácora ({scanHistory.length}) →
            </Text>
          </Pressable>
        ) : null}
        <Text style={styles.helperText}>
          Estado del enlace: {connectionStatus.toUpperCase()}
        </Text>
        {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}
      </View>
      </View>
    </ScrollView>
  );
}

function TabButton({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.tabBtn, active && styles.tabBtnActive]}
    >
      <Text style={[styles.tabBtnText, active && styles.tabBtnTextActive]}>{label}</Text>
    </Pressable>
  );
}

function formatSignalBars(bars: 1 | 2 | 3 | 4): string {
  return '▂▄▆█'.slice(0, bars);
}

const styles = StyleSheet.create({
  container: { padding: 18, paddingBottom: 42, backgroundColor: COLORS.bg, flexGrow: 1, alignItems: 'center' },
  inner: { width: '100%', maxWidth: 740, gap: 14 },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  backText: { fontFamily: FONT_FAMILY.sans, color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },
  title: { fontFamily: FONT_FAMILY.sans, color: COLORS.textPrimary, fontSize: 20, fontWeight: '600', letterSpacing: -0.3 },
  subtitle: { fontFamily: FONT_FAMILY.sans, color: COLORS.textMuted, fontSize: 12.5, lineHeight: 18 },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceInset,
    borderRadius: RADIUS.md,
    padding: 3,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 3,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
  },
  tabBtnActive: { backgroundColor: COLORS.surfaceElevated, borderWidth: 1, borderColor: COLORS.borderStrong },
  tabBtnText: { fontFamily: FONT_FAMILY.sans, color: COLORS.textMuted, fontSize: 12, fontWeight: '500' },
  tabBtnTextActive: { color: COLORS.textPrimary, fontWeight: '600' },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: 15,
    gap: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardTitle: { fontFamily: FONT_FAMILY.sans, color: COLORS.textPrimary, fontSize: 14, fontWeight: '600' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  scenarioBtn: {
    padding: 12,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceInset,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 4,
  },
  scenarioBtnActive: { borderColor: COLORS.accentBorder, backgroundColor: COLORS.accentSoft },
  scenarioCode: { fontFamily: FONT_FAMILY.sans, color: COLORS.textPrimary, fontSize: 13, fontWeight: '600' },
  scenarioSub: { fontFamily: FONT_FAMILY.sans, color: COLORS.textSecondary, fontSize: 11.5, lineHeight: 16 },
  vinHint: { fontFamily: FONT_FAMILY.mono, color: COLORS.textMuted, fontSize: 10, marginTop: 2 },
  primaryBtn: {
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: COLORS.accentBorder,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
  },
  primaryBtnText: { fontFamily: FONT_FAMILY.sans, color: '#93C5FD', fontWeight: '600', fontSize: 12.5 },
  filterPill: {
    backgroundColor: COLORS.surfaceInset,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: RADIUS.sm,
  },
  filterPillActive: { borderColor: COLORS.accentBorder },
  filterPillText: { fontFamily: FONT_FAMILY.sans, color: COLORS.textSecondary, fontSize: 11, fontWeight: '500' },
  emptyListBox: {
    backgroundColor: COLORS.surfaceInset,
    borderRadius: RADIUS.md,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  deviceList: { gap: 8 },
  deviceItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surfaceInset,
    borderRadius: RADIUS.md,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 8,
  },
  deviceNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  deviceName: { fontFamily: FONT_FAMILY.sans, color: COLORS.textPrimary, fontSize: 13, fontWeight: '600' },
  obdTag: {
    backgroundColor: COLORS.okSoft,
    borderWidth: 1,
    borderColor: COLORS.okBorder,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADIUS.xs,
  },
  obdTagText: { fontFamily: FONT_FAMILY.mono, color: COLORS.ok, fontSize: 9, fontWeight: '600' },
  deviceMeta: { fontFamily: FONT_FAMILY.mono, color: COLORS.textMuted, fontSize: 10.5 },
  connectAction: { fontFamily: FONT_FAMILY.sans, color: COLORS.accent, fontSize: 12, fontWeight: '600' },
  inputRow: { flexDirection: 'row', gap: 10 },
  inputLabel: { fontFamily: FONT_FAMILY.mono, color: COLORS.textMuted, fontSize: 9.5, marginBottom: 4, fontWeight: '600', letterSpacing: 0.7 },
  input: {
    fontFamily: FONT_FAMILY.mono,
    backgroundColor: COLORS.surfaceInset,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 10,
    paddingVertical: 9,
    color: COLORS.textPrimary,
    fontSize: 13,
  },
  statusFooter: { gap: 8, paddingHorizontal: 2 },
  historyBtn: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingVertical: 11,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  historyBtnText: { fontFamily: FONT_FAMILY.sans, color: COLORS.textSecondary, fontSize: 12.5, fontWeight: '500' },
  helperText: { color: '#94A3B8', fontSize: 12, lineHeight: 17 },
  errorText: { color: '#F87171', fontSize: 12, lineHeight: 17 },
});
