import React, { useState } from 'react';
import { ActivityIndicator, Image, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import type { Game, School, Team } from './types';
import { isCurrentLiveGame, liveUpdateLabel } from './lib/live-status';

export const palette = {
  background: '#060A11', surface: '#111B2B', surfaceRaised: '#203048', deep: '#0A111E',
  line: '#2A3A51', lineSoft: '#1A293E', text: '#F8FAFF', muted: '#A6B4C9', silver: '#D3DDEB',
  accent: '#ED2548', accentHot: '#FF7186', accentSoft: '#351622', accentBorder: '#873448',
  green: '#30D158', blue: '#64B5FF', gold: '#FFD60A', violet: '#9D8CFF',
};

const system = Platform.OS === 'web' ? '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif' : undefined;
export const fonts = {
  display: system,
  body: system,
  mono: Platform.OS === 'web' ? 'ui-monospace, Menlo, monospace' : 'monospace',
};

export function safeColor(value: string | null | undefined, fallback = palette.silver): string {
  return value && /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}

export function teamTitle(team?: Team): string {
  if (!team) return 'Team';
  if (team.name?.trim()) return team.name.trim();
  const school = team.school?.short_name || team.school?.name || 'Team';
  return team.sport?.name ? `${school} ${team.sport.name}` : school;
}

export function formatDate(value: string, includeDate = true): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Time not set';
  const options: Intl.DateTimeFormatOptions = includeDate
    ? { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }
    : { hour: 'numeric', minute: '2-digit' };
  return new Intl.DateTimeFormat('en-US', options).format(date);
}

export function teamSchool(team?: Team): School | undefined {
  return team?.school;
}

export function TeamMark({ team, size = 34 }: { team?: Team; size?: number }) {
  const school = team?.school;
  const bg = safeColor(school?.primary_color, palette.surfaceRaised);
  const letters = (school?.short_name || school?.name || team?.name || 'SG')
    .split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
  return (
    <View style={[styles.teamMark, { width: size, height: size, borderRadius: size / 2, backgroundColor: `${bg}40`, borderColor: `${bg}99` }]}>
      {school?.logo_url ? (
        <Image source={{ uri: school.logo_url }} style={{ width: size - 6, height: size - 6, borderRadius: size / 2 }} />
      ) : (
        <Text style={[styles.teamMarkText, { fontSize: size * 0.34 }]}>{letters}</Text>
      )}
    </View>
  );
}

export function Tag({ children, tone = 'neutral' }: { children: React.ReactNode; tone?: 'neutral' | 'live' | 'success' | 'warning' }) {
  const tint = tone === 'live' ? palette.accentHot : tone === 'success' ? palette.green : tone === 'warning' ? palette.gold : palette.silver;
  const fill = tone === 'live' ? palette.accentSoft : tone === 'success' ? '#10291A' : tone === 'warning' ? '#2B2608' : palette.surfaceRaised;
  return (
    <View style={[styles.tag, { backgroundColor: fill }]}>
      {tone === 'live' ? <View style={styles.tagLiveDot} /> : null}
      <Text style={[styles.tagText, { color: tint }]}>{children}</Text>
    </View>
  );
}

export function ActionButton({ label, onPress, variant = 'primary', disabled = false, compact = false }: {
  label: string; onPress: () => void; variant?: 'primary' | 'secondary' | 'quiet' | 'danger'; disabled?: boolean; compact?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        compact && styles.buttonCompact,
        variant === 'primary' && styles.buttonPrimary,
        variant === 'secondary' && styles.buttonSecondary,
        variant === 'quiet' && styles.buttonQuiet,
        variant === 'danger' && styles.buttonDanger,
        disabled && styles.buttonDisabled,
        pressed && !disabled && styles.buttonPressed,
      ]}
    >
      <Text style={[styles.buttonText, variant === 'quiet' && styles.buttonTextQuiet, variant === 'danger' && styles.buttonTextDanger, compact && styles.buttonTextCompact]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function SectionTitle({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.sectionTitleRow}>
      <View style={styles.sectionTitleWrap}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>{title}</Text>
      </View>
      {action && onAction ? (
        <Pressable accessibilityRole="button" onPress={onAction} hitSlop={14}>
          <Text style={styles.sectionAction}>{action.charAt(0) + action.slice(1).toLowerCase()}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export const GameCard = React.memo(function GameCard({ game, onPress, wide = false }: { game: Game; onPress: () => void; wide?: boolean }) {
  const live = isCurrentLiveGame(game);
  const statusLabel = live ? 'Live'
    : game.status === 'live' ? `Last reported live${game.updated_at ? ` · ${liveUpdateLabel(game.updated_at)}` : ''}`
      : game.status === 'final' ? 'Final'
        : game.status === 'postponed' ? 'Postponed'
          : game.status === 'cancelled' ? 'Cancelled'
            : formatDate(game.game_date);
  const final = game.status === 'final';
  const awayWon = final && (game.away_score ?? -1) > (game.home_score ?? -1);
  const homeWon = final && (game.home_score ?? -1) > (game.away_score ?? -1);

  const row = (team: Team | undefined, score: number | null, side: string, lost: boolean) => (
    <View style={styles.matchupRow}>
      <TeamMark team={team} size={36} />
      <View style={styles.teamNameBlock}>
        <Text numberOfLines={1} style={[styles.teamName, lost && styles.dimmed]}>{teamTitle(team)}</Text>
        <Text style={styles.teamSub}>{team?.level?.replaceAll('_', ' ') ?? side}</Text>
      </View>
      <Text style={[styles.gameScore, lost && styles.dimmed]}>{score === null ? '—' : String(score)}</Text>
    </View>
  );

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.gameCard, wide && styles.gameCardWide, live && styles.gameCardLive, pressed && styles.cardPressed]}
    >
      <View style={styles.gameMeta}>
        <Text numberOfLines={1} style={styles.gameSport}>{game.sport?.name ?? 'Regional matchup'}</Text>
        <Tag tone={live ? 'live' : 'neutral'}>{statusLabel}</Tag>
      </View>
      {row(game.away_team, game.away_score, 'Away', homeWon)}
      {row(game.home_team, game.home_score, 'Home', awayWon)}
      <View style={styles.gameFooter}>
        <Text style={styles.gameFooterText} numberOfLines={1}>
          {game.venue ? `${game.venue}${game.venue_city ? ` · ${game.venue_city}` : ''}` : game.season?.name ?? 'Schedule'}
        </Text>
        {game.source === 'manual' ? <Tag>Manual</Tag> : null}
        {game.source === 'provider' && game.provider_name ? <Tag>{game.provider_name}</Tag> : null}
        {game.source === 'verified_live' ? <Tag tone="success">Verified</Tag> : null}
      </View>
    </Pressable>
  );
});

export function EmptyState({ eyebrow, title, detail, action, onAction }: {
  eyebrow?: string; title: string; detail: string; action?: string; onAction?: () => void;
}) {
  return (
    <View style={styles.emptyState}>
      {eyebrow ? <Text style={styles.emptyEyebrow}>{eyebrow}</Text> : null}
      <Text accessibilityRole="header" style={styles.emptyTitle}>{title}</Text>
      <Text accessibilityLiveRegion="polite" style={styles.emptyDetail}>{detail}</Text>
      {action && onAction ? <ActionButton label={action} variant="secondary" onPress={onAction} compact /> : null}
    </View>
  );
}

export function LoadingState({ label = 'Loading regional data…' }: { label?: string }) {
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label} accessibilityState={{ busy: true }} style={styles.loadingState}>
      <ActivityIndicator color={palette.accent} />
      <Text accessibilityLiveRegion="polite" style={styles.loadingLabel}>{label}</Text>
    </View>
  );
}

export function Field({ label, value, onChangeText, placeholder, secureTextEntry = false, keyboardType = 'default', autoCapitalize = 'sentences', multiline = false, editable = true, maxLength }: {
  label: string; value: string; onChangeText: (text: string) => void; placeholder?: string; secureTextEntry?: boolean;
  keyboardType?: 'default' | 'email-address' | 'numeric' | 'decimal-pad'; autoCapitalize?: 'none' | 'sentences' | 'words';
  multiline?: boolean; editable?: boolean; maxLength?: number;
}) {
  const [focused, setFocused] = useState(false);
  const [revealed, reveal] = useState(false);
  return (
    <View style={styles.fieldWrap}>
      <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}>
        <Text style={styles.fieldLabel}>{label}</Text>
        {secureTextEntry && <Pressable accessibilityRole="button" hitSlop={8} onPress={()=>reveal(v=>!v)}><Text style={{color:palette.accentHot,fontWeight:'700',paddingVertical:5}}>{revealed?'Hide password':'Show password'}</Text></Pressable>}
      </View>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder={placeholder}
        placeholderTextColor="#8E8E93"
        secureTextEntry={secureTextEntry && !revealed}
        autoComplete={keyboardType==='email-address'?'email':secureTextEntry?(label.includes('NEW')?'new-password':'current-password'):undefined}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        multiline={multiline}
        editable={editable}
        maxLength={maxLength}
        style={[styles.input, focused && styles.inputFocused, multiline && styles.multilineInput, !editable && styles.inputDisabled]}
      />
    </View>
  );
}

export function ScrollPage({ children }: { children: React.ReactNode }) {
  const { width } = useWindowDimensions();
  const wide = width >= 860;
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.pageContent, wide && styles.pageContentWide]} showsVerticalScrollIndicator={false}>
      <View style={styles.pageInner}>{children}</View>
    </ScrollView>
  );
}

const f = { fontFamily: system };

export const styles = StyleSheet.create({
  pageContent: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 40, alignItems: 'center' },
  pageContentWide: { paddingHorizontal: 32, paddingTop: 28, paddingBottom: 64 },
  pageInner: { width: '100%', maxWidth: 1180, gap: 24 },
  wordmark: { ...f, color: palette.text, fontWeight: '800', letterSpacing: -0.3, fontSize: 20 },
  wordmarkPlus: { color: palette.accent, fontSize: 20, fontWeight: '800' },
  brandLine: { ...f, color: palette.muted, fontSize: 11, marginTop: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  eyebrow: { ...f, color: palette.muted, fontSize: 13, fontWeight: '600' },
  screenTitle: { ...f, color: palette.text, fontSize: 34, fontWeight: '800', letterSpacing: -0.5, marginTop: 4, lineHeight: 41 },
  screenSubtitle: { ...f, color: palette.muted, fontSize: 15, lineHeight: 21, marginTop: 6, maxWidth: 680 },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, gap: 12 },
  sectionTitleWrap: { flexDirection: 'row', alignItems: 'center', flexShrink: 1 },
  sectionTitleBar: { width: 0, height: 0 },
  sectionTitle: { ...f, color: palette.text, fontSize: 22, fontWeight: '700', letterSpacing: -0.3 },
  sectionAction: { ...f, color: palette.accentHot, fontWeight: '600', fontSize: 15 },
  card: { backgroundColor: palette.surface, borderRadius: 20, padding: 16 },
  cardPressed: { opacity: 0.8, transform: [{ scale: 0.98 }] },
  hero: { overflow: 'hidden', borderRadius: 24, padding: 20, backgroundColor: palette.surface, gap: 14 },
  heroStripe: { width: 0, height: 0 },
  heroTitle: { ...f, color: palette.text, fontWeight: '800', fontSize: 34, letterSpacing: -0.8, maxWidth: 560, lineHeight: 39 },
  heroCopy: { ...f, color: palette.silver, fontSize: 15, lineHeight: 22, maxWidth: 520 },
  heroStatRow: { flexDirection: 'row', gap: 8, marginTop: 2, flexWrap: 'wrap' },
  statBox: { minWidth: 96, padding: 14, backgroundColor: palette.surfaceRaised, borderRadius: 14 },
  statNumber: { ...f, color: palette.text, fontSize: 24, fontWeight: '700' },
  statLabel: { ...f, color: palette.muted, fontSize: 11, fontWeight: '600', marginTop: 2 },
  tag: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 99, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5 },
  tagLiveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: palette.accent },
  tagText: { ...f, fontSize: 11, fontWeight: '700' },
  button: { borderRadius: 14, alignItems: 'center', justifyContent: 'center', minHeight: 52, paddingHorizontal: 18, paddingVertical: 12, flexDirection: 'row', gap: 8 },
  buttonCompact: { minHeight: 44, paddingHorizontal: 14, paddingVertical: 8 },
  buttonPrimary: { backgroundColor: '#D70015' },
  buttonSecondary: { backgroundColor: palette.surfaceRaised },
  buttonQuiet: { backgroundColor: 'transparent' },
  buttonDanger: { backgroundColor: palette.accentSoft },
  buttonDisabled: { opacity: 0.45 },
  buttonPressed: { opacity: 0.8, transform: [{ scale: 0.97 }] },
  buttonText: { ...f, color: '#FFFFFF', fontWeight: '600', fontSize: 17, textAlign: 'center', flexShrink: 1 },
  buttonTextPrimary: { color: '#FFFFFF' },
  buttonTextQuiet: { color: palette.accentHot },
  buttonTextDanger: { color: '#FFB3AE' },
  buttonTextCompact: { fontSize: 15 },
  buttonArrow: { color: '#FFFFFF', fontSize: 15 },
  gameCard: { backgroundColor: palette.surface, borderRadius: 20, padding: 16, gap: 12, width: '100%', borderWidth: 1, borderColor: 'transparent' },
  gameCardWide: { width: '48.8%' },
  gameCardLive: { borderColor: palette.accentBorder },
  gameRail: { width: 0 },
  gameRailLive: {},
  gameCardBody: { flex: 1, gap: 12 },
  gameMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  gameSport: { ...f, color: palette.muted, fontSize: 13, fontWeight: '600', flexShrink: 1 },
  matchupRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  teamMark: { alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  teamMarkText: { ...f, color: '#FFFFFF', fontWeight: '700' },
  teamNameBlock: { flex: 1, minWidth: 0, gap: 1 },
  teamName: { ...f, color: palette.text, fontSize: 17, fontWeight: '600' },
  teamNameWinner: { color: palette.text },
  dimmed: { color: palette.muted },
  teamSub: { ...f, color: palette.muted, fontSize: 12, textTransform: 'capitalize' },
  gameScore: { ...f, color: palette.text, fontSize: 28, fontWeight: '700', minWidth: 36, textAlign: 'right', fontVariant: ['tabular-nums'] },
  gameScoreWinner: { color: palette.text },
  gameFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#48484A' },
  gameFooterText: { ...f, color: palette.muted, fontSize: 13, flex: 1 },
  emptyState: { alignItems: 'center', padding: 28, backgroundColor: palette.surface, borderRadius: 20, gap: 8 },
  emptyMark: { width: 0, height: 0 },
  emptyMarkText: { color: palette.accent },
  emptyEyebrow: { ...f, color: palette.muted, fontSize: 12, fontWeight: '600' },
  emptyTitle: { ...f, color: palette.text, fontSize: 20, fontWeight: '700', textAlign: 'center' },
  emptyDetail: { ...f, color: palette.muted, fontSize: 15, lineHeight: 21, textAlign: 'center', maxWidth: 420, marginBottom: 6 },
  loadingState: { minHeight: 160, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: palette.surface, borderRadius: 20 },
  loadingRing: {},
  loadingLabel: { ...f, color: palette.muted, fontSize: 13 },
  loadingTrack: { height: 0 },
  loadingFill: { height: 0 },
  mutedText: { ...f, color: palette.muted, fontSize: 13 },
  fieldWrap: { gap: 6 },
  fieldLabel: { ...f, color: palette.muted, fontWeight: '600', fontSize: 12 },
  input: { ...f, backgroundColor: palette.deep, borderColor: '#38383A', borderWidth: 1, borderRadius: 12, color: palette.text, paddingHorizontal: 14, paddingVertical: 13, fontSize: 17, minHeight: 52 },
  inputFocused: { borderColor: palette.accent },
  multilineInput: { minHeight: 110, textAlignVertical: 'top' },
  inputDisabled: { opacity: 0.55 },
});
