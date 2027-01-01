import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { TextStyle, ViewStyle } from 'react-native';
import {
  EmptyState,
  LoadingState,
  ScrollPage,
  SectionTitle,
  Tag,
  formatDate,
  fonts,
  palette,
  styles as ui,
  teamTitle,
} from './components';
import { supabase } from './lib/supabase';
import { fetchPublishedBrackets, fetchPublishedChampionships } from './lib/extra-data';
import type { BracketRecord, ChampionshipEntry } from './lib/extra-data';
import type { CoreData } from './lib/data';
import type { Game } from './types';
import { isCurrentLiveGame, liveUpdateLabel } from './lib/live-status';

type SeasonTab = 'schedule' | 'brackets' | 'rivalries' | 'wall';

function weekOf(dateIso: string, anchor: string): number {
  const WEEK = 7 * 86_400_000;
  return Math.max(1, Math.floor((new Date(dateIso).getTime() - new Date(anchor).getTime()) / WEEK) + 1);
}

function gameLine(game: Game): string {
  if (game.status === 'scheduled') return formatDate(game.game_date, false);
  if (game.status === 'live') {
    const score = `${game.away_score ?? '—'}–${game.home_score ?? '—'}`;
    return isCurrentLiveGame(game)
      ? `LIVE · ${score} · ${liveUpdateLabel(game.updated_at!)}`
      : `LAST REPORTED LIVE · ${score}${game.updated_at ? ` · ${liveUpdateLabel(game.updated_at)}` : ''}`;
  }
  return game.status === 'final' ? `FINAL · ${game.away_score ?? 0}–${game.home_score ?? 0}` : game.status.toUpperCase();
}

export function SeasonHubScreen({ core, onGame, onBack }: { core: CoreData; onGame: (gameId: string) => void; onBack: () => void }) {
  const [tab, setTab] = useState<SeasonTab>('schedule');
  const [brackets, setBrackets] = useState<BracketRecord[]>([]);
  const [championships, setChampionships] = useState<ChampionshipEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [rivalryA, setRivalryA] = useState(core.schools[0]?.id ?? '');
  const [rivalryB, setRivalryB] = useState(core.schools[1]?.id ?? '');

  useEffect(() => {
    let alive = true;
    if (!supabase) { setLoading(false); return; }
    void Promise.all([fetchPublishedBrackets(supabase), fetchPublishedChampionships(supabase)])
      .then(([nextBrackets, nextChampionships]) => {
        if (!alive) return;
        setBrackets(nextBrackets);
        setChampionships(nextChampionships);
      })
      .catch((caught) => { if (alive) setError(caught instanceof Error ? caught.message : 'Season records could not load.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  const published = useMemo(() => core.games.filter((game) => game.published).sort((a, b) => a.game_date.localeCompare(b.game_date)), [core.games]);
  const anchor = published[0]?.game_date ?? new Date().toISOString();
  const weeks = useMemo(() => {
    const map = new Map<number, Game[]>();
    for (const game of published) {
      const week = weekOf(game.game_date, anchor);
      map.set(week, [...(map.get(week) ?? []), game]);
    }
    return [...map.entries()].sort((a, b) => a[0] - b[0]);
  }, [published, anchor]);
  const [week, setWeek] = useState(1);

  const schoolName = (schoolId: string) => core.schools.find((school) => school.id === schoolId)?.short_name || core.schools.find((school) => school.id === schoolId)?.name || 'School';
  const rivalryGames = useMemo(() => published.filter((game) =>
    (game.away_team?.school_id === rivalryA && game.home_team?.school_id === rivalryB)
    || (game.away_team?.school_id === rivalryB && game.home_team?.school_id === rivalryA),
  ), [published, rivalryA, rivalryB]);
  const seriesA = rivalryGames.filter((game) => {
    if (game.status !== 'final') return false;
    const aIsHome = game.home_team?.school_id === rivalryA;
    const aScore = aIsHome ? game.home_score : game.away_score;
    const bScore = aIsHome ? game.away_score : game.home_score;
    return (aScore ?? -1) > (bScore ?? -1);
  }).length;
  const seriesB = rivalryGames.filter((game) => {
    if (game.status !== 'final') return false;
    const bIsHome = game.home_team?.school_id === rivalryB;
    const bScore = bIsHome ? game.home_score : game.away_score;
    const aScore = bIsHome ? game.away_score : game.home_score;
    return (bScore ?? -1) > (aScore ?? -1);
  }).length;

  const championshipsBySchool = useMemo(() => {
    const map = new Map<string, ChampionshipEntry[]>();
    for (const entry of championships) {
      map.set(entry.school_id, [...(map.get(entry.school_id) ?? []), entry]);
    }
    return [...map.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [championships]);

  const tabs: Array<{ id: SeasonTab; label: string }> = [
    { id: 'schedule', label: 'Week by week' },
    { id: 'brackets', label: 'Playoff brackets' },
    { id: 'rivalries', label: 'Rivalries' },
    { id: 'wall', label: 'Championship wall' },
  ];

  return (
    <ScrollPage>
      <Pressable accessibilityRole="button" onPress={onBack} style={hubStyles.backLink}>
        <Text style={hubStyles.backText}>‹  BACK</Text>
      </Pressable>
      <Text style={ui.eyebrow}>SOUTHEAST GEORGIA · 2025–26</Text>
      <Text style={ui.screenTitle}>The season, told visually</Text>
      <Text style={ui.screenSubtitle}>Week-by-week schedules, playoff brackets, rivalry histories, and every championship the region has earned — all from verified published records.</Text>

      <View style={hubStyles.tabRow}>
        {tabs.map((item) => (
          <Pressable key={item.id} accessibilityRole="button" accessibilityState={{ selected: tab === item.id }} onPress={() => setTab(item.id)} style={[hubStyles.tabChip, tab === item.id && hubStyles.tabChipActive]}>
            <Text style={[hubStyles.tabText, tab === item.id && hubStyles.tabTextActive]}>{item.label}</Text>
          </Pressable>
        ))}
      </View>

      {error ? <Text style={hubStyles.error}>{error}</Text> : null}

      {tab === 'schedule' ? (
        <View>
          <View style={hubStyles.weekRow}>
            {weeks.map(([weekNumber]) => (
              <Pressable key={weekNumber} accessibilityRole="button" accessibilityState={{ selected: week === weekNumber }} onPress={() => setWeek(weekNumber)} style={[hubStyles.weekChip, week === weekNumber && hubStyles.weekChipActive]}>
                <Text style={[hubStyles.weekText, week === weekNumber && hubStyles.weekTextActive]}>W{weekNumber}</Text>
              </Pressable>
            ))}
          </View>
          {weeks.length ? (
            <View style={hubStyles.weekCard}>
              <Text style={hubStyles.weekTitle}>WEEK {week} · {formatDate(weeks.find(([n]) => n === week)?.[1][0]?.game_date ?? anchor, true)}</Text>
              {(weeks.find(([n]) => n === week)?.[1] ?? []).map((game) => (
                <Pressable key={game.id} accessibilityRole="button" onPress={() => onGame(game.id)} style={hubStyles.gameRow}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={hubStyles.gameTeams}>{teamTitle(game.away_team)} at {teamTitle(game.home_team)}</Text>
                    <Text numberOfLines={1} style={hubStyles.gameMeta}>{game.sport?.name ?? 'Matchup'} · {game.venue ?? 'Venue not listed'}</Text>
                  </View>
                  <Text style={[hubStyles.gameState, isCurrentLiveGame(game) && { color: palette.accent }]}>{gameLine(game)}</Text>
                </Pressable>
              ))}
            </View>
          ) : (
            <EmptyState title="No published fixtures yet" detail="Week-by-week pages fill in as programs publish their schedules." />
          )}
        </View>
      ) : null}

      {tab === 'brackets' ? (
        loading ? <LoadingState label="Loading published brackets…" /> : brackets.length ? brackets.map((bracket) => (
          <View key={bracket.id} style={hubStyles.bracketCard}>
            <View style={hubStyles.bracketHead}>
              <Text style={hubStyles.bracketTitle}>{bracket.title}</Text>
              <Tag tone="success">VERIFIED</Tag>
            </View>
            <Text style={hubStyles.bracketMeta}>{bracket.sport_name} · {bracket.season_name} · Source: {bracket.source_label}</Text>
            {bracket.rounds.map((round, index) => (
              <View key={`${bracket.id}-${index}`} style={hubStyles.round}>
                <Text style={hubStyles.roundName}>{round.name}</Text>
                {round.matchups.map((matchup, matchIndex) => (
                  <View key={`${bracket.id}-${index}-${matchIndex}`} style={hubStyles.matchupRow}>
                    <Text style={[hubStyles.matchupLabel, matchup.winner ? hubStyles.matchupWinner : null]} numberOfLines={1}>{matchup.label}</Text>
                    <Text numberOfLines={1} style={hubStyles.matchupDetail}>{matchup.detail}</Text>
                  </View>
                ))}
              </View>
            ))}
          </View>
        )) : (
          <EmptyState title="No brackets published yet" detail="Playoff brackets appear here once staff verify and publish them from the records desk." />
        )
      ) : null}

      {tab === 'rivalries' ? (
        <View style={hubStyles.rivalryCard}>
          <SectionTitle title="Head-to-head history" />
          <Text style={hubStyles.miniLabel}>SCHOOL ONE</Text>
          <View style={hubStyles.schoolChips}>
            {core.schools.map((school) => (
              <Pressable key={school.id} accessibilityRole="button" accessibilityState={{ selected: rivalryA === school.id }} onPress={() => setRivalryA(school.id)} style={[hubStyles.weekChip, rivalryA === school.id && hubStyles.weekChipActive, rivalryB === school.id && hubStyles.weekChipDisabled]}>
                <Text style={[hubStyles.weekText, rivalryA === school.id && hubStyles.weekTextActive]}>{school.short_name || school.name}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={hubStyles.miniLabel}>SCHOOL TWO</Text>
          <View style={hubStyles.schoolChips}>
            {core.schools.map((school) => (
              <Pressable key={school.id} accessibilityRole="button" accessibilityState={{ selected: rivalryB === school.id }} onPress={() => setRivalryB(school.id)} disabled={school.id === rivalryA} style={[hubStyles.weekChip, rivalryB === school.id && hubStyles.weekChipActive, school.id === rivalryA && hubStyles.weekChipDisabled]}>
                <Text style={[hubStyles.weekText, rivalryB === school.id && hubStyles.weekTextActive]}>{school.short_name || school.name}</Text>
              </Pressable>
            ))}
          </View>
          <View style={hubStyles.seriesRow}>
            <Text style={hubStyles.seriesNumber}>{seriesA}</Text>
            <Text style={hubStyles.seriesLabel}>{schoolName(rivalryA)} wins</Text>
            <Text style={hubStyles.seriesNumber}>{seriesB}</Text>
            <Text style={hubStyles.seriesLabel}>{schoolName(rivalryB)} wins</Text>
          </View>
          {rivalryGames.length ? rivalryGames.map((game) => (
            <Pressable key={game.id} accessibilityRole="button" onPress={() => onGame(game.id)} style={hubStyles.gameRow}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={hubStyles.gameTeams}>{teamTitle(game.away_team)} at {teamTitle(game.home_team)}</Text>
                <Text numberOfLines={1} style={hubStyles.gameMeta}>{game.sport?.name ?? 'Matchup'} · {formatDate(game.game_date)}</Text>
              </View>
              <Text style={[hubStyles.gameState, isCurrentLiveGame(game) && { color: palette.accent }]}>{gameLine(game)}</Text>
            </Pressable>
          )) : (
            <EmptyState title="No published meetings between these schools" detail="Choose two schools that have published head-to-head results in the region." />
          )}
        </View>
      ) : null}

      {tab === 'wall' ? (
        loading ? <LoadingState label="Loading the championship wall…" /> : championshipsBySchool.length ? (
          <View style={hubStyles.wallGrid}>
            {championshipsBySchool.map(([schoolId, entries]) => (
              <View key={schoolId} style={hubStyles.wallCard}>
                <Text numberOfLines={1} style={hubStyles.wallSchool}>{schoolName(schoolId)}</Text>
                <Text style={hubStyles.wallCount}>{entries.length} verified {entries.length === 1 ? 'title' : 'titles'}</Text>
                {entries.map((entry) => (
                  <View key={entry.id} style={hubStyles.wallEntry}>
                    <Text style={hubStyles.wallYear}>{entry.season_label}</Text>
                    <Text style={hubStyles.wallTitle}>{entry.title}</Text>
                    {entry.description ? <Text style={hubStyles.wallCopy} numberOfLines={2}>{entry.description}</Text> : null}
                    <Text style={hubStyles.wallSource}>Source: {entry.source_label}</Text>
                  </View>
                ))}
              </View>
            ))}
          </View>
        ) : (
          <EmptyState title="The wall is waiting" detail="Verified and published championships appear here as school records are confirmed." />
        )
      ) : null}
    </ScrollPage>
  );
}

const card: ViewStyle = { backgroundColor: palette.surface, borderRadius: 20, padding: 16, gap: 8 };
const chip: ViewStyle = { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, borderRadius: 22, backgroundColor: palette.surface };
const divider: ViewStyle = { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#48484A' };
const t = (fontSize: number, color: string = palette.text, fontWeight: TextStyle['fontWeight'] = '400'): TextStyle => ({ fontSize, color, fontWeight });

const hubStyles = StyleSheet.create({
  backLink: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  backText: t(15, palette.accentHot, '600'),
  error: t(13, palette.accentHot),
  tabRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tabChip: chip, tabChipActive: { backgroundColor: palette.text },
  tabText: t(15, palette.silver, '600'), tabTextActive: { color: '#000000' },
  weekRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  weekChip: { ...chip, backgroundColor: palette.surfaceRaised }, weekChipActive: { backgroundColor: palette.text },
  weekChipDisabled: { opacity: 0.45 },
  weekText: t(13, palette.silver, '600'), weekTextActive: { color: '#000000' },
  weekCard: card,
  weekTitle: t(17, palette.text, '600'),
  gameRow: { ...divider, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 60, paddingVertical: 10 },
  gameTeams: t(15, palette.text, '600'),
  gameMeta: { ...t(12, palette.muted), marginTop: 2 },
  gameState: { ...t(13, palette.silver, '600'), fontVariant: ['tabular-nums' as const] },
  bracketCard: { ...card, gap: 12, marginBottom: 12 },
  bracketHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  bracketTitle: { ...t(20, palette.text, '700'), flex: 1 },
  bracketMeta: t(12, palette.muted),
  round: { ...divider, paddingTop: 10, gap: 8 },
  roundName: t(13, palette.muted, '600'),
  matchupRow: { gap: 2 },
  matchupLabel: t(15, palette.text, '600'),
  matchupWinner: { color: palette.green },
  matchupDetail: t(12, palette.muted),
  rivalryCard: card,
  miniLabel: t(12, palette.muted, '600'),
  schoolChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  seriesRow: { ...divider, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingTop: 12 },
  seriesNumber: t(28, palette.text, '800'),
  seriesLabel: { ...t(13, palette.muted), flexShrink: 1, marginRight: 8 },
  wallGrid: { gap: 12 },
  wallCard: card,
  wallSchool: t(20, palette.text, '700'),
  wallCount: t(13, palette.muted, '600'),
  wallEntry: { ...divider, paddingTop: 10, gap: 3 },
  wallYear: t(13, palette.gold, '600'),
  wallTitle: t(15, palette.text, '600'),
  wallCopy: { ...t(13, palette.muted), lineHeight: 18 },
  wallSource: t(11, palette.muted),
});
