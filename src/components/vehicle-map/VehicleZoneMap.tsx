import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  G,
  Line,
  LinearGradient,
  Path,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import type {
  DiagnosticFinding,
  VehicleZoneDiagnosticStatus,
} from '../../diagnostics/DiagnosticRuleEngine';
import type { UrgencyLevel, VehicleZone } from '../../types/obd';
import { UrgencyBadge } from '../common/UrgencyBadge';

interface VehicleZoneMapProps {
  zoneMap: Record<VehicleZone, VehicleZoneDiagnosticStatus>;
  findings?: readonly DiagnosticFinding[];
  selectedZone?: VehicleZone | null;
  onSelectZone?: (zone: VehicleZone) => void;
  onSelectFinding?: (finding: DiagnosticFinding) => void;
}

interface HotspotConfig {
  zone: VehicleZone;
  shortLabel: string;
  cx: number;
  cy: number;
  labelX: number;
  labelY: number;
  anchor: 'start' | 'middle' | 'end';
}

const HOTSPOTS: readonly HotspotConfig[] = [
  {
    zone: 'enfriamiento',
    shortLabel: 'Enfriamiento',
    cx: 160,
    cy: 46,
    labelX: 160,
    labelY: 22,
    anchor: 'middle',
  },
  {
    zone: 'admision',
    shortLabel: 'Admisión / MAF',
    cx: 108,
    cy: 88,
    labelX: 46,
    labelY: 74,
    anchor: 'start',
  },
  {
    zone: 'distribucion_vvt',
    shortLabel: 'VVT / Dist.',
    cx: 196,
    cy: 86,
    labelX: 274,
    labelY: 72,
    anchor: 'end',
  },
  {
    zone: 'encendido',
    shortLabel: 'Encendido',
    cx: 156,
    cy: 118,
    labelX: 46,
    labelY: 138,
    anchor: 'start',
  },
  {
    zone: 'electrico',
    shortLabel: 'Eléctrico',
    cx: 214,
    cy: 134,
    labelX: 274,
    labelY: 144,
    anchor: 'end',
  },
  {
    zone: 'combustible',
    shortLabel: 'Combustible',
    cx: 122,
    cy: 256,
    labelX: 46,
    labelY: 258,
    anchor: 'start',
  },
  {
    zone: 'escape_o2',
    shortLabel: 'Escape / O2',
    cx: 190,
    cy: 278,
    labelX: 274,
    labelY: 280,
    anchor: 'end',
  },
];

const STATUS_COLORS: Record<UrgencyLevel, { solid: string; glow: string; bg: string }> = {
  verde: { solid: '#22C55E', glow: 'rgba(34, 197, 94, 0.25)', bg: '#052E16' },
  amarillo: { solid: '#F59E0B', glow: 'rgba(245, 158, 11, 0.30)', bg: '#451A03' },
  rojo: { solid: '#EF4444', glow: 'rgba(239, 68, 68, 0.36)', bg: '#450A0A' },
};

/**
 * Mapa Visual SVG Interactivo del Vehículo (Vista cenital tipo rayos X).
 *
 * Colorea en tiempo real las 7 zonas diagnósticas según `DiagnosticRuleEngine`
 * y permite tocar cada subsistema para inspeccionar su estado y saltar directo
 * al plan de acción (Inspeccionar -> Limpiar -> Reemplazar).
 */
export function VehicleZoneMap({
  zoneMap,
  findings = [],
  selectedZone,
  onSelectZone,
  onSelectFinding,
}: VehicleZoneMapProps) {
  const activeZoneKey: VehicleZone =
    selectedZone ?? findHighestSeverityZone(zoneMap) ?? 'admision';
  const activeZoneData = zoneMap[activeZoneKey];

  const zoneFindings = findings.filter((f) =>
    activeZoneData.findingIds.includes(f.id)
  );

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.sectionTitle}>Mapa Visual del Vehículo</Text>
        <Text style={styles.hint}>Toca una zona para inspeccionar</Text>
      </View>

      <View style={styles.blueprintCard}>
        <Svg width="100%" height={340} viewBox="0 0 320 404">
          <Defs>
            <LinearGradient id="carBodyGrad" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#1E293B" stopOpacity="0.95" />
              <Stop offset="0.5" stopColor="#0F172A" stopOpacity="0.95" />
              <Stop offset="1" stopColor="#1E293B" stopOpacity="0.95" />
            </LinearGradient>
            <LinearGradient id="glassGrad" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#38BDF8" stopOpacity="0.22" />
              <Stop offset="1" stopColor="#0EA5E9" stopOpacity="0.06" />
            </LinearGradient>
          </Defs>

          {/* Rejilla sutil estilo escáner técnico */}
          {[70, 140, 210, 280, 350].map((y) => (
            <Line
              key={`grid-h-${y}`}
              x1={16}
              x2={304}
              y1={y}
              y2={y}
              stroke="#1E293B"
              strokeWidth={0.75}
              strokeDasharray="3 5"
            />
          ))}

          {/* Llantas (4) */}
          <Rect x={68} y={66} width={14} height={52} rx={5} fill="#0F172A" stroke="#334155" strokeWidth={1.5} />
          <Rect x={238} y={66} width={14} height={52} rx={5} fill="#0F172A" stroke="#334155" strokeWidth={1.5} />
          <Rect x={68} y={272} width={14} height={52} rx={5} fill="#0F172A" stroke="#334155" strokeWidth={1.5} />
          <Rect x={238} y={272} width={14} height={52} rx={5} fill="#0F172A" stroke="#334155" strokeWidth={1.5} />

          {/* Silueta superior del chasis */}
          <Path
            d="M 106 32 C 132 24 188 24 214 32 C 232 38 240 58 240 84 L 240 318 C 240 350 232 372 212 378 C 186 385 134 385 108 378 C 88 372 80 350 80 318 L 80 84 C 80 58 88 38 106 32 Z"
            fill="url(#carBodyGrad)"
            stroke="#475569"
            strokeWidth={2}
          />

          {/* Parabrisas delantero, cabina y medallón trasero */}
          <Path
            d="M 104 156 L 216 156 L 208 202 L 112 202 Z"
            fill="url(#glassGrad)"
            stroke="#334155"
            strokeWidth={1.2}
          />
          <Rect
            x={112}
            y={202}
            width={96}
            height={90}
            rx={12}
            fill="rgba(15, 23, 42, 0.55)"
            stroke="#334155"
            strokeWidth={1}
          />
          <Path
            d="M 114 294 L 206 294 L 212 332 L 108 332 Z"
            fill="url(#glassGrad)"
            stroke="#334155"
            strokeWidth={1.2}
          />

          {/* Radiador frontal */}
          <Rect x={122} y={40} width={76} height={12} rx={3} fill="#1E293B" stroke="#475569" strokeWidth={1.2} />

          {/* Bloque de motor (rayos X) */}
          <Rect
            x={116}
            y={68}
            width={88}
            height={72}
            rx={10}
            fill="rgba(30, 41, 59, 0.65)"
            stroke="#475569"
            strokeWidth={1.2}
          />
          {/* 4 cilindros internos */}
          {[128, 149, 171, 192].map((cx, i) => (
            <Circle
              key={`cyl-${i}`}
              cx={cx}
              cy={108}
              r={7}
              fill="none"
              stroke="#334155"
              strokeWidth={1.2}
            />
          ))}

          {/* Línea de combustible y tanque trasero */}
          <Path
            d="M 122 140 L 122 296"
            stroke="#334155"
            strokeWidth={2.5}
            strokeDasharray="5 3"
            fill="none"
          />
          <Rect
            x={100}
            y={298}
            width={48}
            height={36}
            rx={6}
            fill="rgba(30, 41, 59, 0.7)"
            stroke="#475569"
            strokeWidth={1}
          />

          {/* Línea de escape + catalizador + silenciador */}
          <Path
            d="M 190 140 L 190 368"
            stroke="#475569"
            strokeWidth={3.5}
            fill="none"
          />
          <Rect
            x={182}
            y={254}
            width={16}
            height={42}
            rx={6}
            fill="#1E293B"
            stroke="#64748B"
            strokeWidth={1.2}
          />
          <Rect
            x={178}
            y={346}
            width={24}
            height={22}
            rx={5}
            fill="#1E293B"
            stroke="#64748B"
            strokeWidth={1.2}
          />

          {/* Hotspots interactivos para las 7 zonas del vehículo */}
          {HOTSPOTS.map((spot) => {
            const zoneInfo = zoneMap[spot.zone];
            const palette = STATUS_COLORS[zoneInfo.status];
            const isSelected = activeZoneKey === spot.zone;
            const hasAlert = zoneInfo.status !== 'verde';

            return (
              <G key={spot.zone} onPress={() => onSelectZone?.(spot.zone)}>
                {/* Línea guía hacia etiqueta exterior */}
                <Line
                  x1={spot.cx}
                  y1={spot.cy}
                  x2={spot.labelX + (spot.anchor === 'start' ? 28 : spot.anchor === 'end' ? -28 : 0)}
                  y2={spot.labelY + (spot.anchor === 'middle' ? 6 : -3)}
                  stroke={isSelected ? palette.solid : '#334155'}
                  strokeWidth={isSelected ? 1.4 : 0.9}
                  strokeDasharray={isSelected ? undefined : '2 2'}
                />

                {/* Halo exterior para zonas seleccionadas o con alerta */}
                {(isSelected || hasAlert) ? (
                  <Circle
                    cx={spot.cx}
                    cy={spot.cy}
                    r={isSelected ? 20 : 15}
                    fill={palette.glow}
                    stroke={isSelected ? palette.solid : 'none'}
                    strokeWidth={isSelected ? 1.5 : 0}
                  />
                ) : null}

                {/* Área táctil amplia transparente */}
                <Circle cx={spot.cx} cy={spot.cy} r={22} fill="transparent" />

                {/* Nodo central del subsistema */}
                <Circle
                  cx={spot.cx}
                  cy={spot.cy}
                  r={isSelected ? 9 : 7.5}
                  fill={palette.solid}
                  stroke="#0B1120"
                  strokeWidth={2}
                />

                {/* Etiqueta legible del subsistema */}
                <SvgText
                  x={spot.labelX}
                  y={spot.labelY}
                  fill={isSelected ? '#F8FAFC' : hasAlert ? palette.solid : '#94A3B8'}
                  fontSize={10.5}
                  fontWeight={isSelected || hasAlert ? '700' : '500'}
                  textAnchor={spot.anchor}
                >
                  {spot.shortLabel}
                </SvgText>
              </G>
            );
          })}
        </Svg>

        {/* Leyenda rápida clickeable de las 7 zonas */}
        <View style={styles.chipsWrap}>
          {HOTSPOTS.map((spot) => {
            const info = zoneMap[spot.zone];
            const palette = STATUS_COLORS[info.status];
            const isSelected = activeZoneKey === spot.zone;

            return (
              <Pressable
                key={`chip-${spot.zone}`}
                onPress={() => onSelectZone?.(spot.zone)}
                style={[
                  styles.zoneChip,
                  isSelected && {
                    borderColor: palette.solid,
                    backgroundColor: '#1E293B',
                  },
                ]}
              >
                <View style={[styles.chipDot, { backgroundColor: palette.solid }]} />
                <Text style={styles.chipText}>{spot.shortLabel}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Tarjeta Inspector de la Zona Seleccionada */}
      <View
        style={[
          styles.inspectorCard,
          { borderColor: STATUS_COLORS[activeZoneData.status].solid },
        ]}
      >
        <View style={styles.inspectorHeader}>
          <Text style={styles.inspectorTitle}>{activeZoneData.label}</Text>
          <UrgencyBadge level={activeZoneData.status} />
        </View>
        <Text style={styles.inspectorSummary}>{activeZoneData.summary}</Text>

        {zoneFindings.length > 0 ? (
          <View style={styles.relatedList}>
            {zoneFindings.map((finding) => (
              <Pressable
                key={`zone-finding-${finding.id}`}
                onPress={() => onSelectFinding?.(finding)}
                style={styles.relatedBtn}
              >
                <Text style={styles.relatedBtnText} numberOfLines={2}>
                  Ver plan de acción: {finding.titulo} →
                </Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <Text style={styles.okNote}>
            Sin códigos ni anomalías en vivo asociadas a esta zona.
          </Text>
        )}
      </View>
    </View>
  );
}

function findHighestSeverityZone(
  zoneMap: Record<VehicleZone, VehicleZoneDiagnosticStatus>
): VehicleZone | null {
  const zones = Object.values(zoneMap);
  const red = zones.find((z) => z.status === 'rojo');
  if (red) return red.zone;
  const yellow = zones.find((z) => z.status === 'amarillo');
  if (yellow) return yellow.zone;
  return zones[0]?.zone ?? null;
}

const styles = StyleSheet.create({
  container: { gap: 10 },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionTitle: { color: '#F8FAFC', fontSize: 16, fontWeight: '700' },
  hint: { color: '#64748B', fontSize: 11 },
  blueprintCard: {
    backgroundColor: '#111827',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1F2937',
    padding: 12,
    gap: 10,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    justifyContent: 'center',
  },
  zoneChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#1F2937',
  },
  chipDot: { width: 7, height: 7, borderRadius: 3.5 },
  chipText: { color: '#E2E8F0', fontSize: 11, fontWeight: '600' },
  inspectorCard: {
    backgroundColor: '#111827',
    borderRadius: 12,
    borderWidth: 1.5,
    padding: 13,
    gap: 8,
  },
  inspectorHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  inspectorTitle: { color: '#F8FAFC', fontSize: 14, fontWeight: '700', flex: 1 },
  inspectorSummary: { color: '#CBD5E1', fontSize: 13, lineHeight: 18 },
  relatedList: { gap: 6, marginTop: 2 },
  relatedBtn: {
    backgroundColor: '#1E293B',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  relatedBtnText: { color: '#38BDF8', fontSize: 12, fontWeight: '700' },
  okNote: { color: '#34D399', fontSize: 12 },
});
