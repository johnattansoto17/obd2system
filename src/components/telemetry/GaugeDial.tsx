import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { COLORS, FONT_FAMILY, RADIUS } from '../../theme/tokens';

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
 * Instrumento analógico de precisión (270°) con marcas radiales, aguja fina
 * y lectura digital tabular en estilo cockpit automotriz.
 */
export function GaugeDial({
  label,
  value,
  unit,
  min,
  max,
  size = 152,
  accentColor = COLORS.accent,
  dangerFrom,
  decimals = 0,
  subtitle,
}: GaugeDialProps) {
  const cx = size / 2;
  const cy = size / 2;
  const strokeWidth = Math.max(6, Math.round(size * 0.048));
  const r = (size - strokeWidth) / 2 - 10;
  const startAngle = -135;
  const totalSweep = 270;

  const safeValue = value === null || !Number.isFinite(value) ? min : value;
  const clamped = Math.max(min, Math.min(max, safeValue));
  const ratio = max > min ? (clamped - min) / (max - min) : 0;
  const valueEndAngle = startAngle + totalSweep * ratio;

  const isDanger = dangerFrom !== undefined && value !== null && value >= dangerFrom;
  const activeColor = isDanger ? COLORS.danger : accentColor;

  const needleTip = polarToCartesian(cx, cy, r - 9, valueEndAngle);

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

  // 9 marcas radiales discretas tipo instrumento automotriz
  const tickCount = 8;
  const ticks = Array.from({ length: tickCount + 1 }, (_, i) => {
    const angle = startAngle + (totalSweep * i) / tickCount;
    const isMajor = i % 2 === 0;
    const inner = polarToCartesian(cx, cy, r + (isMajor ? 2 : 4), angle);
    const outer = polarToCartesian(cx, cy, r + (isMajor ? 9 : 7), angle);
    return { inner, outer, isMajor, key: i };
  });

  const formattedValue =
    value === null || !Number.isFinite(value)
      ? '—'
      : decimals > 0
        ? value.toFixed(decimals)
        : String(Math.round(value));

  return (
    <View style={[styles.card, { width: size + 18 }]}>
      <View style={{ width: size, height: size * 0.86, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          {/* Marcas radiales */}
          {ticks.map((t) => (
            <Line
              key={t.key}
              x1={t.inner.x}
              y1={t.inner.y}
              x2={t.outer.x}
              y2={t.outer.y}
              stroke={t.isMajor ? '#334155' : '#1E293B'}
              strokeWidth={t.isMajor ? 1.5 : 1}
              strokeLinecap="round"
            />
          ))}

          {/* Pista base */}
          <Path
            d={bgArc}
            stroke="#1A2230"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            fill="none"
          />

          {/* Zona roja */}
          {dangerArc ? (
            <Path
              d={dangerArc}
              stroke="rgba(224, 85, 85, 0.30)"
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              fill="none"
            />
          ) : null}

          {/* Valor activo */}
          {valArc ? (
            <Path
              d={valArc}
              stroke={activeColor}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              fill="none"
            />
          ) : null}

          {/* Aguja de precisión */}
          {value !== null && (
            <>
              <Path
                d={`M ${cx} ${cy} L ${needleTip.x.toFixed(2)} ${needleTip.y.toFixed(2)}`}
                stroke="#E2E8F0"
                strokeWidth={1.8}
                strokeLinecap="round"
              />
              <Circle cx={cx} cy={cy} r={4.5} fill={COLORS.surface} stroke={activeColor} strokeWidth={2} />
            </>
          )}
        </Svg>

        <View style={[styles.centerReadout, { top: size * 0.56 }]}>
          <Text style={[styles.valueText, { color: isDanger ? COLORS.danger : COLORS.textPrimary }]}>
            {formattedValue}
          </Text>
          <Text style={styles.unitText}>{unit.toUpperCase()}</Text>
        </View>
      </View>

      <Text style={styles.label}>{label}</Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  centerReadout: {
    position: 'absolute',
    alignItems: 'center',
  },
  valueText: {
    fontFamily: FONT_FAMILY.mono,
    fontSize: 22,
    fontWeight: '600',
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
  },
  unitText: {
    fontFamily: FONT_FAMILY.mono,
    fontSize: 9,
    fontWeight: '600',
    letterSpacing: 1.1,
    color: COLORS.textMuted,
    marginTop: 0,
  },
  label: {
    fontFamily: FONT_FAMILY.sans,
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textPrimary,
    marginTop: 4,
    letterSpacing: 0.1,
  },
  subtitle: {
    fontFamily: FONT_FAMILY.sans,
    fontSize: 10,
    color: COLORS.textMuted,
    marginTop: 2,
  },
});
