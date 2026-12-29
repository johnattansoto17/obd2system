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
import { useDiagnosticStore } from '../store/useDiagnosticStore';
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
          }}
        >
          <Text style={{ color: '#E2E8F0', fontSize: 12, fontWeight: '700' }}>← Menú</Text>
        </Pressable>
      )}
      <Text style={styles.title}>OBDSystem • Diagnóstico Inteligente</Text>
      <Text style={styles.subtitle}>
        Conecta tu escáner ELM327 por Bluetooth BLE, WiFi TCP o prueba la correlación de fallas en Modo Demo.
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
  container: { padding: 18, gap: 14, backgroundColor: '#0B1120', flexGrow: 1 },
  title: { color: '#F8FAFC', fontSize: 22, fontWeight: '800', marginTop: 8 },
  subtitle: { color: '#94A3B8', fontSize: 13, lineHeight: 19 },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#111827',
    borderRadius: 12,
    padding: 4,
    borderWidth: 1,
    borderColor: '#1F2937',
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 9,
    alignItems: 'center',
  },
  tabBtnActive: { backgroundColor: '#0284C7' },
  tabBtnText: { color: '#94A3B8', fontSize: 12, fontWeight: '700' },
  tabBtnTextActive: { color: '#FFFFFF' },
  card: {
    backgroundColor: '#111827',
    borderRadius: 14,
    padding: 15,
    gap: 10,
    borderWidth: 1,
    borderColor: '#1F2937',
  },
  cardTitle: { color: '#F1F5F9', fontSize: 16, fontWeight: '700' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  scenarioBtn: {
    padding: 12,
    borderRadius: 10,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    gap: 4,
  },
  scenarioBtnActive: { borderColor: '#38BDF8' },
  scenarioCode: { color: '#F8FAFC', fontSize: 14, fontWeight: '700' },
  scenarioSub: { color: '#CBD5E1', fontSize: 12, lineHeight: 17 },
  vinHint: { color: '#64748B', fontSize: 11, marginTop: 2 },
  primaryBtn: {
    backgroundColor: '#0284C7',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  filterPill: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    paddingHorizontal: 10,
    paddingVertical: 11,
    borderRadius: 10,
  },
  filterPillActive: { borderColor: '#38BDF8' },
  filterPillText: { color: '#E2E8F0', fontSize: 11, fontWeight: '700' },
  emptyListBox: {
    backgroundColor: '#0F172A',
    borderRadius: 10,
    padding: 14,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  deviceList: { gap: 8 },
  deviceItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#1E293B',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#334155',
    gap: 8,
  },
  deviceNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  deviceName: { color: '#F8FAFC', fontSize: 14, fontWeight: '700' },
  obdTag: {
    backgroundColor: '#0F3D2E',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  obdTagText: { color: '#34D399', fontSize: 10, fontWeight: '800' },
  deviceMeta: { color: '#94A3B8', fontSize: 11 },
  connectAction: { color: '#38BDF8', fontSize: 12, fontWeight: '700' },
  inputRow: { flexDirection: 'row', gap: 10 },
  inputLabel: { color: '#94A3B8', fontSize: 11, marginBottom: 4, fontWeight: '600' },
  input: {
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 9,
    color: '#F8FAFC',
    fontSize: 14,
  },
  statusFooter: { gap: 8, paddingHorizontal: 4 },
  historyBtn: {
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 10,
    paddingVertical: 11,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  historyBtnText: { color: '#38BDF8', fontSize: 13, fontWeight: '700' },
  helperText: { color: '#94A3B8', fontSize: 12, lineHeight: 17 },
  errorText: { color: '#F87171', fontSize: 12, lineHeight: 17 },
});
