import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

interface GaugeDialProps {
  label: string;
  value: number | null;
  unit: string;
  min: number;
  max: number;
  size?: number;
  accentColor?: string;
  dangerFrom?: number;
  decimals?: number;
  subtitle?: string;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

/**
 * Reloj semicircular/270° SVG estilo tablero deportivo / Car Scanner.
 * 100% vector nativo con `react-native-svg` (funciona en iOS, Android y Web).
 */
export function GaugeDial({
  label,
  value,
  unit,
  min,
  max,
  size = 152,
  accentColor = '#38BDF8',
  dangerFrom,
  decimals = 0,
  subtitle,
}: GaugeDialProps) {
  const cx = size / 2;
  const cy = size / 2;
  const strokeWidth = Math.max(10, Math.round(size * 0.085));
  const r = (size - strokeWidth) / 2 - 4;
  const startAngle = -135;
  const totalSweep = 270;

  const safeValue = value === null || !Number.isFinite(value) ? min : value;
  const clamped = Math.max(min, Math.min(max, safeValue));
  const ratio = max > min ? (clamped - min) / (max - min) : 0;
  const valueEndAngle = startAngle + totalSweep * ratio;

  const isDanger = dangerFrom !== undefined && value !== null && value >= dangerFrom;
  const activeColor = isDanger ? '#F87171' : accentColor;

  const needleTip = polarToCartesian(cx, cy, r - 6, valueEndAngle);

  const bgArc = describeArc(cx, cy, r, startAngle, startAngle + totalSweep);
  const valArc =
    ratio > 0.005 ? describeArc(cx, cy, r, startAngle, Math.max(startAngle + 1, valueEndAngle)) : '';
  const dangerArc =
    dangerFrom !== undefined && dangerFrom > min && dangerFrom < max
      ? describeArc(
          cx,
          cy,
          r,
          startAngle + totalSweep * ((dangerFrom - min) / (max - min)),
          startAngle + totalSweep
        )
      : '';

  const formattedValue =
    value === null || !Number.isFinite(value)
      ? '—'
      : decimals > 0
        ? value.toFixed(decimals)
        : String(Math.round(value));

  return (
    <View style={[styles.card, { width: size + 16 }]}>
      <View style={{ width: size, height: size * 0.88, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <Path
            d={bgArc}
            stroke="#1E293B"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            fill="none"
          />
          {dangerArc ? (
            <Path
              d={dangerArc}
              stroke="rgba(248, 113, 113, 0.28)"
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              fill="none"
            />
          ) : null}
          {valArc ? (
            <Path
              d={valArc}
              stroke={activeColor}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              fill="none"
            />
          ) : null}
          {value !== null && (
            <>
              <Path
                d={`M ${cx} ${cy} L ${needleTip.x.toFixed(2)} ${needleTip.y.toFixed(2)}`}
                stroke={activeColor}
                strokeWidth={3}
                strokeLinecap="round"
              />
              <Circle cx={cx} cy={cy} r={6} fill="#0F172A" stroke={activeColor} strokeWidth={2.5} />
            </>
          )}
        </Svg>
        <View style={[styles.centerReadout, { top: size * 0.56 }]}>
          <Text style={[styles.valueText, { color: isDanger ? '#F87171' : '#F8FAFC' }]}>
            {formattedValue}
          </Text>
          <Text style={styles.unitText}>{unit}</Text>
        </View>
      </View>

      <Text style={styles.label}>{label}</Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#111827',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#1E293B',
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  centerReadout: {
    position: 'absolute',
    alignItems: 'center',
  },
  valueText: {
    fontSize: 24,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  unitText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#94A3B8',
    marginTop: -2,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: '#E2E8F0',
    marginTop: 2,
  },
  subtitle: {
    fontSize: 10,
    color: '#94A3B8',
    marginTop: 1,
  },
});
