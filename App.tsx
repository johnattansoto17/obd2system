import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { COLORS, ensureWebFontsLoaded } from './src/theme/tokens';
import type { DiagnosticFinding } from './src/diagnostics/DiagnosticRuleEngine';
import { ConnectionScreen } from './src/screens/ConnectionScreen';
import { DashboardScreen } from './src/screens/DashboardScreen';
import { DiagnosisDetailScreen } from './src/screens/DiagnosisDetailScreen';
import { FaultsScreen } from './src/screens/FaultsScreen';
import { GaugesScreen } from './src/screens/GaugesScreen';
import { HistoryScreen } from './src/screens/HistoryScreen';
import { HomeHubScreen } from './src/screens/HomeHubScreen';
import { LiveDataScreen } from './src/screens/LiveDataScreen';
import { SensorsScreen } from './src/screens/SensorsScreen';
import { VehicleSheetScreen } from './src/screens/VehicleSheetScreen';
import { useDiagnosticStore } from './src/store/useDiagnosticStore';

type ActiveView =
  | 'hub'
  | 'vehicle'
  | 'gauges'
  | 'live'
  | 'sensors'
  | 'faults'
  | 'diagnosis'
  | 'history'
  | 'connection';

export default function App() {
  const connectionStatus = useDiagnosticStore((s) => s.connectionStatus);
  const [selectedFinding, setSelectedFinding] = useState<DiagnosticFinding | null>(null);
  const [activeView, setActiveView] = useState<ActiveView>('hub');
  const [pendingViewAfterConnect, setPendingViewAfterConnect] = useState<ActiveView>('hub');
  const [historyEntryId, setHistoryEntryId] = useState<string | null>(null);
  const prevStatusRef = useRef(connectionStatus);

  useEffect(() => {
    ensureWebFontsLoaded();
  }, []);

  // Al establecerse una nueva conexión (WiFi, BLE o Demo), ir al destino solicitado o al Hub
  useEffect(() => {
    if (prevStatusRef.current !== 'connected' && connectionStatus === 'connected') {
      if (activeView === 'connection') {
        setActiveView(pendingViewAfterConnect);
        setPendingViewAfterConnect('hub');
      }
    }
    prevStatusRef.current = connectionStatus;
  }, [connectionStatus, activeView, pendingViewAfterConnect]);

  const openHistory = (entryId?: string | null) => {
    setHistoryEntryId(entryId ?? null);
    setActiveView('history');
  };

  const closeHistory = () => {
    setHistoryEntryId(null);
    setActiveView('hub');
  };

  const requireConnectionOrOpen = (target: ActiveView) => {
    if (connectionStatus !== 'connected') {
      setPendingViewAfterConnect(target);
      setActiveView('connection');
      return;
    }
    setActiveView(target);
  };

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.root}>
        <StatusBar style="light" />
        {activeView === 'history' ? (
          <HistoryScreen onBack={closeHistory} initialEntryId={historyEntryId} />
        ) : activeView === 'vehicle' ? (
          <VehicleSheetScreen
            onBack={() => setActiveView('hub')}
            onOpenSensors={() => requireConnectionOrOpen('sensors')}
            onOpenFaults={() => requireConnectionOrOpen('faults')}
          />
        ) : activeView === 'connection' ? (
          <ConnectionScreen
            onOpenHistory={() => openHistory(null)}
            onBack={() => setActiveView('hub')}
          />
        ) : selectedFinding ? (
          <DiagnosisDetailScreen
            finding={selectedFinding}
            onBack={() => setSelectedFinding(null)}
          />
        ) : activeView === 'gauges' && connectionStatus === 'connected' ? (
          <GaugesScreen
            onBack={() => setActiveView('hub')}
            onOpenLiveData={() => setActiveView('live')}
            onOpenSensors={() => setActiveView('sensors')}
          />
        ) : activeView === 'live' && connectionStatus === 'connected' ? (
          <LiveDataScreen
            onBack={() => setActiveView('hub')}
            onOpenGauges={() => setActiveView('gauges')}
            onOpenSensors={() => setActiveView('sensors')}
          />
        ) : activeView === 'sensors' && connectionStatus === 'connected' ? (
          <SensorsScreen
            onBack={() => setActiveView('hub')}
            onOpenGauges={() => setActiveView('gauges')}
            onOpenLiveData={() => setActiveView('live')}
          />
        ) : activeView === 'faults' && connectionStatus === 'connected' ? (
          <FaultsScreen
            onBack={() => setActiveView('hub')}
            onSelectFinding={setSelectedFinding}
            onOpenDiagnosis={() => setActiveView('diagnosis')}
          />
        ) : activeView === 'diagnosis' && connectionStatus === 'connected' ? (
          <DashboardScreen
            onSelectFinding={setSelectedFinding}
            onOpenHistory={openHistory}
            onBack={() => setActiveView('hub')}
          />
        ) : (
          <HomeHubScreen
            onOpenVehicle={() => setActiveView('vehicle')}
            onOpenGauges={() => requireConnectionOrOpen('gauges')}
            onOpenLiveData={() => requireConnectionOrOpen('live')}
            onOpenSensors={() => requireConnectionOrOpen('sensors')}
            onOpenFaults={() => requireConnectionOrOpen('faults')}
            onOpenDiagnosis={() => requireConnectionOrOpen('diagnosis')}
            onOpenHistory={() => openHistory(null)}
            onOpenConnection={() => {
              setPendingViewAfterConnect('hub');
              setActiveView('connection');
            }}
          />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
});
