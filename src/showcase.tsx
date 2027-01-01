import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { fonts, palette, teamTitle } from './components';
import { supabase } from './lib/supabase';
import { fetchSponsorSlot, logSponsorEvent } from './lib/extra-data';
import type { SponsorRecord } from './lib/extra-data';
import type { Game } from './types';
import { currentLiveGames, liveUpdateLabel } from './lib/live-status';

const seenImpressions = new Set<string>();

/** Broadcast-style banner pinned above Home and Scores while a game is live. */
export function LiveBanner({ games, onOpen }: { games: Game[]; onOpen: (gameId: string) => void }) {
  const live = currentLiveGames(games).slice(0, 2);
  const pulse = useRef(new Animated.Value(0.45)).current;
  const flash = useRef(new Animated.Value(1)).current;
  const prevScores = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    if (!live.length) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 520, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0.45, duration: 520, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [live.length, pulse]);

  useEffect(() => {
    for (const game of live) {
      const key = `${game.away_score ?? 'x'}-${game.home_score ?? 'x'}`;
      const previous = prevScores.current.get(game.id);
      if (previous && previous !== key) {
        flash.setValue(0.55);
        Animated.timing(flash, { toValue: 1, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
      }
      prevScores.current.set(game.id, key);
    }
  }, [live, flash]);

  if (!live.length) return null;
  return (
    <View style={bannerStyles.stack}>
      {live.map((game) => (
        <Pressable key={game.id} accessibilityRole="button" accessibilityLabel={`Open live game: ${teamTitle(game.away_team)} at ${teamTitle(game.home_team)}`} onPress={() => onOpen(game.id)} style={bannerStyles.banner}>
          <View pointerEvents="none" style={bannerStyles.glow} />
          <View style={bannerStyles.topline}>
            <View style={bannerStyles.liveTag}>
              <Animated.View style={[bannerStyles.liveDot, { opacity: pulse }]} />
              <Text style={bannerStyles.liveText}>LIVE{game.period_label ? ` · ${game.period_label}` : ''}</Text>
            </View>
            <Text numberOfLines={1} style={bannerStyles.venue}>{game.venue ?? 'Regional matchup'}</Text>
          </View>
          <Animated.View style={[bannerStyles.scoreRow, { opacity: flash }]}>
            <View style={bannerStyles.teamBlock}>
              <Text style={bannerStyles.teamName} numberOfLines={1}>{teamTitle(game.away_team)}</Text>
              <Text style={bannerStyles.score}>{game.away_score ?? '—'}</Text>
            </View>
            <Text style={bannerStyles.separator}>@</Text>
            <View style={bannerStyles.teamBlock}>
              <Text style={bannerStyles.teamName} numberOfLines={1}>{teamTitle(game.home_team)}</Text>
              <Text style={bannerStyles.score}>{game.home_score ?? '—'}</Text>
            </View>
          </Animated.View>
          <Text style={bannerStyles.sport}>{game.sport?.name ?? 'Regional athletics'} · {game.source === 'manual' ? 'Manual score' : game.source === 'verified_live' ? 'Verified update' : game.provider_name || 'Score update'} · {liveUpdateLabel(game.updated_at!)}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Community sponsor slot with impression and click logging. */
export function SponsorSlot({
  placement,
  excludeSchoolIds = [],
  schoolContext = null,
}: {
  placement: SponsorRecord['placement'];
  excludeSchoolIds?: string[];
  schoolContext?: string | null;
}) {
  const [sponsor, setSponsor] = useState<SponsorRecord | null>(null);
  const excludeKey = JSON.stringify(excludeSchoolIds);

  const load = useCallback(async () => {
    if (!supabase) return;
    try {
      const slot = await fetchSponsorSlot(supabase, placement, JSON.parse(excludeKey) as string[]);
      setSponsor(slot);
      if (slot && !seenImpressions.has(`${placement}:${slot.id}`)) {
        seenImpressions.add(`${placement}:${slot.id}`);
        void logSponsorEvent(supabase, slot.id, 'impression', schoolContext);
      }
    } catch {
      // A missing sponsor must never break the page.
    }
  }, [placement, schoolContext, excludeKey]);

  useEffect(() => { void load(); }, [load]);

  if (!sponsor) return null;
  const openLink = () => {
    if (supabase) void logSponsorEvent(supabase, sponsor.id, 'click', schoolContext);
    if (!sponsor.link_url) return;
    if (Platform.OS === 'web' && typeof window !== 'undefined') window.open(sponsor.link_url, '_blank', 'noopener');
    else void Linking.openURL(sponsor.link_url).catch(() => undefined);
  };
  const content = (
    <View style={bannerStyles.sponsorCard}>
      <Text style={bannerStyles.sponsorEyebrow}>COMMUNITY SPOTLIGHT</Text>
      <View style={bannerStyles.sponsorRow}>
        {sponsor.logo_url ? <Image source={{ uri: sponsor.logo_url }} style={bannerStyles.sponsorLogo} /> : null}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={bannerStyles.sponsorName}>{sponsor.name}</Text>
          {sponsor.tagline ? <Text numberOfLines={2} style={bannerStyles.sponsorTagline}>{sponsor.tagline}</Text> : null}
        </View>
        {sponsor.link_url ? <Text style={bannerStyles.sponsorArrow}>↗</Text> : null}
      </View>
      <Text style={bannerStyles.sponsorNote}>Community support for Southeast Georgia athletics · not affiliated with any score</Text>
    </View>
  );
  return <Pressable accessibilityRole="button" onPress={openLink}>{content}</Pressable>;
}

export const liveStyles = StyleSheet.create({
  stack: { gap: 12 },
  banner: { overflow: 'hidden', borderRadius: 20, borderWidth: 1, borderColor: palette.accentBorder, backgroundColor: palette.surface, padding: 16, gap: 12 },
  glow: { display: 'none' },
  topline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  liveTag: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 99, backgroundColor: palette.accentSoft },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: palette.accent },
  liveText: { color: palette.accentHot, fontSize: 12, fontWeight: '700' },
  venue: { color: palette.muted, fontSize: 13, flexShrink: 1 },
  scoreRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  teamBlock: { flex: 1, minWidth: 0, gap: 2 },
  teamName: { color: palette.text, fontSize: 15, fontWeight: '600' },
  score: { color: palette.text, fontSize: 40, fontWeight: '800', fontVariant: ['tabular-nums'] },
  separator: { color: palette.muted, fontSize: 15 },
  sport: { color: palette.muted, fontSize: 12, lineHeight: 16 },
});

export const sponsorStyles = StyleSheet.create({
  card: { borderRadius: 20, backgroundColor: palette.surface, padding: 14, gap: 8 },
  eyebrow: { color: palette.muted, fontSize: 11, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logo: { width: 44, height: 44, borderRadius: 10, backgroundColor: palette.surfaceRaised, resizeMode: 'contain' },
  name: { color: palette.text, fontSize: 15, fontWeight: '600' },
  tagline: { color: palette.muted, fontSize: 13, marginTop: 2, lineHeight: 18 },
  arrow: { color: palette.muted, fontSize: 17 },
  note: { color: palette.muted, fontSize: 11, lineHeight: 15 },
});

const bannerStyles = StyleSheet.create({
  stack: { gap: 10 },
  banner: { position: 'relative', overflow: 'hidden', borderRadius: 20, borderWidth: 1, borderColor: '#87323D', backgroundColor: '#12080C', padding: 18, gap: 12 },
  glow: { position: 'absolute', width: 320, height: 320, borderRadius: 160, backgroundColor: '#FF465526', top: -190, right: -110 },
  topline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  liveTag: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 99, backgroundColor: '#2B1118', borderWidth: 1, borderColor: '#5C2A35' },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: palette.accent },
  liveText: { color: '#FFD7DA', fontSize: 9, fontWeight: '900', letterSpacing: 1.4, fontFamily: fonts.mono },
  venue: { color: '#8493AA', fontSize: 9, fontWeight: '800', letterSpacing: 1, flexShrink: 1, fontFamily: fonts.mono },
  scoreRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  teamBlock: { flex: 1, minWidth: 0, gap: 4 },
  teamName: { color: palette.text, fontSize: 13, fontWeight: '800', fontFamily: fonts.body },
  score: { color: palette.text, fontSize: 40, fontWeight: '900', fontVariant: ['tabular-nums'], fontFamily: fonts.display },
  separator: { color: '#66768D', fontSize: 16, fontWeight: '900' },
  sport: { color: '#7F8FA6', fontSize: 8, letterSpacing: 0.8, fontFamily: fonts.mono },
  sponsorCard: { borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: '#2A3850', backgroundColor: '#080D16', padding: 13, gap: 8 },
  sponsorEyebrow: { color: '#66768D', fontSize: 7, fontWeight: '900', letterSpacing: 1.6, fontFamily: fonts.mono },
  sponsorRow: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  sponsorLogo: { width: 40, height: 40, borderRadius: 10, backgroundColor: '#121B29' },
  sponsorName: { color: palette.text, fontSize: 13, fontWeight: '800', fontFamily: fonts.body },
  sponsorTagline: { color: palette.muted, fontSize: 10, marginTop: 2, lineHeight: 15, fontFamily: fonts.body },
  sponsorArrow: { color: palette.silver, fontSize: 15, fontWeight: '700' },
  sponsorNote: { color: '#5E6E85', fontSize: 7, letterSpacing: 0.6, fontFamily: fonts.mono },
});

