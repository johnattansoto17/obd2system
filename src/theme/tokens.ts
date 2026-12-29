import { Platform } from 'react-native';

/**
 * Sistema de diseño "Precision Instrument" para OBDSystem.
 * Estética sobria automotriz: superficies carbono/obsidiana, bordes hairline de 1px,
 * acentos técnicos contenidos y tipografía limpia con números tabulares.
 */
export const COLORS = {
  bg: '#070A0F',
  surface: '#0E131B',
  surfaceElevated: '#131A24',
  surfaceInset: '#0A0E14',
  border: '#1D2635',
  borderStrong: '#2B3648',

  textPrimary: '#EEF2F6',
  textSecondary: '#8B97A8',
  textMuted: '#5B6678',

  accent: '#4F9CF0',
  accentSoft: 'rgba(79, 156, 240, 0.12)',
  accentBorder: 'rgba(79, 156, 240, 0.32)',

  steel: '#94A3B8',
  steelSoft: 'rgba(148, 163, 184, 0.10)',

  ok: '#22C58B',
  okSoft: 'rgba(34, 197, 139, 0.11)',
  okBorder: 'rgba(34, 197, 139, 0.32)',

  warn: '#E5A93B',
  warnSoft: 'rgba(229, 169, 59, 0.11)',
  warnBorder: 'rgba(229, 169, 59, 0.32)',

  danger: '#E05555',
  dangerSoft: 'rgba(224, 85, 85, 0.10)',
  dangerBorder: 'rgba(224, 85, 85, 0.32)',
} as const;

export const RADIUS = {
  xs: 4,
  sm: 7,
  md: 10,
  lg: 12,
  xl: 14,
  pill: 999,
} as const;

export const FONT_FAMILY = {
  sans: Platform.select({
    web: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    ios: 'System',
    default: 'sans-serif',
  }),
  mono: Platform.select({
    web: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
    ios: 'Menlo',
    default: 'monospace',
  }),
} as const;

/**
 * Inyecta Inter y JetBrains Mono únicamente en Web para tipografía editorial/técnica.
 */
export function ensureWebFontsLoaded(): void {
  if (Platform.OS !== 'web') return;
  const doc = (globalThis as { document?: Document }).document;
  if (!doc || doc.getElementById('obdsystem-web-fonts')) return;

  const link = doc.createElement('link');
  link.id = 'obdsystem-web-fonts';
  link.rel = 'stylesheet';
  link.href =
    'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500;600&display=swap';
  doc.head.appendChild(link);
}
