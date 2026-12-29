import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { UrgencyLevel } from '../../types/obd';

interface UrgencyBadgeProps {
  level: UrgencyLevel;
}

const LABELS: Record<UrgencyLevel, string> = {
  verde: 'ÓPTIMO',
  amarillo: 'REVISAR PRONTO',
  rojo: 'URGENTE',
};

const COLORS: Record<UrgencyLevel, { bg: string; text: string }> = {
  verde: { bg: '#0F3D2E', text: '#34D399' },
  amarillo: { bg: '#422006', text: '#FBBF24' },
  rojo: { bg: '#450A0A', text: '#F87171' },
};

export function UrgencyBadge({ level }: UrgencyBadgeProps) {
  const palette = COLORS[level];
  return (
    <View style={[styles.badge, { backgroundColor: palette.bg }]}>
      <Text style={[styles.label, { color: palette.text }]}>{LABELS[level]}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    alignSelf: 'flex-start',
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
});
