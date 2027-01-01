import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { User } from '@supabase/supabase-js';
import { EmptyState, LoadingState, ScrollPage, palette, SectionTitle, Tag, teamTitle } from './components';
import { Alert } from './lib/confirm';
import { supabase } from './lib/supabase';
import { fetchConsensus, fetchMyPick, fetchPickLeaderboard, saveFanPick } from './lib/extra-data';
import type { FanPick, LeaderboardRow, PickConsensusRow } from './lib/extra-data';
import type { Game } from './types';

export function PickBar({ game, user, onSignIn }: { game: Game; user: User | null; onSignIn: () => void }) {
  const [consensus, setConsensus] = useState<PickConsensusRow[]>([]);
  const [myPick, setMyPick] = useState<FanPick | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    if (!supabase) return;
    try {
      const rows = await fetchConsensus(supabase, game.id);
      setConsensus(rows);
      if (user && game.status === 'scheduled' && game.game_date > new Date().toISOString()) {
        setMyPick(await fetchMyPick(supabase, game.id, user.id));
      } else {
        setMyPick(null);
      }
      setMessage('');
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : 'Fan picks could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [game.id, game.status, game.game_date, user]);

  useEffect(() => { void load(); }, [load]);

  const open = game.status === 'scheduled' && game.game_date > new Date().toISOString();
  const totalPicks = consensus.reduce((sum, row) => sum + row.pick_count, 0);
  const homeCount = consensus.find((row) => row.picked_team_id === game.home_team_id)?.pick_count ?? 0;
  const awayCount = consensus.find((row) => row.picked_team_id === game.away_team_id)?.pick_count ?? 0;
  const homePct = totalPicks ? Math.round((homeCount / totalPicks) * 100) : 0;

  const pick = (teamId: string) => {
    if (!supabase) return;
    if (!user) { onSignIn(); return; }
    const client = supabase;
    Alert.alert('Save your pick?', `You are picking ${teamTitle(game.home_team_id === teamId ? game.home_team : game.away_team)} to win. Picks lock when the game starts.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Lock in pick',
        onPress: () => {
          if (busy) return;
          setBusy(true);
          void saveFanPick(client, game.id, teamId)
            .then(() => load())
            .catch((caught) => setMessage(caught instanceof Error ? caught.message : 'Your pick could not be saved.'))
            .finally(() => setBusy(false));
        },
      },
    ]);
  };

  if (game.status !== 'scheduled') return null;

  return (
    <View style={pickemStyles.card}>
      <View style={pickemStyles.titleRow}>
        <Text style={pickemStyles.title}>FAN PICK'EM</Text>
        {open ? <Tag tone="warning">OPEN UNTIL KICKOFF</Tag> : <Tag>PICKS LOCKED</Tag>}
      </View>
      <Text style={pickemStyles.copy}>
        {open
          ? 'Pick the winner before kickoff. Picks lock at game time and are graded automatically from the verified final score.'
          : 'Picks for this game are locked. Results grade automatically once the verified final score publishes.'}
      </Text>
      {message ? <Text style={pickemStyles.error}>{message}</Text> : null}
      {loading ? <LoadingState label="Loading region picks…" /> : (
        <>
          <View style={pickemStyles.barTrack}>
            <View style={[pickemStyles.barAway, { flex: Math.max(awayCount, 0.0001) }]} />
            <View style={[pickemStyles.barHome, { flex: Math.max(homeCount, 0.0001) }]} />
          </View>
          {totalPicks ? (
            <Text style={pickemStyles.consensusText}>
              THE REGION PICKED · {teamTitle(game.away_team)} {100 - homePct}% · {teamTitle(game.home_team)} {homePct}%
            </Text>
          ) : (
            <Text style={pickemStyles.consensusText}>No picks yet — be the first fan on the board.</Text>
          )}
          <View style={pickemStyles.pickRow}>
            {[game.away_team, game.home_team].map((team) => {
              const teamId = team === game.away_team ? game.away_team_id : game.home_team_id;
              const selected = myPick?.picked_team_id === teamId;
              return (
                <Pressable
                  key={teamId}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  disabled={!open || busy}
                  onPress={() => pick(teamId)}
                  style={[pickemStyles.pickButton, selected && pickemStyles.pickButtonSelected, (!open || busy) && pickemStyles.pickButtonDisabled]}
                >
                  <Text numberOfLines={1} style={[pickemStyles.pickText, selected && pickemStyles.pickTextSelected]}>
                    {selected ? 'YOUR PICK · ' : open ? 'PICK · ' : ''}{teamTitle(team)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {!user ? <Text style={pickemStyles.signInNote}>Sign in to lock in your pick. Free to play, no stakes — just bragging rights.</Text> : null}
        </>
      )}
    </View>
  );
}

export function PickEmScreen({ user, onBack, onSignIn }: { user: User | null; onBack: () => void; onSignIn: () => void }) {
  const [rows, setRows] = useState<LeaderboardRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    if (!supabase) { setLoading(false); return; }
    void fetchPickLeaderboard(supabase)
      .then((data) => { if (alive) setRows(data); })
      .catch((caught) => { if (alive) setError(caught instanceof Error ? caught.message : 'Leaderboard could not load.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [user?.id]);

  return (
    <ScrollPage>
      <Pressable accessibilityRole="button" onPress={onBack} style={pickemStyles.backLink}>
        <Text style={pickemStyles.backText}>‹  BACK</Text>
      </Pressable>
      <View>
        <Text style={pickemStyles.eyebrow}>SOUTHGA+ PICK'EM</Text>
        <Text style={pickemStyles.pageTitle}>Region leaderboard</Text>
        <Text style={pickemStyles.subtitle}>
          Free to play. Pick each game's winner before kickoff, then watch the verified final grade your pick. Streaks, weekly bragging rights, and zero stakes.
        </Text>
      </View>
      {!user ? (
        <Pressable accessibilityRole="button" onPress={onSignIn} style={pickemStyles.joinCard}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={pickemStyles.joinTitle}>Join the board</Text>
            <Text style={pickemStyles.joinCopy}>Sign in to start picking — your record appears here with the region's best fans.</Text>
          </View>
          <Text style={pickemStyles.joinArrow}>→</Text>
        </Pressable>
      ) : null}
      {loading ? <LoadingState label="Loading the leaderboard…" /> : error ? <Text style={pickemStyles.error}>{error}</Text> : rows.length ? (
        <View style={pickemStyles.board}>
          {rows.map((row) => (
            <View key={`${row.rank_position}-${row.fan_name}`} style={pickemStyles.boardRow}>
              <Text style={[pickemStyles.rank, row.rank_position <= 3 && pickemStyles.rankTop]}>{row.rank_position}</Text>
              <View style={pickemStyles.fanBlock}>
                <Text numberOfLines={1} style={pickemStyles.fanName}>{row.fan_name}</Text>
                <Text style={pickemStyles.fanMeta}>{row.streak > 1 ? `${row.streak}-pick streak` : `${row.correct} of ${row.graded} graded picks correct`}</Text>
              </View>
              <View style={pickemStyles.recordBlock}>
                <Text style={pickemStyles.record}>{row.correct}/{row.graded}</Text>
                <Text style={pickemStyles.recordPct}>{row.graded ? Math.round((row.correct / row.graded) * 100) : 0}%</Text>
              </View>
            </View>
          ))}
        </View>
      ) : (
        <EmptyState
          title="No graded picks yet"
          detail="The leaderboard fills in as the first verified finals publish. Make a pick from any scheduled game's matchup page."
        />
      )}
      <View style={pickemStyles.rulesCard}>
        <SectionTitle title="How grading works" />
        <Text style={pickemStyles.copy}>Picks lock when a game starts. When the verified final score publishes, the database grades every pick automatically — fans can never change a result. Ties count as a miss for both sides.</Text>
      </View>
    </ScrollPage>
  );
}

const pickemStyles = StyleSheet.create({
  card: { backgroundColor: palette.surface, borderRadius: 20, padding: 16, gap: 12 },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { color: palette.text, fontSize: 17, fontWeight: '600' },
  copy: { color: palette.muted, fontSize: 13, lineHeight: 18 },
  error: { color: palette.accentHot, fontSize: 13 },
  barTrack: { flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: palette.surfaceRaised, gap: 2 },
  barAway: { backgroundColor: palette.blue, borderRadius: 4 },
  barHome: { backgroundColor: palette.accent, borderRadius: 4 },
  consensusText: { color: palette.silver, fontSize: 12, lineHeight: 17 },
  pickRow: { flexDirection: 'row', gap: 8 },
  pickButton: { flex: 1, minWidth: 0, minHeight: 52, borderRadius: 14, borderWidth: 1, borderColor: 'transparent', backgroundColor: palette.surfaceRaised, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  pickButtonSelected: { backgroundColor: palette.accentSoft, borderColor: palette.accent },
  pickButtonDisabled: { opacity: 0.6 },
  pickText: { color: palette.text, fontSize: 15, fontWeight: '600', textAlign: 'center' },
  pickTextSelected: { color: '#FFC7C3' },
  signInNote: { color: palette.muted, fontSize: 12, lineHeight: 17 },
  backLink: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  backText: { color: palette.accentHot, fontSize: 15, fontWeight: '600' },
  eyebrow: { color: palette.muted, fontSize: 13, fontWeight: '600' },
  pageTitle: { color: palette.text, fontSize: 30, fontWeight: '800', letterSpacing: -0.4, lineHeight: 36, marginTop: 2 },
  subtitle: { color: palette.muted, fontSize: 15, lineHeight: 21, marginTop: 6 },
  joinCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 20, backgroundColor: palette.surface },
  joinTitle: { color: palette.text, fontSize: 17, fontWeight: '600' },
  joinCopy: { color: palette.muted, fontSize: 13, lineHeight: 18, marginTop: 2 },
  joinArrow: { color: palette.accentHot, fontSize: 20 },
  board: { backgroundColor: palette.surface, borderRadius: 20, overflow: 'hidden' },
  boardRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#48484A' },
  rank: { color: palette.muted, fontSize: 17, fontWeight: '700', width: 32 },
  rankTop: { color: palette.gold },
  fanBlock: { flex: 1, minWidth: 0 },
  fanName: { color: palette.text, fontSize: 17, fontWeight: '600' },
  fanMeta: { color: palette.muted, fontSize: 12, marginTop: 2 },
  recordBlock: { alignItems: 'flex-end' },
  record: { color: palette.text, fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
  recordPct: { color: palette.muted, fontSize: 12, marginTop: 2 },
  rulesCard: { backgroundColor: palette.surface, borderRadius: 20, padding: 16, gap: 8 },
});
