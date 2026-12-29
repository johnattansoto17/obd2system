import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

export function OtherLightsInfoCard() {
  const [expanded, setExpanded] = useState(false);

  return (
    <View style={styles.card}>
      <Pressable
        style={styles.headerRow}
        onPress={() => setExpanded((prev) => !prev)}
      >
        <View style={styles.flexOne}>
          <Text style={styles.kicker}>OTRAS LUCES DEL TABLERO</Text>
          <Text style={styles.title}>
            ¿Ves luz de Bolsa de aire, ABS o llantas?
          </Text>
        </View>
        <Text style={styles.toggleText}>{expanded ? 'Ocultar ▲' : 'Ver por qué ▼'}</Text>
      </Pressable>

      {expanded && (
        <View style={styles.body}>
          <Text style={styles.text}>
            Un escáner OBD-II estándar solo lee el <Text style={styles.bold}>Check Engine</Text>{' '}
            (motor y transmisión). Las luces de <Text style={styles.bold}>Bolsa de aire (Airbag / SRS)</Text>,{' '}
            <Text style={styles.bold}>ABS</Text> y <Text style={styles.bold}>presión de llantas (TPMS)</Text>{' '}
            están en computadoras privadas de cada marca y no se apagan con “Borrar DTCs (04)”.
          </Text>

          <View style={styles.tipBox}>
            <Text style={styles.tipTitle}>Bolsa de aire (Airbag / Servicio en tablero)</Text>
            <Text style={styles.tipText}>
              • En pickups y autos GM suele ser un conector amarillo suelto o sucio debajo del asiento, el sensor de impacto frontal o el clock spring del volante.
            </Text>
            <Text style={styles.tipText}>
              • Para leer el código exacto y borrarla se ocupa un escáner multimarca con soporte SRS (ej. Autel, Launch, Topdon o Innova).
            </Text>
          </View>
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
    gap: 10,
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
    color: '#94A3B8',
  },
  title: {
    fontSize: 13,
    fontWeight: '700',
    color: '#F8FAFC',
    marginTop: 2,
  },
  toggleText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#38BDF8',
  },
  body: {
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
    paddingTop: 10,
    gap: 8,
  },
  text: {
    fontSize: 12,
    color: '#CBD5E1',
    lineHeight: 18,
  },
  bold: {
    fontWeight: '700',
    color: '#F8FAFC',
  },
  tipBox: {
    backgroundColor: '#0B1220',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 10,
    gap: 4,
  },
  tipTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FBBF24',
  },
  tipText: {
    fontSize: 11,
    color: '#CBD5E1',
    lineHeight: 16,
  },
});
