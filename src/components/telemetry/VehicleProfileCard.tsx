import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CloudSyncService } from '../../services/CloudSyncService';
import type { VehicleLookupResult } from '../../services/CloudSyncService';

interface VehicleProfileCardProps {
  vin: string | null;
}

const syncService = new CloudSyncService();

export function VehicleProfileCard({ vin }: VehicleProfileCardProps) {
  const [data, setData] = useState<VehicleLookupResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [showRecalls, setShowRecalls] = useState(false);

  const normalizedVin = vin ? vin.trim().toUpperCase() : '';
  const validVin = /^[A-HJ-NPR-Z0-9]{17}$/.test(normalizedVin);

  useEffect(() => {
    let active = true;
    setData(null);
    setShowRecalls(false);

    if (!validVin || !syncService.isConfigured()) {
      return;
    }

    setLoading(true);
    syncService
      .lookupVin(normalizedVin)
      .then((res) => {
        if (active) setData(res);
      })
      .catch(() => {
        // Silencioso si no hay sesión o red
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [normalizedVin, validVin]);

  if (!validVin || (!loading && !data)) {
    return null;
  }

  if (loading && !data) {
    return (
      <View style={styles.card}>
        <Text style={styles.kicker}>IDENTIFICACIÓN DEL VEHÍCULO (NHTSA)</Text>
        <Text style={styles.metaText}>Consultando marca, motor y campañas para {normalizedVin}...</Text>
      </View>
    );
  }

  if (!data) return null;

  const { profile, recalls } = data;
  const specs = [
    profile.fuelType,
    profile.transmission,
    profile.driveType,
    profile.bodyClass,
  ].filter(Boolean);

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.flexOne}>
          <Text style={styles.kicker}>
            VEHÍCULO IDENTIFICADO {data.cached ? '· CACHÉ' : '· NHTSA'}
          </Text>
          <Text style={styles.title}>{profile.displayLabel}</Text>
          {specs.length > 0 && <Text style={styles.metaText}>{specs.join(' • ')}</Text>}
        </View>
        {recalls.length > 0 && (
          <Pressable
            style={styles.recallBadge}
            onPress={() => setShowRecalls((prev) => !prev)}
          >
            <Text style={styles.recallBadgeText}>
              {recalls.length} {recalls.length === 1 ? 'Recall' : 'Recalls'} {showRecalls ? '▲' : '▼'}
            </Text>
          </Pressable>
        )}
      </View>

      {showRecalls && recalls.length > 0 && (
        <View style={styles.recallList}>
          {recalls.map((r) => (
            <View key={`${r.campaignNumber}-${r.component}`} style={styles.recallItem}>
              <Text style={styles.recallComponent}>
                {r.campaignNumber} · {r.component}
              </Text>
              {r.summary ? <Text style={styles.recallBody}>{r.summary}</Text> : null}
              {r.remedy ? (
                <Text style={styles.recallRemedy}>Solución: {r.remedy}</Text>
              ) : null}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#111827',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1F2937',
    padding: 14,
    gap: 8,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  flexOne: {
    flex: 1,
  },
  kicker: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.7,
    color: '#38BDF8',
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: '#F8FAFC',
    marginTop: 2,
  },
  metaText: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 2,
  },
  recallBadge: {
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
    borderColor: 'rgba(245, 158, 11, 0.45)',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  recallBadgeText: {
    color: '#FBBF24',
    fontSize: 11,
    fontWeight: '700',
  },
  recallList: {
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
    paddingTop: 8,
  },
  recallItem: {
    backgroundColor: '#0B1220',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 10,
    gap: 4,
  },
  recallComponent: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FDE68A',
  },
  recallBody: {
    fontSize: 11,
    color: '#CBD5E1',
    lineHeight: 16,
  },
  recallRemedy: {
    fontSize: 11,
    color: '#34D399',
    lineHeight: 15,
  },
});
