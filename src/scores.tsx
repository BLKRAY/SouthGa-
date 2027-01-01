import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { EmptyState, GameCard, LoadingState, ScrollPage, fonts, palette, styles as ui } from './components';
import { LiveBanner, SponsorSlot } from './showcase';
import type { Game, Sport } from './types';
import { currentLiveGames, isCurrentLiveGame } from './lib/live-status';

type StatusFilter = 'all' | 'live' | 'scheduled' | 'final';
const STATUS: Array<{ id: StatusFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'live', label: 'Live' },
  { id: 'scheduled', label: 'Upcoming' },
  { id: 'final', label: 'Final' },
];

function orderedGames(games: Game[], now: number): Game[] {
  const rank = (game: Game) => (isCurrentLiveGame(game, now) ? 0 : game.status === 'scheduled' ? 1 : game.status === 'final' ? 2 : 3);
  return [...games].sort((a, b) => {
    const difference = rank(a) - rank(b);
    if (difference !== 0) return difference;
    const left = new Date(a.game_date).getTime();
    const right = new Date(b.game_date).getTime();
    return a.status === 'final' ? right - left : left - right;
  });
}

function ResultsPane({ children }: { children: React.ReactNode }) {
  return <View>{children}</View>;
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={({ pressed }) => [s.chip, active && s.chipOn, pressed && s.pressed]}
    >
      <Text style={[s.chipText, active && s.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

export function ScoresScreen({ games, sports, seasons, loading, error, wide, liveNow, sponsorExclusions, onGame }: {
  games: Game[]; sports: Sport[]; seasons: { id: string; name: string; is_current: boolean }[];
  loading: boolean; error: string; wide: boolean; liveNow: number; sponsorExclusions: string[]; onGame: (id: string) => void;
}) {
  const [status, setStatus] = useState<StatusFilter>('all');
  const [sport, setSport] = useState('all');
  const [season, setSeason] = useState('current');
  const current = seasons.find((item) => item.is_current);
  const filtered = useMemo(() => orderedGames(games, liveNow).filter((game) => {
    if (status === 'live' && !isCurrentLiveGame(game, liveNow)) return false;
    if (status !== 'all' && status !== 'live' && game.status !== status) return false;
    if (sport !== 'all' && game.sport_id !== sport) return false;
    if (season === 'current') return !current || game.season_id === current.id;
    return season === 'all' || game.season_id === season;
  }), [games, status, sport, season, current, liveNow]);

  const statusLabel = STATUS.find((item) => item.id === status)?.label ?? 'All';
  const sportLabel = sport === 'all' ? 'All sports' : sports.find((item) => item.id === sport)?.name ?? 'Sport';
  const seasonLabel = season === 'current'
    ? current?.name ?? 'Current season'
    : season === 'all'
      ? 'All seasons'
      : seasons.find((item) => item.id === season)?.name ?? 'Season';
  const resultLabel = `${filtered.length} ${filtered.length === 1 ? 'game' : 'games'}`;

  return (
    <ScrollPage>
      <View style={s.heading}>
        <Text accessibilityRole="header" style={ui.screenTitle}>Scores</Text>
        <Text style={s.headingSub}>Switch between live, upcoming, and final results across the region.</Text>
      </View>
      <View style={s.filters}>
        <View style={s.segments}>
          {STATUS.map((option) => (
            <Pressable
              key={option.id}
              accessibilityRole="button"
              accessibilityState={{ selected: status === option.id }}
              onPress={() => setStatus(option.id)}
              style={({ pressed }) => [s.segment, status === option.id && s.segmentOn, pressed && s.pressed]}
            >
              <Text numberOfLines={1} style={[s.segmentText, status === option.id && s.segmentTextOn]}>{option.label}</Text>
            </Pressable>
          ))}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.row}>
          <Chip label="All sports" active={sport === 'all'} onPress={() => setSport('all')} />
          {sports.map((item) => <Chip key={item.id} label={item.name} active={sport === item.id} onPress={() => setSport(item.id)} />)}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.row}>
          <Chip label="Current season" active={season === 'current'} onPress={() => setSeason('current')} />
          <Chip label="All seasons" active={season === 'all'} onPress={() => setSeason('all')} />
          {seasons.map((item) => <Chip key={item.id} label={item.name} active={season === item.id} onPress={() => setSeason(item.id)} />)}
        </ScrollView>
      </View>
      <View accessibilityLiveRegion="polite" style={[s.summary, status === 'live' && s.summaryLive]}>
        <View style={s.summaryMain}>
          {status === 'live' ? <View style={s.liveDot} /> : null}
          <Text style={[s.summaryStatus, status === 'live' && s.summaryStatusLive]}>{statusLabel.toUpperCase()}</Text>
          <Text numberOfLines={1} style={s.summaryMeta}> · {sportLabel} · {seasonLabel}</Text>
        </View>
        <Text style={s.summaryCount}>{resultLabel}</Text>
      </View>
      <LiveBanner games={filtered} onOpen={onGame} />
      {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
      <ResultsPane>
        {loading ? <LoadingState label="Loading the scoreboard…" /> : filtered.length ? (
          <View style={[s.grid, wide && s.gridWide]}>
            {filtered.map((game) => <GameCard key={game.id} game={game} onPress={() => onGame(game.id)} wide={wide} />)}
          </View>
        ) : (
          <EmptyState
            title={games.length ? 'No games match these filters' : 'No games published yet'}
            detail={games.length ? `No ${statusLabel.toLowerCase()} ${sportLabel.toLowerCase()} games for ${seasonLabel}. Try another filter.` : 'Schedules and results appear when school staff publish them.'}
            action={games.length ? 'Show all games' : undefined}
            onAction={games.length ? () => { setStatus('all'); setSport('all'); setSeason('all'); } : undefined}
          />
        )}
      </ResultsPane>
      <Text style={s.note}>Manual entries are marked. “Live” means a published game status was updated recently; it is not a third-party live feed. Older live records are shown as last reported.</Text>
      <SponsorSlot placement="scores" excludeSchoolIds={sponsorExclusions} />
    </ScrollPage>
  );
}

const s = StyleSheet.create({
  heading: { gap: 2 },
  headingSub: { color: palette.muted, fontSize: 13, lineHeight: 18 },
  filters: { gap: 10 },
  segments: { flexDirection: 'row', backgroundColor: palette.surface, borderRadius: 14, padding: 3, borderWidth: 1, borderColor: palette.line },
  segment: { flex: 1, minHeight: 44, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  segmentOn: { backgroundColor: '#D70015' },
  segmentText: { color: palette.silver, fontSize: 14, fontWeight: '700' },
  segmentTextOn: { color: '#FFFFFF', fontWeight: '800' },
  row: { gap: 8, paddingRight: 4 },
  chip: { minHeight: 42, paddingHorizontal: 15, borderRadius: 21, backgroundColor: palette.surface, justifyContent: 'center', borderWidth: 1, borderColor: palette.line },
  chipOn: { backgroundColor: palette.text, borderColor: palette.text },
  chipText: { color: palette.silver, fontSize: 14, fontWeight: '600' },
  chipTextOn: { color: '#000000', fontWeight: '800' },
  pressed: { opacity: 0.72, transform: [{ scale: 0.97 }] },
  summary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingHorizontal: 14, paddingVertical: 11, borderRadius: 14, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  summaryLive: { borderColor: palette.accentBorder, backgroundColor: palette.accentSoft },
  summaryMain: { flexDirection: 'row', alignItems: 'center', flex: 1, minWidth: 0, gap: 6 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: palette.accent },
  summaryStatus: { color: palette.silver, fontSize: 11, fontWeight: '800', letterSpacing: 0.9, fontFamily: fonts.mono },
  summaryStatusLive: { color: palette.accentHot },
  summaryMeta: { color: palette.muted, fontSize: 12, flexShrink: 1 },
  summaryCount: { color: palette.text, fontSize: 12, fontWeight: '800' },
  grid: { gap: 12 },
  gridWide: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  error: { color: palette.accentHot, fontSize: 13, lineHeight: 18 },
  note: { color: palette.muted, fontSize: 12, lineHeight: 17 },
});
