import { StyleSheet } from 'react-native';
import type { TextStyle, ViewStyle } from 'react-native';
import { palette } from './components';

const t = (fontSize: number, color: string = palette.text, fontWeight: TextStyle['fontWeight'] = '400'): TextStyle => ({ fontSize, color, fontWeight });
const card: ViewStyle = { backgroundColor: palette.surface, borderRadius: 20, padding: 16, gap: 12 };
const row: ViewStyle = { flexDirection: 'row', alignItems: 'center', gap: 10 };
const wrap: ViewStyle = { flexDirection: 'row', flexWrap: 'wrap', gap: 8 };
const pill: ViewStyle = { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 22, backgroundColor: palette.surfaceRaised };

export const extrasStyles = StyleSheet.create({
  stack: { gap: 12 },
  rangeRow: wrap,
  rangeChip: pill,
  rangeChipActive: { backgroundColor: palette.text },
  rangeText: t(13, palette.silver, '600'),
  rangeTextActive: { color: '#000000' },
  error: t(13, palette.accentHot),
  muted: { ...t(13, palette.muted), lineHeight: 18, flexShrink: 1 },
  note: t(12, palette.muted),
  metricRow: { ...wrap, gap: 12 },
  metricNumber: { ...t(28, palette.text, '800'), fontVariant: ['tabular-nums'] },
  metricLabel: { ...t(11, palette.muted, '600'), marginTop: 2 },
  rowCard: { ...card, ...row, padding: 14 },
  rowTitle: t(15, palette.text, '600'),
  rowMeta: t(12, palette.muted),
  rowValue: { ...t(13, palette.silver, '600'), fontVariant: ['tabular-nums'] },
  barRow: { ...row, paddingVertical: 6 },
  barLabel: { ...t(12, palette.muted), width: 84 },
  barTrack: { flexDirection: 'row', flex: 1, height: 8, borderRadius: 4, backgroundColor: palette.surfaceRaised, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 4, backgroundColor: palette.blue },
  barFillRed: { height: '100%', borderRadius: 4, backgroundColor: palette.accent },
  barValue: { ...t(13, palette.silver, '700'), minWidth: 30, textAlign: 'right', fontVariant: ['tabular-nums'] },
  statusRow: { ...row, justifyContent: 'space-between' },
  smallBtn: { ...pill, paddingHorizontal: 14 },
  smallBtnDanger: { backgroundColor: palette.accentSoft },
  smallBtnText: t(13, palette.text, '600'),
  smallBtnDangerText: { color: '#FFB3AE' },
  formCard: card,
  miniLabel: t(12, palette.muted, '600'),
  chipRow: wrap,
});
