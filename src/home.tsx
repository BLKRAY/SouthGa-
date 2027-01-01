import React from 'react';
import { Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { User } from '@supabase/supabase-js';
import { ActionButton, EmptyState, GameCard, LoadingState, ScrollPage, SectionTitle, Tag, formatDate, palette, styles as ui } from './components';
import { LiveBanner, SponsorSlot } from './showcase';
import type { Article, AuthorProfile, Game, School } from './types';
import { currentLiveGames, isCurrentLiveGame } from './lib/live-status';

type Tab = 'home' | 'scores' | 'schools' | 'watch' | 'profile';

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

function StoryRow({ article, author, onPress }: { article: Article; author?: AuthorProfile; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.storyRow, pressed && s.pressed]}>
      <View style={s.storyRowCopy}>
        <View style={s.storyMeta}><Tag tone={article.is_breaking ? 'live' : 'neutral'}>{article.is_breaking ? 'BREAKING' : article.category.toUpperCase()}</Tag><Text style={s.meta}>{formatDate(article.published_at || article.created_at)}</Text></View>
        <Text numberOfLines={2} style={s.storyTitle}>{article.title}</Text>
        <Text numberOfLines={2} style={s.copy}>{article.excerpt || 'Read the full story from the SouthGa+ newsroom.'}</Text>
        <Text style={s.meta}>{article.author_name || author?.display_name || 'SouthGa+ staff'}</Text>
      </View>
      {article.cover_url && /^https?:\/\//i.test(article.cover_url) ? <Image source={{ uri: article.cover_url }} style={s.storyThumb} resizeMode="cover" /> : <View style={s.storyThumbFallback}><Text style={s.storyThumbMark}>SG+</Text></View>}
    </Pressable>
  );
}

export function HomeScreen({ games, schools, user, followedSchoolIds, loading, error, wide, liveNow, newsroomEnabled, onGame, onTab, onOpenPickEm, onOpenSeasonHub, articles, authors, onArticle, onNewsroom }: {
  games: Game[]; schools: School[]; user: User | null; followedSchoolIds: Set<string>; loading: boolean; error: string;
  wide: boolean; liveNow: number; newsroomEnabled: boolean; onGame: (id: string) => void; onTab: (tab: Tab) => void;
  onOpenPickEm: () => void; onOpenSeasonHub: () => void; articles: Article[]; authors: AuthorProfile[];
  onArticle: (slug: string) => void; onNewsroom: () => void;
}) {
  const { width } = useWindowDimensions();
  const desktop = width >= 900;
  const sorted = React.useMemo(() => orderedGames(games, liveNow), [games, liveNow]);
  const liveGames = currentLiveGames(sorted, liveNow);
  const nextGame = sorted.find((game) => game.status === 'scheduled');
  const followedGames = user
    ? sorted.filter((g) => followedSchoolIds.has(g.home_team?.school_id ?? '') || followedSchoolIds.has(g.away_team?.school_id ?? '')).slice(0, 3)
    : [];
  const followed = schools.filter((school) => followedSchoolIds.has(school.id));
  const published = articles.filter((article) => article.status === 'published');
  const breaking = published.find((article) => article.is_breaking);
  const lead = published.find((article) => article.is_featured) ?? published[0];
  const feed = published.filter((article) => article.id !== lead?.id).slice(0, 3);
  const list = (items: Game[]) => (
    <View style={[s.grid, wide && s.gridWide]}>
      {items.map((game) => <GameCard key={game.id} game={game} onPress={() => onGame(game.id)} wide={wide} />)}
    </View>
  );
  const tile = (kicker: string, title: string, copy: string, onPress: () => void) => (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [ui.card, s.tile, pressed && ui.cardPressed]}>
      <Text style={s.tileKicker}>{kicker}</Text>
      <Text style={s.tileTitle}>{title}</Text>
      <Text style={s.copy}>{copy}</Text>
      <Text style={s.tileArrow}>OPEN  →</Text>
    </Pressable>
  );

  return (
    <ScrollPage>
      <View style={[s.hero, desktop && s.heroWide]}>
        <View style={s.heroCopy}>
          <Text style={ui.eyebrow}>SOUTHEAST GEORGIA  /  {new Date().toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'}).toUpperCase()}</Text>
          <Text style={s.heroTitle}>{followed.length ? 'My teams' : 'Game day'}<Text style={s.heroAccent}>.</Text></Text>
          <Text style={s.heroDeck}>{followed.length ? followed.map(school=>school.short_name || school.name).join(' · ') : 'Regional scores, highlights and stories'}</Text>
          <View style={s.heroStats}>
            <View style={s.heroStat}><Text style={s.heroStatNumber}>{liveGames.length}</Text><Text style={s.heroStatLabel}>LIVE NOW</Text></View>
            <View style={s.heroStat}><Text style={s.heroStatNumber}>{schools.length}</Text><Text style={s.heroStatLabel}>SCHOOLS</Text></View>
            <View style={s.heroStat}><Text style={s.heroStatNumber}>{published.length}</Text><Text style={s.heroStatLabel}>{published.length === 1 ? 'STORY' : 'STORIES'}</Text></View>
          </View>
          <View style={s.heroActions}>
            <ActionButton label="Open scoreboard" compact onPress={() => onTab('scores')} />
            <ActionButton label="SouthGa Watch" variant="secondary" compact onPress={() => onTab('watch')} />
          </View>
        </View>
        {lead ? (
          <Pressable accessibilityRole="button" onPress={() => onArticle(lead.slug)} style={({ pressed }) => [s.heroLead, pressed && s.pressed]}>
            {lead.cover_url && /^https?:\/\//i.test(lead.cover_url) ? <Image source={{ uri: lead.cover_url }} style={s.heroLeadImage} resizeMode="cover" /> : <View style={s.heroLeadFallback}><Text style={s.heroLeadKicker}>LEAD STORY</Text><Text style={s.heroLeadMark}>SG+</Text></View>}
            <View style={s.heroLeadCopy}>
              <View style={s.storyMeta}><Tag tone={lead.is_breaking ? 'live' : 'neutral'}>{lead.category.toUpperCase()}</Tag></View>
              <Text numberOfLines={3} style={s.heroLeadTitle}>{lead.title}</Text>
              <Text numberOfLines={2} style={s.copy}>{lead.excerpt || 'Open the lead story from SouthGa+.'}</Text>
            </View>
          </Pressable>
        ) : (
          <View style={s.heroLeadFallback}>
            <Text style={s.heroLeadKicker}>THE REGIONAL SPORTS NETWORK</Text>
            <Text style={s.heroLeadMark}>SG+</Text>
            <Text style={s.heroFallbackTitle}>Newsroom ready</Text>
            <Text style={s.heroFallbackCopy}>Published stories appear here. Staff can open the newsroom to draft, approve, schedule, and publish coverage.</Text>
            {newsroomEnabled ? <ActionButton label="Open newsroom" variant="secondary" compact onPress={onNewsroom} /> : null}
          </View>
        )}
      </View>

      {breaking ? (
        <Pressable accessibilityRole="button" onPress={() => onArticle(breaking.slug)} style={({ pressed }) => [s.breakingBar, pressed && s.pressed]}>
          <View style={s.breakingDot} />
          <Text style={s.breakingLabel}>BREAKING</Text>
          <Text numberOfLines={1} style={s.breakingText}>{breaking.title}</Text>
          <Text style={s.breakingArrow}>→</Text>
        </Pressable>
      ) : null}

      <LiveBanner games={games} onOpen={onGame} />
      {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}

      <View>
        <SectionTitle title={liveGames.length ? 'Live & on the board' : 'On the board'} action="All scores" onAction={() => onTab('scores')} />
        {loading ? <LoadingState label="Loading games…" /> : sorted.length ? list([...followedGames,...sorted.filter(game=>!followedGames.includes(game))].slice(0,4)) : (
          <EmptyState title="No games published yet" detail="Schedules and scores appear here once school staff publish them. The owner can add teams and games from the Control Center." action="Browse schools" onAction={() => onTab('schools')} />
        )}
      </View>

      {nextGame ? (
        <Pressable accessibilityRole="button" onPress={() => onGame(nextGame.id)} style={({ pressed }) => [s.nextGame, pressed && s.pressed]}>
          <View style={s.nextGameTop}><Text style={s.nextGameLabel}>NEXT KICKOFF</Text><Text style={s.meta}>{nextGame.sport?.name || 'Regional matchup'}</Text></View>
          <Text style={s.nextGameTitle}>{nextGame.away_team?.name || 'Away'} at {nextGame.home_team?.name || 'Home'}</Text>
          <Text style={s.meta}>{formatDate(nextGame.game_date)}{nextGame.venue ? ` · ${nextGame.venue}` : ''}</Text>
          <Text style={s.tileArrow}>OPEN MATCHUP CENTER  →</Text>
        </Pressable>
      ) : null}

      {newsroomEnabled ? (
        <View style={s.newsSection}>
          <SectionTitle title="The newsroom" action="All stories" onAction={onNewsroom} />
          {lead ? (
            <View style={[s.newsLayout, desktop && s.newsLayoutWide]}>
              <Pressable accessibilityRole="button" onPress={() => onArticle(lead.slug)} style={({ pressed }) => [s.leadStory, desktop && s.leadStoryWide, pressed && s.pressed]}>
                {lead.cover_url && /^https?:\/\//i.test(lead.cover_url) ? <Image source={{ uri: lead.cover_url }} style={s.leadImage} resizeMode="cover" /> : <View style={s.leadImageFallback}><Text style={s.leadImageMark}>SOUTHGA+ NEWSROOM</Text></View>}
                <View style={s.leadCopy}>
                  <View style={s.storyMeta}><Tag tone={lead.is_breaking ? 'live' : 'neutral'}>{lead.is_breaking ? 'BREAKING' : lead.category.toUpperCase()}</Tag><Text style={s.meta}>{lead.author_name || 'SouthGa+ staff'}</Text></View>
                  <Text style={s.leadTitle}>{lead.title}</Text>
                  <Text numberOfLines={3} style={s.copy}>{lead.excerpt || 'Open the full story.'}</Text>
                </View>
              </Pressable>
              <View style={[s.feed, desktop && s.feedWide]}>{feed.length ? feed.map((article) => <StoryRow key={article.id} article={article} author={authors.find((author) => author.id === article.author_id)} onPress={() => onArticle(article.slug)} />) : <Text style={s.emptyNote}>More coverage will appear here as stories are published.</Text>}</View>
            </View>
          ) : (
            <EmptyState title="No stories published yet" detail="The newsroom is connected and ready for game recaps, features, breaking updates, and interviews." action="Open newsroom" onAction={onNewsroom} />
          )}
        </View>
      ) : null}

      <View style={s.tiles}>
        {tile('PREDICTIONS', 'Fan Pick’em', 'Pick winners before kickoff and track the region leaderboard.', onOpenPickEm)}
        {tile('SEASON', 'Season Hub', 'Schedules, playoff brackets, rivalries, and championships.', onOpenSeasonHub)}
      </View>

      <SponsorSlot placement="home" excludeSchoolIds={[...followedSchoolIds]} />

      <View>
        <SectionTitle title="Your schools" action="Explore" onAction={() => onTab('schools')} />
        {!user ? (
          <View style={[ui.card, s.stack]}>
            <Text style={s.copy}>Sign in to follow schools and see their games and stories first.</Text>
            <ActionButton label="Sign in or create account" variant="secondary" compact onPress={() => onTab('profile')} />
          </View>
        ) : followed.length === 0 ? (
          <EmptyState title="Follow a school" detail="Build your own schedule and results feed from across Southeast Georgia." action="Browse schools" onAction={() => onTab('schools')} />
        ) : followedGames.length ? list(followedGames) : (
          <View style={[ui.card, s.stack]}>
            <Text style={s.tileTitle}>{followed.map((school) => school.short_name || school.name).join(', ')}</Text>
            <Text style={s.copy}>No games have been published for your schools yet. New schedules will appear here automatically.</Text>
          </View>
        )}
      </View>
    </ScrollPage>
  );
}

const s = StyleSheet.create({
  hero: { gap: 16, padding: 20, borderRadius: 26, backgroundColor: palette.surface, borderWidth: 1, borderColor: '#333339', overflow: 'hidden' },
  heroWide: { flexDirection: 'row', alignItems: 'stretch', padding: 24 },
  heroCopy: { flex: 1, minWidth: 0, gap: 12, justifyContent: 'center' },
  heroTitle: { color: palette.text, fontSize: 38, lineHeight: 40, fontWeight: '900', letterSpacing: -1.1 },
  heroAccent: { color: palette.accent },
  heroDeck: { color: palette.silver, fontSize: 15, lineHeight: 22, maxWidth: 560 },
  heroStats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  heroStat: { minWidth: 82, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 13, backgroundColor: palette.surfaceRaised, gap: 2 },
  heroStatNumber: { color: palette.text, fontSize: 20, fontWeight: '900', fontVariant: ['tabular-nums'] },
  heroStatLabel: { color: palette.muted, fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  heroActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  heroLead: { width: '100%', maxWidth: 360, borderRadius: 20, overflow: 'hidden', backgroundColor: '#15151A', borderWidth: 1, borderColor: '#303036' },
  heroLeadImage: { width: '100%', height: 150, backgroundColor: palette.surfaceRaised },
  heroLeadFallback: { flex: 1, minHeight: 200, padding: 20, borderRadius: 20, backgroundColor: '#121217', borderWidth: 1, borderColor: '#303036', alignItems: 'flex-start', justifyContent: 'center', gap: 8 },
  heroLeadKicker: { color: palette.accentHot, fontSize: 10, fontWeight: '900', letterSpacing: 1.8 },
  heroLeadMark: { color: '#34343A', fontSize: 58, fontWeight: '900', letterSpacing: -1 },
  heroFallbackTitle: { color: palette.text, fontSize: 21, fontWeight: '800' },
  heroFallbackCopy: { color: palette.silver, fontSize: 13, lineHeight: 19 },
  heroLeadCopy: { padding: 14, gap: 7 },
  heroLeadTitle: { color: palette.text, fontSize: 20, lineHeight: 24, fontWeight: '800', letterSpacing: -0.3 },
  breakingBar: { flexDirection: 'row', alignItems: 'center', gap: 9, padding: 12, borderRadius: 14, backgroundColor: '#271015', borderWidth: 1, borderColor: '#6A2631' },
  breakingDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: palette.accentHot },
  breakingLabel: { color: palette.accentHot, fontSize: 9, fontWeight: '900', letterSpacing: 1.1 },
  breakingText: { color: palette.text, fontSize: 13, fontWeight: '700', flex: 1 },
  breakingArrow: { color: palette.accentHot, fontSize: 17, fontWeight: '800' },
  grid: { gap: 12 },
  gridWide: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  nextGame: { padding: 16, borderRadius: 20, backgroundColor: '#10131A', borderWidth: 1, borderColor: '#263247', gap: 5 },
  nextGameTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  nextGameLabel: { color: palette.accentHot, fontSize: 9, fontWeight: '900', letterSpacing: 1.4 },
  nextGameTitle: { color: palette.text, fontSize: 19, fontWeight: '800', lineHeight: 24 },
  newsSection: { gap: 12 },
  newsLayout: { gap: 14 },
  newsLayoutWide: { flexDirection: 'row', alignItems: 'flex-start' },
  leadStory: { minWidth: 0, borderRadius: 22, overflow: 'hidden', backgroundColor: palette.surface, borderWidth: 1, borderColor: '#303036' },
  leadStoryWide: { flex: 1 },
  leadImage: { width: '100%', height: 210, backgroundColor: palette.surfaceRaised },
  leadImageFallback: { height: 160, alignItems: 'center', justifyContent: 'center', backgroundColor: '#121217' },
  leadImageMark: { color: '#3A3A42', fontSize: 18, fontWeight: '900', letterSpacing: 2 },
  leadCopy: { padding: 16, gap: 8 },
  leadTitle: { color: palette.text, fontSize: 25, lineHeight: 30, fontWeight: '800', letterSpacing: -0.5 },
  feed: { minWidth: 0, gap: 10 },
  feedWide: { flex: 1 },
  storyRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 13, borderRadius: 18, backgroundColor: palette.surface, borderWidth: 1, borderColor: '#2B2B31' },
  storyRowCopy: { flex: 1, minWidth: 0, gap: 5 },
  storyMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 7 },
  storyTitle: { color: palette.text, fontSize: 16, lineHeight: 21, fontWeight: '700' },
  storyThumb: { width: 82, height: 82, borderRadius: 13, backgroundColor: palette.surfaceRaised },
  storyThumbFallback: { width: 82, height: 82, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#141418' },
  storyThumbMark: { color: '#383840', fontSize: 21, fontWeight: '900', letterSpacing: 1 },
  emptyNote: { color: palette.muted, fontSize: 13, lineHeight: 19 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: { flex: 1, minWidth: 155, gap: 5 },
  tileKicker: { color: palette.accentHot, fontSize: 9, fontWeight: '900', letterSpacing: 1.2 },
  tileTitle: { color: palette.text, fontSize: 18, fontWeight: '800' },
  tileArrow: { color: palette.accentHot, fontSize: 10, fontWeight: '900', letterSpacing: 1, marginTop: 3 },
  stack: { gap: 10 },
  copy: { color: palette.muted, fontSize: 13, lineHeight: 19 },
  meta: { color: palette.muted, fontSize: 12, lineHeight: 17 },
  error: { color: palette.accentHot, fontSize: 13, lineHeight: 18 },
  pressed: { opacity: 0.82, transform: [{ scale: 0.99 }] },
});
