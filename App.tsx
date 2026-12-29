import React, { useState } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import type { DiagnosticFinding } from './src/diagnostics/DiagnosticRuleEngine';
import { ConnectionScreen } from './src/screens/ConnectionScreen';
import { DashboardScreen } from './src/screens/DashboardScreen';
import { DiagnosisDetailScreen } from './src/screens/DiagnosisDetailScreen';
import { GaugesScreen } from './src/screens/GaugesScreen';
import { HistoryScreen } from './src/screens/HistoryScreen';
import { HomeHubScreen } from './src/screens/HomeHubScreen';
import { useDiagnosticStore } from './src/store/useDiagnosticStore';

type ActiveView = 'hub' | 'gauges' | 'diagnosis' | 'history' | 'connection';

export default function App() {
  const connectionStatus = useDiagnosticStore((s) => s.connectionStatus);
  const [selectedFinding, setSelectedFinding] = useState<DiagnosticFinding | null>(null);
  const [activeView, setActiveView] = useState<ActiveView>('hub');
  const [historyEntryId, setHistoryEntryId] = useState<string | null>(null);

  const openHistory = (entryId?: string | null) => {
    setHistoryEntryId(entryId ?? null);
    setActiveView('history');
  };

  const closeHistory = () => {
    setHistoryEntryId(null);
    setActiveView('hub');
  };

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.root}>
        <StatusBar style="light" />
        {activeView === 'history' ? (
          <HistoryScreen onBack={closeHistory} initialEntryId={historyEntryId} />
        ) : connectionStatus !== 'connected' || activeView === 'connection' ? (
          <ConnectionScreen onOpenHistory={() => openHistory(null)} />
        ) : selectedFinding ? (
          <DiagnosisDetailScreen
            finding={selectedFinding}
            onBack={() => setSelectedFinding(null)}
          />
        ) : activeView === 'gauges' ? (
          <GaugesScreen onBack={() => setActiveView('hub')} />
        ) : activeView === 'diagnosis' ? (
          <DashboardScreen
            onSelectFinding={setSelectedFinding}
            onOpenHistory={openHistory}
            onBack={() => setActiveView('hub')}
          />
        ) : (
          <HomeHubScreen
            onOpenGauges={() => setActiveView('gauges')}
            onOpenDiagnosis={() => setActiveView('diagnosis')}
            onOpenHistory={() => openHistory(null)}
            onOpenConnection={() => setActiveView('connection')}
          />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0B1120' },
});
