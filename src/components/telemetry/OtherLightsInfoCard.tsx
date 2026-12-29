import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS, FONT_FAMILY, RADIUS } from '../../theme/tokens';

export function OtherLightsInfoCard() {
  const [expanded, setExpanded] = useState(false);

  return (
    <View style={styles.card}>
      <Pressable style={styles.headerRow} onPress={() => setExpanded((prev) => !prev)}>
        <View style={styles.flexOne}>
          <Text style={styles.kicker}>OTRAS LUCES DEL TABLERO</Text>
          <Text style={styles.title}>¿Testigo de bolsa de aire, ABS o TPMS?</Text>
        </View>
        <Text style={styles.toggleText}>{expanded ? 'Ocultar' : 'Detalles'}</Text>
      </Pressable>

      {expanded && (
        <View style={styles.body}>
          <Text style={styles.text}>
            El protocolo OBD-II estándar lee exclusivamente el módulo{' '}
            <Text style={styles.bold}>Check Engine</Text> (motor y transmisión). Los testigos de{' '}
            <Text style={styles.bold}>Airbag / SRS</Text>, <Text style={styles.bold}>ABS</Text> y{' '}
            <Text style={styles.bold}>TPMS</Text> pertenecen a redes privadas de cada fabricante y
            no se apagan mediante Modo 04.
          </Text>

          <View style={styles.tipBox}>
            <Text style={styles.tipTitle}>Referencia: Bolsa de aire (SRS)</Text>
            <Text style={styles.tipText}>
              En plataformas GM suele originarse en el conector amarillo bajo el asiento, sensor de
              impacto frontal o clock spring del volante.
            </Text>
            <Text style={styles.tipText}>
              Su lectura y borrado requiere un escáner con protocolo SRS propietario.
            </Text>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  flexOne: { flex: 1 },
  kicker: {
    fontFamily: FONT_FAMILY.mono,
    fontSize: 9,
    fontWeight: '600',
    letterSpacing: 1.1,
    color: COLORS.textMuted,
  },
  title: {
    fontFamily: FONT_FAMILY.sans,
    fontSize: 12.5,
    fontWeight: '500',
    color: COLORS.textPrimary,
    marginTop: 2,
  },
  toggleText: {
    fontFamily: FONT_FAMILY.mono,
    fontSize: 10,
    fontWeight: '600',
    color: COLORS.accent,
    letterSpacing: 0.4,
  },
  body: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: 10,
    gap: 8,
  },
  text: {
    fontFamily: FONT_FAMILY.sans,
    fontSize: 11.5,
    color: COLORS.textSecondary,
    lineHeight: 17,
  },
  bold: {
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  tipBox: {
    backgroundColor: COLORS.surfaceInset,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 10,
    gap: 5,
  },
  tipTitle: {
    fontFamily: FONT_FAMILY.mono,
    fontSize: 9.5,
    fontWeight: '600',
    letterSpacing: 0.7,
    color: COLORS.warn,
  },
  tipText: {
    fontFamily: FONT_FAMILY.sans,
    fontSize: 11,
    color: COLORS.textSecondary,
    lineHeight: 16,
  },
});
