import React, { useState } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import type { DiagnosticFinding } from './src/diagnostics/DiagnosticRuleEngine';
import { ConnectionScreen } from './src/screens/ConnectionScreen';
import { DashboardScreen } from './src/screens/DashboardScreen';
import { DiagnosisDetailScreen } from './src/screens/DiagnosisDetailScreen';
import { HistoryScreen } from './src/screens/HistoryScreen';
import { useDiagnosticStore } from './src/store/useDiagnosticStore';

export default function App() {
  const connectionStatus = useDiagnosticStore((s) => s.connectionStatus);
  const [selectedFinding, setSelectedFinding] = useState<DiagnosticFinding | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [historyEntryId, setHistoryEntryId] = useState<string | null>(null);

  const openHistory = (entryId?: string | null) => {
    setHistoryEntryId(entryId ?? null);
    setShowHistory(true);
  };

  const closeHistory = () => {
    setShowHistory(false);
    setHistoryEntryId(null);
  };

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.root}>
        <StatusBar style="light" />
        {showHistory ? (
          <HistoryScreen onBack={closeHistory} initialEntryId={historyEntryId} />
        ) : connectionStatus !== 'connected' ? (
          <ConnectionScreen onOpenHistory={() => openHistory(null)} />
        ) : selectedFinding ? (
          <DiagnosisDetailScreen
            finding={selectedFinding}
            onBack={() => setSelectedFinding(null)}
          />
        ) : (
          <DashboardScreen
            onSelectFinding={setSelectedFinding}
            onOpenHistory={openHistory}
          />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0B1120' },
});
