import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import type { User } from '@supabase/supabase-js';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import {
  ActionButton,
  EmptyState,
  Field,
  GameCard,
  LoadingState,
  ScrollPage,
  SectionTitle,
  Tag,
  TeamMark,
  formatDate,
  fonts,
  palette,
  safeColor,
  styles as ui,
  teamTitle,
} from './src/components';
import {
  fetchAffinities,
  fetchAthleticsData,
  fetchGamePeriods,
  fetchProfile,
  recordVideoOpen,
  saveManualScore,
  toggleFavorite,
  toggleSchoolFollow,
} from './src/lib/data';
import { fetchCoreDataWithOfflineFallback, fetchEditorialDataWithOfflineFallback, fetchGamePeriodsWithOfflineFallback } from './src/lib/offline-data';
import { currentLiveGames, LIVE_SCORE_STALE_AFTER_MS, liveUpdateLabel } from './src/lib/live-status';
import type { CacheSource } from './src/lib/offline-cache';
import { unregisterPushDevice } from './src/lib/alerts';
import {
  fetchInAppNotifications,
  showBrowserAlert,
  unregisterBrowserAlertDevice,
} from './src/lib/browser-alerts';
import type { InAppNotification } from './src/lib/browser-alerts';
import { demoAthletics, demoCore, demoEditorial, demoMode, demoPeriods, demoShowAuth } from './src/lib/demo-data';
import { Alert, ConfirmHost } from './src/lib/confirm';
import { authRedirectUrl, setAuthRefreshActive, subscribeToAppState, supabase, supabaseConfigured } from './src/lib/supabase';
import { fetchOwnStaffRequests, fetchPlatformModules, requestStaffAccess } from './src/lib/owner';
import { OwnerControlCenter } from './src/owner-control-center';
import { OwnerHQGate } from './src/owner-login';
import type { AthleticsData, EditorialData, CoreData } from './src/lib/data';
import type { Article, AuthorProfile, EditorialStatus, Game, GamePeriodScore, GameStatus, Profile, School, Sport, Team, Video, VideoRightsStatus, VideoVisibility } from './src/types';
import { RegionalHistoryCommunityScreen } from './src/history-community';
import { AlertCenter } from './src/alert-center';
import { EditorialAIScreen } from './src/editorial-ai';
import { Header, TabBar, type Tab } from './src/nav';
import { HomeScreen } from './src/home';
import { ScoresScreen } from './src/scores';
import { PickBar, PickEmScreen } from './src/pickem';
import { UniversalSearchScreen } from './src/search-screen';
import { OnboardingScreen } from './src/onboarding';
import { SeasonHubScreen } from './src/season-hub';
import { LiveBanner, SponsorSlot } from './src/showcase';
import { NewsroomScreen, ArticleScreen, AuthorScreen, WatchScreen, VideoScreen } from './src/editorial-screens';
import { AthleticsScreen } from './src/athletics-screens';
import { playableUrl, clipBase } from './src/watch-clips';
import Constants from 'expo-constants';

const AUTH_REDIRECT = authRedirectUrl;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

type Route =
  | { kind: 'tab'; tab: Tab }
  | { kind: 'game'; gameId: string }
  | { kind: 'score'; gameId: string }
  | { kind: 'newsroom'; editSlug?: string }
  | { kind: 'athletics'; target?: AthleticsTarget }
  | { kind: 'community'; schoolId?: string }
  | { kind: 'article'; slug: string }
  | { kind: 'author'; slug: string }
  | { kind: 'video'; slug: string }
  | { kind: 'alerts' }
  | { kind: 'editorial-ai'; returnTo: 'newsroom' | 'owner' }
  | { kind: 'owner' }
  | { kind: 'search' }
  | { kind: 'pickem' }
  | { kind: 'season' }
  | { kind: 'onboarding' };
type OfflineFreshness = { source: CacheSource; cachedAt: string };
type AuthMode = 'signin' | 'signup' | 'reset' | 'newpassword';
type StatusFilter = 'all' | 'live' | 'scheduled' | 'final';
type DirectoryView = 'schools' | 'teams' | 'sports';
type AthleticsTarget = { section: 'athletes' | 'standings' | 'rankings' | 'records'; recordId: string };

/** Content links survive preview redirects that drop `?query`, so read `#hash` params too. */
function webQueryParams(): URLSearchParams {
  const combined = new URLSearchParams();
  if (Platform.OS !== 'web' || typeof window === 'undefined') return combined;
  for (const [key, value] of new URLSearchParams(window.location.search)) combined.set(key, value);
  const hash = window.location.hash.replace(/^#/, '');
  if (hash) {
    for (const [key, value] of new URLSearchParams(hash)) combined.set(key, value);
  }
  return combined;
}

const emptyData = { schools: [], sports: [], seasons: [], teams: [], games: [] };
const emptyEditorialData: EditorialData = { articles: [], authors: [], videos: [], watchHistory: [] };

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error !== null && 'message' in error) {
    return String((error as { message: unknown }).message);
  }
  return 'Something went wrong. Please try again.';
}

function freshnessLabel(name: string, freshness: OfflineFreshness): string {
  const elapsed = Date.now() - new Date(freshness.cachedAt).getTime();
  const age = !Number.isFinite(elapsed) || elapsed < 60_000
    ? 'just now'
    : elapsed < 3_600_000
      ? `${Math.floor(elapsed / 60_000)} min ago`
      : elapsed < 86_400_000
        ? `${Math.floor(elapsed / 3_600_000)} hr ago`
        : `${Math.floor(elapsed / 86_400_000)} days ago`;
  const source = freshness.source === 'device' ? 'Saved on this device' : 'From SouthGa+';
  return `${name} · ${source} · ${freshness.source === 'device' ? 'Last updated' : 'Updated'} ${age}`;
}

function compactFreshnessLabel(name: string, freshness: OfflineFreshness): string {
  const tail = freshnessLabel(name, freshness).split('·').pop() ?? '';
  return `${name.toUpperCase()} · ${(freshness.source === 'device' ? 'OFFLINE COPY · ' : '') + tail.trim().toUpperCase()}`;
}

function pushDeliveryStatusText(): string {
  if (Platform.OS === 'web') {
    return 'Browser alerts are active on this device. The iOS and Android app delivers native push once its build includes an Expo EAS project ID.';
  }
  const config = Constants.expoConfig as { extra?: { eas?: { projectId?: string } } } | undefined;
  const projectId = config?.extra?.eas?.projectId;
  return projectId
    ? 'Native push delivery is configured for this build. Alerts arrive on this device when they are enabled in alerts & offline.'
    : 'Native push delivery is not configured for this build yet: add an Expo EAS project ID under app.json → extra.eas.projectId. Alerts still arrive in-app and in the alert center.';
}

function roleLabel(role?: string | null): string {
  switch (role) {
    case 'owner': return 'OWNER';
    case 'admin': return 'ADMIN';
    case 'editor': return 'EDITOR';
    case 'school_admin': return 'SCHOOL ADMIN';
    case 'contributor': return 'CONTRIBUTOR';
    case 'moderator': return 'MODERATOR';
    default: return 'PUBLIC USER';
  }
}

function canEnterScores(profile: Profile | null): boolean {
  return profile?.role === 'owner' || profile?.role === 'admin' || profile?.role === 'editor';
}

function isFootballOrBasketball(game: Game): boolean {
  const slug = game.sport?.slug ?? '';
  return slug === 'football' || slug === 'basketball';
}

function orderedGames(games: Game[]): Game[] {
  const rank = (status: GameStatus) => (status === 'live' ? 0 : status === 'scheduled' ? 1 : status === 'final' ? 2 : 3);
  return [...games].sort((left, right) => {
    const rankDifference = rank(left.status) - rank(right.status);
    if (rankDifference !== 0) return rankDifference;
    const leftTime = new Date(left.game_date).getTime();
    const rightTime = new Date(right.game_date).getTime();
    return left.status === 'final' ? rightTime - leftTime : leftTime - rightTime;
  });
}

function matchText(value: string | null | undefined, query: string): boolean {
  return (value ?? '').toLocaleLowerCase().includes(query.toLocaleLowerCase());
}

function SchoolMark({ school }: { school: School }) {
  const letters = (school.short_name || school.name)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
  const color = safeColor(school.primary_color, palette.silver);
  return (
    <View style={[screenStyles.schoolMark, { backgroundColor: `${color}18`, borderColor: `${color}88` }]}>
      <Text style={[screenStyles.schoolMarkText, { color }]}>{letters}</Text>
    </View>
  );
}

function Feedback({ text, onDismiss }: { text: string; onDismiss?: () => void }) {
  if (!text) return null;
  return (
    <View style={screenStyles.feedback}>
      <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={screenStyles.feedbackText}>{text}</Text>
      {onDismiss ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`Dismiss message: ${text}`} onPress={onDismiss} hitSlop={8}>
          <Text style={screenStyles.feedbackClose}>×</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function BootSplash({ onFinish }: { onFinish?: () => void }) {
  const [visible, setVisible] = useState(() => {
    // The animated boot sequence plays once per browser session; repeat visits
    // open straight into the app so navigation feels immediate.
    if (Platform.OS === 'web' && typeof sessionStorage !== 'undefined') {
      try {
        if (sessionStorage.getItem('southgaplus.booted') === '1') return false;
      } catch { /* storage unavailable */ }
    }
    return true;
  });
  const [stage, setStage] = useState('TUNING IN TO THE REGION');
  const onFinishRef = useRef(onFinish);
  const opacity = useRef(new Animated.Value(1)).current;
  const lift = useRef(new Animated.Value(0)).current;
  const emblemScale = useRef(new Animated.Value(0.72)).current;
  const emblemOpacity = useRef(new Animated.Value(0)).current;
  const progress = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0.55)).current;

  useEffect(() => {
    onFinishRef.current = onFinish;
  }, [onFinish]);

  useEffect(() => {
    let alive = true;
    if (Platform.OS === 'web' && typeof sessionStorage !== 'undefined') {
      try { sessionStorage.setItem('southgaplus.booted', '1'); } catch { /* storage unavailable */ }
    }
    Animated.parallel([
      Animated.spring(emblemScale, { toValue: 1, speed: 10, bounciness: 7, useNativeDriver: true }),
      Animated.timing(emblemOpacity, { toValue: 1, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(progress, { toValue: 1, duration: 450, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
    ]).start();
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 520, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.45, duration: 520, useNativeDriver: true }),
      ]),
    );
    pulseLoop.start();
    const fallback = setTimeout(() => setVisible(false), 950);
    const stageOne = setTimeout(() => { if (alive) setStage('LOADING SOUTHEAST GEORGIA'); }, 180);
    const stageTwo = setTimeout(() => { if (alive) setStage('READY FOR GAME DAY'); }, 1050);
    const timer = setTimeout(() => {
      Animated.parallel([
        Animated.timing(opacity, { toValue: 0, duration: 380, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
        Animated.timing(lift, { toValue: -14, duration: 380, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
      ]).start(({ finished }) => {
        if (finished && alive) {
          pulseLoop.stop();
          setVisible(false);
          onFinishRef.current?.();
        }
      });
    }, 460);
    return () => {
      clearTimeout(fallback);
      alive = false;
      pulseLoop.stop();
      clearTimeout(stageOne);
      clearTimeout(stageTwo);
      clearTimeout(timer);
    };
  }, [emblemOpacity, emblemScale, lift, opacity, progress, pulse]);

  useEffect(() => {
    if (!visible) onFinishRef.current?.();
  }, [visible]);

  if (!visible) return null;
  return (
    <Animated.View pointerEvents="auto" style={[screenStyles.bootSplash, { opacity }]}>
      <View pointerEvents="none" style={screenStyles.bootGrid}>
        <View style={screenStyles.bootGridLine} /><View style={screenStyles.bootGridLine} /><View style={screenStyles.bootGridLine} />
      </View>
      <View pointerEvents="none" style={screenStyles.bootGlowOne} />
      <View pointerEvents="none" style={screenStyles.bootGlowTwo} />
      <View style={screenStyles.bootCornerTop}><View style={screenStyles.bootDot} /><Text style={screenStyles.bootCornerText}>SOUTHGA+ BROADCAST SYSTEM</Text></View>
      <View style={screenStyles.bootCornerBottom}><Text style={screenStyles.bootCornerText}>SOUTHEAST GEORGIA / ALWAYS ON</Text><View style={screenStyles.bootDot} /></View>

      <Animated.View style={[screenStyles.bootContent, { opacity: emblemOpacity, transform: [{ translateY: lift }, { scale: emblemScale }] }]}>
        <View style={screenStyles.bootEmblemWrap}>
          <Animated.View style={[screenStyles.bootEmblemHalo, { opacity: pulse }]} />
          <View style={screenStyles.bootEmblem}>
            <View style={screenStyles.bootEmblemCornerTop} />
            <View style={screenStyles.bootEmblemCornerBottom} />
            <View style={screenStyles.bootMarkLetters}>
              <Text style={screenStyles.bootMarkText}>SG</Text>
              <Text style={screenStyles.bootMarkPlus}>+</Text>
            </View>
          </View>
        </View>
        <Text style={screenStyles.bootWordmark}>SOUTHGA<Text style={screenStyles.bootWordmarkPlus}>+</Text></Text>
        <Text style={screenStyles.bootRegion}>SOUTHEAST GEORGIA</Text>
        <Text style={screenStyles.bootTagline}>EVERY SCHOOL. EVERY SPORT. EVERY STORY.</Text>
        <View style={screenStyles.bootProgressTrack}>
          <Animated.View style={[screenStyles.bootProgressFill, { width: progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }]} />
        </View>
        <View style={screenStyles.bootStageRow}>
          <View style={screenStyles.bootStageDot} />
          <Text style={screenStyles.bootStage}>{stage}</Text>
        </View>
      </Animated.View>
    </Animated.View>
  );
}

function ScreenHeading({ eyebrow, title, detail }: { eyebrow: string; title: string; detail?: string }) {
  return (
    <View>
      <View style={screenStyles.headingBar} />
      <Text style={ui.eyebrow}>{eyebrow}</Text>
      <Text style={ui.screenTitle}>{title}</Text>
      {detail ? <Text style={ui.screenSubtitle}>{detail}</Text> : null}
    </View>
  );
}

function DisabledModuleScreen({ name, onBack }: { name: string; onBack: () => void }) {
  return (
    <ScrollPage>
      <ActionButton label="Back" variant="quiet" compact onPress={onBack} />
      <EmptyState title={`${name} is temporarily unavailable`} detail="The designated owner has disabled this module. Other SouthGa+ areas remain available." action="Return" onAction={onBack} />
    </ScrollPage>
  );
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: active }} onPress={onPress} style={[screenStyles.chip, active && screenStyles.chipActive]}>
      <Text style={[screenStyles.chipText, active && screenStyles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

function DirectoryScreen({
  schools,
  teams,
  sports,
  followedSchools,
  followedTeams,
  followedSports,
  user,
  wide,
  onToggleSchool,
  onToggleTeam,
  onToggleSport,
  onSignIn,
  onAthletics,
  onCommunity,
  athleticsEnabled,
  communityEnabled,
}: {
  schools: School[];
  teams: Team[];
  sports: Sport[];
  followedSchools: Set<string>;
  followedTeams: Set<string>;
  followedSports: Set<string>;
  user: User | null;
  wide: boolean;
  onToggleSchool: (school: School) => void;
  onToggleTeam: (team: Team) => void;
  onToggleSport: (sport: Sport) => void;
  onSignIn: () => void;
  onAthletics: () => void;
  onCommunity: (schoolId?: string) => void;
  athleticsEnabled: boolean;
  communityEnabled: boolean;
}) {
  const [view, setView] = useState<DirectoryView>('schools');
  const [query, setQuery] = useState('');
  const [level, setLevel] = useState<'all' | 'high' | 'middle'>('all');
  const filteredSchools = schools.filter((school) => {
    if (level !== 'all' && school.level !== level) return false;
    return [school.name, school.short_name, school.city].some((value) => matchText(value, query.trim()));
  });
  const filteredTeams = teams.filter((team) =>
    [team.name, team.school?.name, team.school?.short_name, team.sport?.name, team.season?.name, team.level].some((value) => matchText(value, query.trim())),
  );
  const filteredSports = sports.filter((sport) => [sport.name, sport.slug].some((value) => matchText(value, query.trim())));

  return (
    <ScrollPage>
      <ScreenHeading eyebrow="SOUTHEAST GEORGIA" title="Schools" detail={`${filteredSchools.length} schools · ${filteredTeams.length} teams · ${filteredSports.length} sports`} />
      <ActionButton label={communityEnabled ? 'Open regional history & fan community' : 'Community module temporarily unavailable'} disabled={!communityEnabled} onPress={() => onCommunity()} />
      <ActionButton label={athleticsEnabled ? 'Open athletes, standings & records' : 'Athletics module temporarily unavailable'} variant="secondary" disabled={!athleticsEnabled} onPress={onAthletics} />
      <Field label="SEARCH SCHOOLS, TEAMS, SPORTS" value={query} onChangeText={setQuery} placeholder="Try Statesboro, football, or Brooklet" autoCapitalize="none" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={screenStyles.chipRow}>
        <Chip label="Schools" active={view === 'schools'} onPress={() => setView('schools')} />
        <Chip label="Teams" active={view === 'teams'} onPress={() => setView('teams')} />
        <Chip label="Sports" active={view === 'sports'} onPress={() => setView('sports')} />
      </ScrollView>
      {!user ? (
        <View style={screenStyles.inlinePrompt}>
          <Text style={screenStyles.inlinePromptText}>Sign in to follow your schools, teams, and sports.</Text>
          <ActionButton label="Sign in" compact onPress={onSignIn} />
        </View>
      ) : null}

      {view === 'schools' ? (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={screenStyles.chipRow}>
            <Chip label="All levels" active={level === 'all'} onPress={() => setLevel('all')} />
            <Chip label="High school" active={level === 'high'} onPress={() => setLevel('high')} />
            <Chip label="Middle school" active={level === 'middle'} onPress={() => setLevel('middle')} />
          </ScrollView>
          {filteredSchools.length ? (
            <View style={[screenStyles.directoryGrid, wide && screenStyles.directoryGridWide]}>
              {filteredSchools.map((school) => (
                <View key={school.id} style={[ui.card, screenStyles.schoolCard, wide && screenStyles.directoryCardWide]}>
                  <View style={screenStyles.schoolCardTop}>
                    <SchoolMark school={school} />
                    <View style={screenStyles.schoolTitleWrap}>
                      <Text style={screenStyles.cardTitle}>{school.short_name || school.name}</Text>
                      <Text style={screenStyles.bodyCopy}>{school.city ? `${school.city}, Georgia` : 'Southeast Georgia'}</Text>
                    </View>
                  </View>
                  <View style={screenStyles.schoolTags}>
                    <Tag>{school.level === 'middle' ? 'MIDDLE SCHOOL' : school.level === 'high' ? 'HIGH SCHOOL' : 'SCHOOL'}</Tag>
                    {school.data_status !== 'verified' ? <Tag tone="warning">PROFILE PENDING</Tag> : null}
                  </View>
                  <ActionButton label="Fan page & history" variant="secondary" compact onPress={() => onCommunity(school.id)} />
                  <ActionButton
                    label={followedSchools.has(school.id) ? 'Following  ✓' : 'Follow school  +' }
                    variant={followedSchools.has(school.id) ? 'secondary' : 'quiet'}
                    compact
                    onPress={() => user ? onToggleSchool(school) : onSignIn()}
                  />
                </View>
              ))}
            </View>
          ) : <EmptyState title="No schools found" detail="Try a different school name, town, or level." />}
        </>
      ) : null}

      {view === 'teams' ? (
        filteredTeams.length ? (
          <View style={[screenStyles.directoryGrid, wide && screenStyles.directoryGridWide]}>
            {filteredTeams.map((team) => (
              <View key={team.id} style={[ui.card, screenStyles.schoolCard, wide && screenStyles.directoryCardWide]}>
                <View style={screenStyles.schoolCardTop}>
                  <TeamMark team={team} size={42} />
                  <View style={screenStyles.schoolTitleWrap}>
                    <Text style={screenStyles.cardTitle}>{teamTitle(team)}</Text>
                    <Text style={screenStyles.bodyCopy}>{team.school?.city ? `${team.school.city}, Georgia` : team.school?.name ?? 'Regional program'}</Text>
                  </View>
                </View>
                <View style={screenStyles.schoolTags}>
                  {team.sport?.name ? <Tag>{team.sport.name}</Tag> : null}
                  <Tag>{team.level.replaceAll('_', ' ').toUpperCase()}</Tag>
                  {team.season?.name ? <Tag>{team.season.name}</Tag> : null}
                </View>
                <ActionButton
                  label={followedTeams.has(team.id) ? 'Following  ✓' : 'Follow team  +' }
                  variant={followedTeams.has(team.id) ? 'secondary' : 'quiet'}
                  compact
                  onPress={() => user ? onToggleTeam(team) : onSignIn()}
                />
              </View>
            ))}
          </View>
        ) : <EmptyState title="No team records yet" detail="Programs are not assumed. Team listings appear when a school program and season are entered." />
      ) : null}

      {view === 'sports' ? (
        filteredSports.length ? (
          <View style={[screenStyles.directoryGrid, wide && screenStyles.directoryGridWide]}>
            {filteredSports.map((sport) => (
              <View key={sport.id} style={[ui.card, screenStyles.sportCard, wide && screenStyles.directoryCardWide]}>
                <View style={screenStyles.sportOrb}><Text style={screenStyles.sportOrbText}>{sport.name.slice(0, 1).toUpperCase()}</Text></View>
                <View style={screenStyles.schoolTitleWrap}>
                  <Text style={screenStyles.cardTitle}>{sport.name}</Text>
                  <Text style={screenStyles.bodyCopy}>Regional programs</Text>
                </View>
                <ActionButton
                  label={followedSports.has(sport.id) ? 'Following  ✓' : 'Follow sport  +' }
                  variant={followedSports.has(sport.id) ? 'secondary' : 'quiet'}
                  compact
                  onPress={() => user ? onToggleSport(sport) : onSignIn()}
                />
              </View>
            ))}
          </View>
        ) : <EmptyState title="No sports found" detail="Try another search term." />
      ) : null}
    </ScrollPage>
  );
}

function GameDetailScreen({
  game,
  canScore,
  user,
  onBack,
  onEdit,
  onSignIn,
}: {
  game: Game | undefined;
  canScore: boolean;
  user: User | null;
  onBack: () => void;
  onEdit: () => void;
  onSignIn: () => void;
}) {
  const [periods, setPeriods] = useState<GamePeriodScore[]>([]);
  const [periodFreshness, setPeriodFreshness] = useState<OfflineFreshness | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const loadPeriods = useCallback(async () => {
    if (!game) {
      setPeriods([]);
      setLoading(false);
      return;
    }
    if (demoMode) {
      setPeriods(demoPeriods(game.id));
      setPeriodFreshness(null);
      setError('');
      setLoading(false);
      return;
    }
    if (!supabase) {
      setPeriods([]);
      setLoading(false);
      return;
    }
    try {
      const result = await fetchGamePeriodsWithOfflineFallback(supabase, game);
      setPeriods(result.data);
      setPeriodFreshness({ source: result.source, cachedAt: result.cachedAt });
      setError('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setLoading(false);
    }
  }, [game]);

  useEffect(() => {
    void loadPeriods();
    const client = supabase;
    if (!client || !game) return;
    const channel = client
      .channel(`game-periods-${game.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'game_period_scores', filter: `game_id=eq.${game.id}` }, () => {
        if (demoMode) return;
        void loadPeriods();
      })
      .subscribe();
    return () => { void client.removeChannel(channel); };
  }, [game?.id, loadPeriods]);

  if (!game) {
    return (
      <ScrollPage>
        <ActionButton label="Back" variant="quiet" onPress={onBack} compact />
        <EmptyState title="Game unavailable" detail="This matchup may have been unpublished or removed." action="Back to scores" onAction={onBack} />
      </ScrollPage>
    );
  }

  const score = (value: number | null) => value === null ? '—' : String(value);
  const statusLabel = game.status === 'live' ? 'IN PROGRESS' : game.status.toUpperCase();
  return (
    <ScrollPage>
      <Pressable accessibilityRole="button" onPress={onBack} style={screenStyles.backLink}>
        <Text style={screenStyles.backLinkText}>‹  BACK TO {game.status === 'final' ? 'SCORES' : 'BOARD'}</Text>
      </Pressable>
      <ScreenHeading eyebrow={`${game.sport?.name ?? 'REGIONAL ATHLETICS'}  ·  ${game.season?.name ?? 'SCHEDULE'}`} title="Matchup center" detail={formatDate(game.game_date)} />
      <View style={screenStyles.detailScoreboard}>
        <View style={screenStyles.detailMeta}>
          <Tag tone={game.status === 'live' ? 'live' : game.status === 'final' ? 'success' : 'neutral'}>{statusLabel}</Tag>
          {game.source === 'manual' ? <Tag>MANUAL UPDATE</Tag> : null}
          {game.source === 'verified_live' ? <Tag tone="success">VERIFIED LIVE</Tag> : null}
          {game.source === 'provider' ? <Tag>{game.provider_name || 'PROVIDER'}</Tag> : null}
        </View>
        <View style={screenStyles.detailTeamsRow}>
          <View style={screenStyles.detailTeam}>
            <TeamMark team={game.away_team} size={62} />
            <Text style={screenStyles.detailTeamName}>{teamTitle(game.away_team)}</Text>
            <Text style={screenStyles.detailTeamSub}>AWAY</Text>
          </View>
          <View style={screenStyles.detailScoreBlock}>
            <Text style={screenStyles.detailScore}>{score(game.away_score)}</Text>
            <Text style={screenStyles.scoreSeparator}>—</Text>
            <Text style={screenStyles.detailScore}>{score(game.home_score)}</Text>
          </View>
          <View style={screenStyles.detailTeam}>
            <TeamMark team={game.home_team} size={62} />
            <Text style={screenStyles.detailTeamName}>{teamTitle(game.home_team)}</Text>
            <Text style={screenStyles.detailTeamSub}>HOME</Text>
          </View>
        </View>
        <View style={screenStyles.detailVenue}>
          <Text style={screenStyles.detailVenueText}>{game.venue || 'Venue not listed'}{game.venue_city ? ` · ${game.venue_city}` : ''}</Text>
          <Text style={screenStyles.detailVenueText}>{game.status === 'scheduled' ? formatDate(game.game_date, false) : game.period_label || 'Score updates as entered'}</Text>
        </View>
        {canScore ? <ActionButton label="Update score" onPress={onEdit} /> : null}
      </View>
      {user ? null : (
        <View style={screenStyles.scoreSourceNote}>
          <Text style={screenStyles.scoreSourceText}>Sign in to lock in a fan pick and follow this matchup.</Text>
        </View>
      )}
      <PickBar game={game} user={user} onSignIn={onSignIn} />
      {isFootballOrBasketball(game) ? (
        <View>
          <SectionTitle title={game.sport?.slug === 'football' ? 'Quarter scoring' : 'Period scoring'} />
          {periodFreshness ? <Text style={[screenStyles.freshnessText, periodFreshness.source === 'device' && screenStyles.freshnessOffline]}>{freshnessLabel('Period scores', periodFreshness)}</Text> : null}
          {loading ? <LoadingState label="Loading period scores…" /> : error ? <Feedback text={error} /> : periods.length ? (
            <View style={screenStyles.periodTable}>
              <View style={screenStyles.periodHeader}>
                <Text style={[screenStyles.periodCell, screenStyles.periodLabelCell]}>PERIOD</Text>
                <Text style={screenStyles.periodCell}>AWAY</Text>
                <Text style={screenStyles.periodCell}>HOME</Text>
              </View>
              {periods.map((period) => (
                <View key={period.id} style={screenStyles.periodRow}>
                  <Text style={[screenStyles.periodCell, screenStyles.periodLabelCell, screenStyles.periodTeam]}>{period.period_name}</Text>
                  <Text style={screenStyles.periodCell}>{period.away_score}</Text>
                  <Text style={screenStyles.periodCell}>{period.home_score}</Text>
                </View>
              ))}
            </View>
          ) : <View style={ui.card}><Text style={screenStyles.bodyCopy}>Period scoring has not been entered.</Text></View>}
          {periods.length ? (
            <View style={screenStyles.timelineCard}>
              <Text style={screenStyles.filterLabel}>GAME-DAY TIMELINE</Text>
              <View style={screenStyles.timelineRow}>
                {periods.map((period, index) => {
                  const runningAway = periods.slice(0, index + 1).reduce((sum, entry) => sum + entry.away_score, 0);
                  const runningHome = periods.slice(0, index + 1).reduce((sum, entry) => sum + entry.home_score, 0);
                  return (
                    <View key={period.id} style={screenStyles.timelineStep}>
                      <Text style={screenStyles.timelinePeriod}>{period.period_name}</Text>
                      <Text style={screenStyles.timelineScore}>{runningAway}–{runningHome}</Text>
                    </View>
                  );
                })}
              </View>
            </View>
          ) : null}
        </View>
      ) : null}
      <View>
        <SectionTitle title="Game details" />
        <View style={ui.card}>
          <DetailRow label="Sport" value={game.sport?.name ?? 'Not listed'} />
          <DetailRow label="Level" value={`${game.away_team?.level?.replaceAll('_', ' ') ?? '—'} / ${game.home_team?.level?.replaceAll('_', ' ') ?? '—'}`} />
          <DetailRow label="Season" value={game.season?.name ?? 'Not listed'} />
          <DetailRow label="Venue" value={game.venue || 'Not listed'} last />
        </View>
      </View>
    </ScrollPage>
  );
}

function DetailRow({ label, value, last = false }: { label: string; value: string; last?: boolean }) {
  return (
    <View style={[screenStyles.detailRow, last && screenStyles.detailRowLast]}>
      <Text style={screenStyles.detailRowLabel}>{label}</Text>
      <Text style={screenStyles.detailRowValue}>{value}</Text>
    </View>
  );
}

function ScoreEntryScreen({
  game,
  onBack,
  onSave,
}: {
  game: Game | undefined;
  onBack: () => void;
  onSave: (payload: {
    gameId: string;
    homeScore: number;
    awayScore: number;
    status: string;
    periodLabel: string;
    periods: Array<{ period_number: number; period_name: string; home_score: number; away_score: number }>;
  }) => Promise<void>;
}) {
  const [homeScore, setHomeScore] = useState(game?.home_score === null || game?.home_score === undefined ? '' : String(game.home_score));
  const [awayScore, setAwayScore] = useState(game?.away_score === null || game?.away_score === undefined ? '' : String(game.away_score));
  const [status, setStatus] = useState<GameStatus>(game?.status ?? 'scheduled');
  const [periodLabel, setPeriodLabel] = useState(game?.period_label ?? '');
  const [periods, setPeriods] = useState<Array<{ home: string; away: string }>>(
    Array.from({ length: 4 }, () => ({ home: '', away: '' })),
  );
  const [periodLoading, setPeriodLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!game) return;
    setHomeScore(game.home_score === null ? '' : String(game.home_score));
    setAwayScore(game.away_score === null ? '' : String(game.away_score));
    setStatus(game.status);
    setPeriodLabel(game.period_label ?? '');
    setPeriods(Array.from({ length: 4 }, () => ({ home: '', away: '' })));
  }, [game?.id]);

  useEffect(() => {
    let alive = true;
    if (!supabase || !game || !isFootballOrBasketball(game)) return;
    setPeriodLoading(true);
    void fetchGamePeriods(supabase, game.id)
      .then((rows) => {
        if (!alive) return;
        setPeriods((current) => current.map((row, index) => {
          const existing = rows.find((item) => item.period_number === index + 1);
          return existing ? { home: String(existing.home_score), away: String(existing.away_score) } : row;
        }));
      })
      .catch((error) => { if (alive) setMessage(errorMessage(error)); })
      .finally(() => { if (alive) setPeriodLoading(false); });
    return () => { alive = false; };
  }, [game?.id]);

  if (!game) {
    return (
      <ScrollPage>
        <ActionButton label="Back" variant="quiet" onPress={onBack} compact />
        <EmptyState title="Game unavailable" detail="Return to the scoreboard and select an existing published game." action="Back" onAction={onBack} />
      </ScrollPage>
    );
  }

  const periodSport = isFootballOrBasketball(game);
  const statusOptions: GameStatus[] = ['scheduled', 'live', 'final', 'postponed', 'cancelled'];
  const submit = async () => {
    const parsedHome = Number(homeScore);
    const parsedAway = Number(awayScore);
    if (homeScore.trim() === '' || awayScore.trim() === '' || !Number.isInteger(parsedHome) || !Number.isInteger(parsedAway) || parsedHome < 0 || parsedAway < 0) {
      setMessage('Enter a non-negative whole-number score for both teams.');
      return;
    }
    const enteredPeriods: Array<{ period_number: number; period_name: string; home_score: number; away_score: number }> = [];
    if (periodSport) {
      for (let index = 0; index < periods.length; index += 1) {
        const row = periods[index];
        if (!row.home.trim() && !row.away.trim()) continue;
        const periodHome = Number(row.home);
        const periodAway = Number(row.away);
        if (!row.home.trim() || !row.away.trim() || !Number.isInteger(periodHome) || !Number.isInteger(periodAway) || periodHome < 0 || periodAway < 0) {
          setMessage(`Complete both scores for period ${index + 1}, or leave both blank.`);
          return;
        }
        enteredPeriods.push({
          period_number: index + 1,
          period_name: game.sport?.slug === 'football' ? `Q${index + 1}` : `Q${index + 1}`,
          home_score: periodHome,
          away_score: periodAway,
        });
      }
    }
    Alert.alert('Confirm manual score update?', `${teamTitle(game.away_team)} ${parsedAway} at ${teamTitle(game.home_team)} ${parsedHome} · ${status}. This will be labeled as a manual update.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Save score update', onPress: () => {
        void (async () => {
          setSaving(true);
          setMessage('');
          try {
            await onSave({
              gameId: game.id,
              homeScore: parsedHome,
              awayScore: parsedAway,
              status,
              periodLabel: periodLabel.trim(),
              periods: enteredPeriods,
            });
          } catch (error) {
            setMessage(errorMessage(error));
          } finally {
            setSaving(false);
          }
        })();
      } },
    ]);
  };

  return (
    <ScrollPage>
      <Pressable accessibilityRole="button" onPress={onBack} style={screenStyles.backLink}>
        <Text style={screenStyles.backLinkText}>‹  CANCEL AND RETURN</Text>
      </Pressable>
      <ScreenHeading eyebrow="AUTHORIZED SCORE ENTRY" title="Score desk" detail={`${teamTitle(game.away_team)} at ${teamTitle(game.home_team)} · ${formatDate(game.game_date)}`} />
      <View style={screenStyles.scoreSourceNote}>
        <Text style={screenStyles.scoreSourceIcon}>i</Text>
        <Text style={screenStyles.scoreSourceText}>This update will be labeled MANUAL. It will not be presented as a verified live feed.</Text>
      </View>
      {message ? <Feedback text={message} onDismiss={() => setMessage('')} /> : null}
      <View style={ui.card}>
        <Text style={screenStyles.formSectionTitle}>GAME STATUS</Text>
        <View style={screenStyles.statusOptions}>
          {statusOptions.map((option) => (
            <Chip key={option} label={option === 'live' ? 'In progress' : option[0].toUpperCase() + option.slice(1)} active={status === option} onPress={() => setStatus(option)} />
          ))}
        </View>
        <View style={screenStyles.scoreInputsRow}>
          <Field label={`${teamTitle(game.away_team)} · AWAY`} value={awayScore} onChangeText={setAwayScore} placeholder="—" keyboardType="numeric" autoCapitalize="none" />
          <Field label={`${teamTitle(game.home_team)} · HOME`} value={homeScore} onChangeText={setHomeScore} placeholder="—" keyboardType="numeric" autoCapitalize="none" />
        </View>
        <Field label="CURRENT PERIOD / GAME CLOCK" value={periodLabel} onChangeText={setPeriodLabel} placeholder="Optional, e.g. Q3 · 4:12" maxLength={40} />
        {periodSport ? (
          <View style={screenStyles.periodInputs}>
            <View>
              <Text style={screenStyles.formSectionTitle}>{game.sport?.slug === 'football' ? 'QUARTER SCORES' : 'PERIOD SCORES'}</Text>
              <Text style={screenStyles.bodyCopy}>Leave a period blank until both side scores are known.</Text>
            </View>
            {periodLoading ? <ActivityIndicator color={palette.accent} /> : null}
            {periods.map((period, index) => (
              <View key={index} style={screenStyles.periodInputRow}>
                <Text style={screenStyles.periodInputName}>Q{index + 1}</Text>
                <Field label="AWAY" value={period.away} onChangeText={(value) => setPeriods((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, away: value } : row))} placeholder="—" keyboardType="numeric" autoCapitalize="none" />
                <Field label="HOME" value={period.home} onChangeText={(value) => setPeriods((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, home: value } : row))} placeholder="—" keyboardType="numeric" autoCapitalize="none" />
              </View>
            ))}
          </View>
        ) : null}
        <ActionButton label={saving ? 'Saving…' : 'Save score update'} onPress={() => void submit()} disabled={saving || periodLoading} />
      </View>
    </ScrollPage>
  );
}

function AuthScreen({
  recoveryMode = false,
  onRecoveryComplete,
  onContinueAsGuest,
  onOpenOwnerHQ,
  gate = false,
}: {
  recoveryMode?: boolean;
  onRecoveryComplete?: () => void;
  onContinueAsGuest?: () => void;
  onOpenOwnerHQ?: () => void;
  gate?: boolean;
}) {
  const { width } = useWindowDimensions();
  const wide = width >= 940;
  const [mode, setMode] = useState<AuthMode>(recoveryMode ? 'newpassword' : 'signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    setMode(recoveryMode ? 'newpassword' : 'signin');
  }, [recoveryMode]);

  const authenticate = async () => {
    if (!supabase) {
      setMessage('Add the Supabase URL and publishable key in your local .env file first.');
      return;
    }
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !normalizedEmail.includes('@')) {
      setMessage('Enter a valid email address.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      if (mode === 'signin') {
        if (!password) throw new Error('Enter your password.');
        const { error } = await supabase.auth.signInWithPassword({ email: normalizedEmail, password });
        if (error) throw error;
        setMessage('Welcome back. Your followed programs are syncing.');
      } else if (mode === 'signup') {
        if (password.length < 8) throw new Error('Use a password with at least 8 characters.');
        const { data, error } = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
          options: { data: { full_name: name.trim() }, emailRedirectTo: AUTH_REDIRECT },
        });
        if (error) throw error;
        setMessage(data.session ? 'Account created and signed in.' : 'Account created. Check your email to confirm, then sign in.');
      } else if (mode === 'reset') {
        const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, { redirectTo: AUTH_REDIRECT });
        if (error) throw error;
        setMessage('Password recovery instructions have been sent if that email is registered.');
      }
    } catch (error) {
      setMessage(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const updatePassword = async () => {
    if (!supabase) return;
    if (newPassword.length < 8) {
      setMessage('Use a password with at least 8 characters.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNewPassword('');
      onRecoveryComplete?.();
      setMode('signin');
      setMessage('Password updated. You can continue using SouthGa+.');
    } catch (error) {
      setMessage(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const isNewPassword = mode === 'newpassword';
  const isReset = mode === 'reset';
  const isSignup = mode === 'signup';
  const formEyebrow = isNewPassword ? 'SECURE RECOVERY' : isSignup ? 'JOIN THE NETWORK' : isReset ? 'ACCOUNT RECOVERY' : 'WELCOME BACK';
  const formTitle = isNewPassword ? 'Set a new password' : isSignup ? 'Create account' : isReset ? 'Reset password' : 'Sign in';
  const formCopy = isNewPassword
    ? 'Choose a fresh password for your SouthGa+ account. Your recovery link has been verified.'
    : isSignup
      ? 'Follow your schools, keep every score close, and make SouthGa+ yours.'
      : isReset
        ? 'Enter your email and we will send a secure link to reset your password.'
        : 'Sign in for your followed programs, saved alerts, and the fastest path to your schools.';

  return (
    <View style={screenStyles.authScreen}>
      <View pointerEvents="none" style={screenStyles.authAuraOne} />
      <View pointerEvents="none" style={screenStyles.authAuraTwo} />
      <View pointerEvents="none" style={screenStyles.authGridLineOne} />
      <ScrollView
        style={screenStyles.authScrollView}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[screenStyles.authScroll, wide && screenStyles.authScrollWide, !wide && screenStyles.authScrollCompact]}
      >
        <View style={[screenStyles.authShell, wide && screenStyles.authShellWide, !wide && screenStyles.authShellCompact]}>
          <View style={[screenStyles.authBrandPanel, wide && screenStyles.authBrandPanelWide, !wide && screenStyles.authBrandPanelCompact]}>
            <View style={screenStyles.authBrandTop}>
              <View style={screenStyles.authBrandMark}>
                <Text style={screenStyles.authBrandMarkText}>SG</Text>
                <Text style={screenStyles.authBrandMarkPlus}>+</Text>
              </View>
              <View>
                <Text style={screenStyles.authBrandWordmark}>SOUTHGA<Text style={screenStyles.authBrandWordmarkPlus}>+</Text></Text>
                <Text style={screenStyles.authBrandCaption}>THE REGIONAL SPORTS NETWORK</Text>
              </View>
            </View>
            <View style={[screenStyles.authBrandMiddle, !wide && {display:'none'}]}>
              <Text style={screenStyles.authBrandKicker}>SOUTHEAST GEORGIA / ALL ACCESS</Text>
              <Text style={[screenStyles.authBrandHeadline, wide && screenStyles.authBrandHeadlineWide]}>
                THE REGION{'\n'}NEVER PLAYS{'\n'}<Text style={screenStyles.authBrandHeadlineAccent}>QUIET.</Text>
              </Text>
              <Text style={screenStyles.authBrandCopy}>
                One home for every school, every sport, and every story that makes Friday night feel like Friday night.
              </Text>
            </View>
            {wide ? (
              <View style={screenStyles.authSignalStack}>
                {[
                  { index: '01', label: 'LIVE SCORES', detail: 'Every published update, one signal.' },
                  { index: '02', label: 'SCHOOL PRIDE', detail: 'Follow the programs that matter to you.' },
                  { index: '03', label: 'ALL SEASON', detail: 'Schedules, stories, and Watch on every screen.' },
                ].map((item) => (
                  <View key={item.index} style={screenStyles.authSignalItem}>
                    <Text style={screenStyles.authSignalIndex}>{item.index}</Text>
                    <View style={screenStyles.authSignalCopy}>
                      <Text style={screenStyles.authSignalLabel}>{item.label}</Text>
                      <Text style={screenStyles.authSignalDetail}>{item.detail}</Text>
                    </View>
                    <View style={screenStyles.authSignalArrow}><Text style={screenStyles.authSignalArrowText}>↗</Text></View>
                  </View>
                ))}
              </View>
            ) : null}
            <View style={[screenStyles.authBrandFooter, !wide && {display:'none'}]}>
              <View style={screenStyles.authBrandFooterDot} />
              <Text style={screenStyles.authBrandFooterText}>EVERY SCHOOL. EVERY SPORT. EVERY STORY.</Text>
            </View>
          </View>

          <View style={[screenStyles.authFormPanel, wide && screenStyles.authFormPanelWide, !wide && screenStyles.authFormPanelCompact]}>
            <View style={[screenStyles.authFormIntro, !wide && screenStyles.authFormIntroCompact]}>
              <Text style={screenStyles.authFormEyebrow}>{formEyebrow}</Text>
              <Text style={[screenStyles.authFormTitle, !wide && screenStyles.authFormTitleCompact]}>{formTitle}</Text>
              <Text style={[screenStyles.authFormCopy, !wide && screenStyles.authFormCopyCompact]}>{formCopy}</Text>
            </View>

            {!isNewPassword && !isReset ? (
              <View style={screenStyles.authModeRow}>
                {(['signin', 'signup'] as const).map((item) => (
                  <Pressable
                    key={item}
                    accessibilityRole="button"
                    accessibilityState={{ selected: mode === item }}
                    onPress={() => { setMode(item); setMessage(''); }}
                    style={[screenStyles.authMode, mode === item && screenStyles.authModeActive]}
                  >
                    <Text style={[screenStyles.authModeText, mode === item && screenStyles.authModeTextActive]}>
                      {item === 'signin' ? 'SIGN IN' : 'CREATE ACCOUNT'}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}

            {message ? <Feedback text={message} onDismiss={() => setMessage('')} /> : null}

            {isNewPassword ? (
              <View style={[screenStyles.authFields, !wide && screenStyles.authFieldsCompact]}>
                <Field label="NEW PASSWORD" value={newPassword} onChangeText={setNewPassword} placeholder="8 characters minimum" secureTextEntry autoCapitalize="none" />
                <ActionButton label={busy ? 'Updating…' : 'Update password'} onPress={() => void updatePassword()} disabled={busy} />
              </View>
            ) : isReset ? (
              <View style={[screenStyles.authFields, !wide && screenStyles.authFieldsCompact]}>
                <Field label="EMAIL ADDRESS" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" />
                <ActionButton label={busy ? 'Sending…' : 'Send recovery link'} onPress={() => void authenticate()} disabled={busy} />
                <Pressable accessibilityRole="button" onPress={() => { setMode('signin'); setMessage(''); }} style={screenStyles.authTextLink}>
                  <Text style={screenStyles.authTextLinkText}>←  BACK TO SIGN IN</Text>
                </Pressable>
              </View>
            ) : (
              <View style={[screenStyles.authFields, !wide && screenStyles.authFieldsCompact]}>
                {isSignup ? (
                  <Field label="DISPLAY NAME" value={name} onChangeText={setName} placeholder="How should we greet you?" maxLength={60} />
                ) : null}
                <Field label="EMAIL ADDRESS" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" />
                <Field label="PASSWORD" value={password} onChangeText={setPassword} placeholder={isSignup ? '8 characters minimum' : 'Your password'} secureTextEntry autoCapitalize="none" />
                <ActionButton label={busy ? 'Please wait…' : isSignup ? 'Create my account' : 'Enter SouthGa+'} onPress={() => void authenticate()} disabled={busy} />
                {!isSignup ? (
                  <Pressable accessibilityRole="button" onPress={() => { setMode('reset'); setMessage(''); }} style={screenStyles.authTextLink}>
                    <Text style={screenStyles.authTextLinkText}>FORGOT PASSWORD?</Text>
                  </Pressable>
                ) : null}
              </View>
            )}

            <View style={screenStyles.authDividerRow}>
              <View style={screenStyles.authDividerRule} />
              <Text style={screenStyles.authDividerText}>OR</Text>
              <View style={screenStyles.authDividerRule} />
            </View>

            {gate && onContinueAsGuest ? (
              <Pressable accessibilityRole="button" onPress={onContinueAsGuest} style={[screenStyles.authGuestButton, !wide && screenStyles.authGuestButtonCompact]}>
                <View>
                  <Text style={screenStyles.authGuestTitle}>LOOK AROUND FIRST</Text>
                  <Text style={screenStyles.authGuestCopy}>Explore scores and schools without an account</Text>
                </View>
                <Text style={screenStyles.authGuestArrow}>→</Text>
              </Pressable>
            ) : (
              <View style={screenStyles.authBenefitRow}>
                <View style={screenStyles.authBenefitDot} />
                <Text style={screenStyles.authBenefitText}>Your session stays securely signed in on this browser.</Text>
              </View>
            )}

            <Text style={[screenStyles.authFinePrint, !wide && screenStyles.authFinePrintCompact]}>
              {isSignup
                ? 'New accounts start with public-user access. School and newsroom roles are assigned through secure owner approval.'
                : 'Protected by SouthGa+ account security. We never ask for your password outside this page.'}
            </Text>
            {!supabaseConfigured ? <Feedback text="Supabase is not configured. Add the project URL and publishable key to enable accounts and live data." /> : null}
            {onOpenOwnerHQ ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Open Owner HQ sign in" onPress={onOpenOwnerHQ} style={[screenStyles.authOwnerLink, !wide && screenStyles.authOwnerLinkCompact]}>
                <View style={screenStyles.authOwnerLinkDot} />
                <Text style={screenStyles.authOwnerLinkText}>OWNER HQ SIGN IN  →</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

function ProfileScreen({
  user,
  profile,
  recoveryMode,
  followedCount,
  canScore,
  schools,
  pushStatus,
  onSignOut,
  onOpenScoreDesk,
  onOpenOwnerCenter,
  onOpenAlerts,
  onOpenPickEm,
  onOpenSeasonHub,
  onOpenOwnerHQ,
  onRecoveryComplete,
}: {
  user: User | null;
  profile: Profile | null;
  recoveryMode: boolean;
  followedCount: number;
  canScore: boolean;
  schools: School[];
  pushStatus: string;
  onSignOut: () => Promise<void>;
  onOpenScoreDesk: () => void;
  onOpenOwnerCenter: () => void;
  onOpenAlerts: () => void;
  onOpenPickEm: () => void;
  onOpenSeasonHub: () => void;
  onOpenOwnerHQ: () => void;
  onRecoveryComplete: () => void;
}) {
  const [mode, setMode] = useState<AuthMode>(recoveryMode ? 'newpassword' : 'signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [accessRole, setAccessRole] = useState<'school_admin' | 'contributor'>('contributor');
  const [accessSchoolId, setAccessSchoolId] = useState(schools[0]?.id ?? '');
  const [accessReason, setAccessReason] = useState('');
  const [accessRequests, setAccessRequests] = useState<import('./src/lib/owner').StaffAccessRequest[]>([]);

  useEffect(() => {
    if (!user || !supabase) { setAccessRequests([]); return; }
    let alive = true;
    void fetchOwnStaffRequests(supabase, user.id).then((requests) => { if (alive) setAccessRequests(requests); })
      .catch((caught) => { if (alive) setMessage(errorMessage(caught)); });
    return () => { alive = false; };
  }, [user?.id]);

  useEffect(() => {
    if (!accessSchoolId && schools.length) setAccessSchoolId(schools[0].id);
  }, [accessSchoolId, schools]);

  useEffect(() => {
    if (recoveryMode) setMode('newpassword');
  }, [recoveryMode]);

  const authenticate = async () => {
    if (!supabase) {
      setMessage('Add the Supabase URL and publishable key in your local .env file first.');
      return;
    }
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !normalizedEmail.includes('@')) {
      setMessage('Enter a valid email address.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      if (mode === 'signin') {
        if (!password) throw new Error('Enter your password.');
        const { error } = await supabase.auth.signInWithPassword({ email: normalizedEmail, password });
        if (error) throw error;
        setMessage('You’re signed in. Your followed programs are syncing.');
      } else if (mode === 'signup') {
        if (password.length < 8) throw new Error('Use a password with at least 8 characters.');
        const { data, error } = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
          options: { data: { full_name: name.trim() }, emailRedirectTo: AUTH_REDIRECT },
        });
        if (error) throw error;
        setMessage(data.session ? 'Account created and signed in.' : 'Account created. Check your email to confirm, then sign in.');
      } else if (mode === 'reset') {
        const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, { redirectTo: AUTH_REDIRECT });
        if (error) throw error;
        setMessage('Password recovery instructions have been sent if that email is registered.');
      }
    } catch (error) {
      setMessage(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const updatePassword = async () => {
    if (!supabase) return;
    if (newPassword.length < 8) {
      setMessage('Use a password with at least 8 characters.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNewPassword('');
      onRecoveryComplete();
      setMode('signin');
      setMessage('Password updated. You can continue using SouthGa+.');
    } catch (error) {
      setMessage(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const submitStaffRequest = async () => {
    if (!supabase || !user) return;
    if (!accessSchoolId) { setMessage('Choose a school to request scoped staff access.'); return; }
    if (accessReason.trim().length < 10) { setMessage('Add a short explanation of at least 10 characters.'); return; }
    setBusy(true);
    setMessage('');
    try {
      await requestStaffAccess(supabase, accessRole, accessSchoolId, accessReason);
      setAccessRequests(await fetchOwnStaffRequests(supabase, user.id));
      setAccessReason('');
      setMessage('Request submitted. The owner will review the school-scoped access request.');
    } catch (caught) {
      setMessage(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  if (recoveryMode) {
    return <AuthScreen recoveryMode onRecoveryComplete={onRecoveryComplete} onOpenOwnerHQ={onOpenOwnerHQ} />;
  }

  if (user) {
    return (
      <ScrollPage>
        <ScreenHeading eyebrow="YOUR SOUTHGA+ ACCOUNT" title="Profile" detail="Your account and followed programs." />
        <View style={screenStyles.profileCard}>
          <View style={screenStyles.profileAvatar}><Text style={screenStyles.profileAvatarText}>{(profile?.display_name?.[0] || user.email?.[0] || 'S').toUpperCase()}</Text></View>
          <View style={screenStyles.profileInfo}>
            <Text style={screenStyles.cardTitle}>{profile?.display_name || 'SouthGa+ member'}</Text>
            <Text style={screenStyles.bodyCopy}>{user.email}</Text>
            <View style={screenStyles.profileRole}><Tag tone={profile?.role === 'owner' ? 'live' : 'neutral'}>{roleLabel(profile?.role)}</Tag></View>
          </View>
        </View>
        <View style={screenStyles.accountStats}>
          <View style={ui.card}><Text style={screenStyles.statNumberSmall}>{followedCount}</Text><Text style={screenStyles.filterLabel}>FOLLOWED PROGRAMS</Text></View>
          <View style={ui.card}><Text style={screenStyles.statNumberSmall}>SECURE</Text><Text style={screenStyles.filterLabel}>SESSION STORAGE</Text></View>
        </View>
        <View style={ui.card}>
          <Text style={screenStyles.cardTitle}>Alerts & offline access</Text>
          <Text style={screenStyles.bodyCopy}>Set notification preferences, manage this device’s push registration, and see how recently schedules, scores, and published stories were saved.</Text>
          <Text style={screenStyles.bodyCopy}>{pushStatus}</Text>
          <ActionButton label="Open alerts & offline" variant="secondary" onPress={onOpenAlerts} />
        </View>
        <View style={ui.card}>
          <Text style={screenStyles.cardTitle}>Pick'em & the season</Text>
          <Text style={screenStyles.bodyCopy}>Lock in winner picks on any scheduled game, climb the region leaderboard, and explore the season hub: week-by-week schedules, playoff brackets, rivalries, and the championship wall.</Text>
          <View style={screenStyles.buttonRow}>
            <ActionButton label="Fan pick'em leaderboard" variant="secondary" onPress={onOpenPickEm} />
            <ActionButton label="Season hub" variant="secondary" onPress={onOpenSeasonHub} />
          </View>
        </View>
        {canScore ? (
          <View style={ui.card}>
            <Text style={screenStyles.cardTitle}>Authorized tools</Text>
            <Text style={screenStyles.bodyCopy}>Score entry is available to verified owner, administrator, and editor accounts. Database policies verify access on every write.</Text>
            <ActionButton label="Open score desk" onPress={onOpenScoreDesk} />
          </View>
        ) : null}
        {profile?.role === 'owner' ? (
          <View style={ui.card}>
            <Text style={screenStyles.cardTitle}>Owner tools</Text>
            <Text style={screenStyles.bodyCopy}>The designated owner can manage platform operations, approvals, announcements, modules, and audit activity.</Text>
            <ActionButton label="Open Owner Control Center" onPress={onOpenOwnerCenter} />
          </View>
        ) : null}
        {profile && !['owner', 'admin', 'editor'].includes(profile.role) ? (
          <View style={ui.card}>
            <Text style={screenStyles.cardTitle}>Request school-scoped staff access</Text>
            <Text style={screenStyles.bodyCopy}>Choose a school and request contributor or school administrator access. The owner reviews each request; approvals are limited to that school.</Text>
            <View style={screenStyles.authModeRow}>
              {(['contributor', 'school_admin'] as const).map((role) => (
                <Pressable key={role} accessibilityRole="button" accessibilityState={{ selected: accessRole === role }} onPress={() => setAccessRole(role)} style={[screenStyles.authMode, accessRole === role && screenStyles.authModeActive]}>
                  <Text style={[screenStyles.authModeText, accessRole === role && screenStyles.authModeTextActive]}>{role === 'contributor' ? 'CONTRIBUTOR' : 'SCHOOL ADMIN'}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={screenStyles.filterLabel}>SCHOOL</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={screenStyles.chipRow}>
              {schools.map((school) => <Chip key={school.id} label={school.short_name || school.name} active={accessSchoolId === school.id} onPress={() => setAccessSchoolId(school.id)} />)}
            </ScrollView>
            <Field label="WHY DO YOU NEED ACCESS?" value={accessReason} onChangeText={setAccessReason} placeholder="Describe your school or newsroom responsibilities" multiline maxLength={1000} />
            <ActionButton label={busy ? 'Submitting…' : 'Submit access request'} variant="secondary" onPress={() => void submitStaffRequest()} disabled={busy || !schools.length} />
            {accessRequests.slice(0, 5).map((request) => (
              <View key={request.id} style={screenStyles.requestStatusRow}>
                <Text style={screenStyles.bodyCopy}>{schools.find((school) => school.id === request.school_id)?.short_name || schools.find((school) => school.id === request.school_id)?.name || 'School'} · {roleLabel(request.requested_role)}</Text>
                <Tag tone={request.status === 'approved' ? 'success' : request.status === 'pending' ? 'warning' : 'neutral'}>{request.status.toUpperCase()}</Tag>
              </View>
            ))}
          </View>
        ) : null}
        <Feedback text={message} onDismiss={() => setMessage('')} />
        <ActionButton label={busy ? 'Signing out…' : 'Sign out'} variant="secondary" onPress={() => { setBusy(true); void onSignOut().catch((error) => setMessage(errorMessage(error))).finally(() => setBusy(false)); }} disabled={busy} />
      </ScrollPage>
    );
  }

  return <AuthScreen onRecoveryComplete={onRecoveryComplete} onOpenOwnerHQ={onOpenOwnerHQ} />;
}

function RouteTransition({ routeKey, children }: { routeKey: string; children: React.ReactNode }) {
  const opacity = useRef(new Animated.Value(1)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  const previousKey = useRef(routeKey);

  useEffect(() => {
    if (previousKey.current === routeKey) return;
    previousKey.current = routeKey;
    opacity.setValue(0);
    translateY.setValue(8);
    const animation = Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(translateY, { toValue: 0, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [routeKey, opacity, translateY]);

  return <Animated.View style={{ flex: 1, opacity, transform: [{ translateY }] }}>{children}</Animated.View>;
}

export default function App() {
  const { width } = useWindowDimensions();
  const wide = width >= 760;
  const desktop = width >= 1080;
  const [activeTab, setActiveTab] = useState<Tab>('home');
  const [route, setRoute] = useState<Route>({ kind: 'tab', tab: 'home' });
  const [booted, setBooted] = useState(false);
  const [guestMode, setGuestMode] = useState(demoMode && !demoShowAuth);
  const [onboardingSaving, setOnboardingSaving] = useState(false);
  const onboardingShownRef = useRef(false);
  const pushStatus = useMemo(() => pushDeliveryStatusText(), []);
  const [inAppNotifications, setInAppNotifications] = useState<InAppNotification[]>([]);
  const [unreadAlerts, setUnreadAlerts] = useState(0);
  const seenAlertIdsRef = useRef<Set<string>>(new Set());
  const alertsPrimedRef = useRef(false);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const params = webQueryParams();
    const article = params.get('article');
    const author = params.get('author');
    const video = params.get('video');
    const game = params.get('game');
    if (article) { setActiveTab('home'); setRoute({ kind: 'article', slug: article }); }
    else if (author) { setActiveTab('home'); setRoute({ kind: 'author', slug: author }); }
    else if (video) { setActiveTab('watch'); setRoute({ kind: 'video', slug: video }); }
    else if (game) { setActiveTab('scores'); setRoute({ kind: 'game', gameId: game }); }
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const params = webQueryParams();
    for (const key of ['article', 'author', 'video', 'game']) params.delete(key);
    if (route.kind === 'article') params.set('article', route.slug);
    else if (route.kind === 'author') params.set('author', route.slug);
    else if (route.kind === 'video') params.set('video', route.slug);
    else if (route.kind === 'game') params.set('game', route.gameId);
    const query = params.toString();
    const next = `${window.location.pathname}${window.location.search}${query ? `#${query}` : ''}`;
    window.history.replaceState(null, '', next);
  }, [route]);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [data, setData] = useState<CoreData>(emptyData);
  const [liveStatusNow, setLiveStatusNow] = useState(() => Date.now());
  const [coreFreshness, setCoreFreshness] = useState<OfflineFreshness | null>(null);
  const [editorial, setEditorial] = useState<EditorialData>(emptyEditorialData);
  const [editorialFreshness, setEditorialFreshness] = useState<OfflineFreshness | null>(null);
  const [editorialLoading, setEditorialLoading] = useState(false);
  const [editorialError, setEditorialError] = useState('');
  const [athletics, setAthletics] = useState<AthleticsData>({ athletes: [], stats: [], standings: [], rankings: [] });
  const [athleticsLoading, setAthleticsLoading] = useState(false);
  const [athleticsError, setAthleticsError] = useState('');
  const [followedSchools, setFollowedSchools] = useState<Set<string>>(new Set());
  const [followedTeams, setFollowedTeams] = useState<Set<string>>(new Set());
  const [followedSports, setFollowedSports] = useState<Set<string>>(new Set());
  const [dataLoading, setDataLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [dataError, setDataError] = useState('');
  const [notice, setNotice] = useState('');
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [platformModules, setPlatformModules] = useState<Record<string, boolean>>({ scores: true, newsroom: true, watch: true, athletics: true, community: true });
  const moduleEnabled = (moduleKey: string) => platformModules[moduleKey] !== false;
  const athleticsStaff = profile?.role === 'owner' || profile?.role === 'admin' || profile?.role === 'editor';

  const refreshData = useCallback(async (showSpinner = false) => {
    if (demoMode) {
      setData(demoCore);
      setRefreshing(false);
      setCoreFreshness(null);
      setDataError('');
      return;
    }
    if (!supabase) return;
    if (showSpinner) setDataLoading(true);
    try {
      const result = await fetchCoreDataWithOfflineFallback(supabase);
      setData(result.data);
      setCoreFreshness({ source: result.source, cachedAt: result.cachedAt });
      setDataError('');
    } catch (error) {
      setDataError(`Could not load SouthGa+ data: ${errorMessage(error)}`);
    } finally {
      if (showSpinner) setDataLoading(false);
      setRefreshing(false);
    }
  }, []);

  const reloadPlatformModules = useCallback(async () => {
    if (demoMode) return;
    if (!supabase) return;
    try {
      setPlatformModules(await fetchPlatformModules(supabase));
    } catch (error) {
      setNotice(`Platform module settings could not be loaded: ${errorMessage(error)}`);
    }
  }, []);

  useEffect(() => { void reloadPlatformModules(); }, [reloadPlatformModules]);

  const refreshEditorial = useCallback(async (showSpinner = false) => {
    if (demoMode) {
      setEditorial(demoEditorial);
      setEditorialFreshness(null);
      setEditorialError('');
      return;
    }
    if (!supabase) return;
    if (showSpinner) setEditorialLoading(true);
    try {
      const result = await fetchEditorialDataWithOfflineFallback(supabase, user?.id);
      setEditorial(result.data);
      setEditorialFreshness({ source: result.source, cachedAt: result.cachedAt });
      setEditorialError('');
    } catch (error) {
      setEditorialError(`Could not load newsroom and Watch: ${errorMessage(error)}`);
    } finally {
      if (showSpinner) setEditorialLoading(false);
    }
  }, [user?.id]);

  const refreshAthletics = useCallback(async (showSpinner = false) => {
    if (demoMode) {
      setAthletics(demoAthletics);
      setAthleticsError('');
      return;
    }
    if (!supabase) return;
    if (showSpinner) setAthleticsLoading(true);
    try {
      const next = await fetchAthleticsData(supabase, athleticsStaff);
      setAthletics(next);
      setAthleticsError('');
    } catch (error) {
      setAthleticsError(`Could not load athlete and records data: ${errorMessage(error)}`);
    } finally {
      if (showSpinner) setAthleticsLoading(false);
    }
  }, [athleticsStaff]);

  useEffect(() => {
    void refreshEditorial(true);
  }, [refreshEditorial]);

  useEffect(() => {
    void refreshAthletics(true);
  }, [refreshAthletics]);

  useEffect(() => { setLiveStatusNow(Date.now()); }, [data.games]);

  useEffect(() => {
    const nextExpiry = data.games
      .filter((game) => game.status === 'live' && game.published && game.updated_at)
      .map((game) => Date.parse(game.updated_at!) + LIVE_SCORE_STALE_AFTER_MS + 1_000)
      .filter((timestamp) => Number.isFinite(timestamp) && timestamp > Date.now())
      .sort((left, right) => left - right)[0];
    if (!nextExpiry) return;
    const timer = setTimeout(() => setLiveStatusNow(Date.now()), Math.max(0, nextExpiry - Date.now()));
    return () => clearTimeout(timer);
  }, [data.games, liveStatusNow]);

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    void refreshData(true);
    // Realtime bursts (a score save writes the game row plus period rows) are
    // debounced into one trailing refresh instead of refetching per event.
    let realtimeTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRealtimeRefresh = () => {
      if (realtimeTimer) clearTimeout(realtimeTimer);
      realtimeTimer = setTimeout(() => { realtimeTimer = null; void refreshData(); }, 300);
    };
    const channel = client
      .channel('southgaplus-scoreboard')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'games' }, scheduleRealtimeRefresh)
      .subscribe();
    return () => {
      if (realtimeTimer) clearTimeout(realtimeTimer);
      void client.removeChannel(channel);
    };
  }, [refreshData]);

  const handleAlertLink = useCallback((url: unknown) => {
    if (typeof url !== 'string' || !url.trim()) {
      setActiveTab('home');
      setRoute({ kind: 'tab', tab: 'home' });
      return;
    }
    const trimmed = url.trim();
    if (trimmed.startsWith('southgaplus://')) {
      try {
        const parsed = new URL(trimmed);
        const target = parsed.hostname.toLowerCase();
        const slug = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
        if (slug && ['article', 'author', 'video', 'game'].includes(target)) {
          setActiveTab(target === 'video' ? 'watch' : target === 'game' ? 'scores' : 'home');
          if (target === 'article') setRoute({ kind: 'article', slug });
          if (target === 'author') setRoute({ kind: 'author', slug });
          if (target === 'video') setRoute({ kind: 'video', slug });
          if (target === 'game') setRoute({ kind: 'game', gameId: slug });
          return;
        }
      } catch {
        // Fall through to the unsupported-link message.
      }
      setNotice('This alert link could not be opened.');
      return;
    }
    if (/^https:\/\//i.test(trimmed)) {
      void Linking.openURL(trimmed).catch(() => setNotice('This alert link could not be opened.'));
      return;
    }
    setNotice('This alert link is not supported.');
  }, []);

  const refreshInAppNotifications = useCallback(async (showNew = false): Promise<InAppNotification[]> => {
    const client = supabase;
    if (!client || !user) {
      setInAppNotifications([]);
      setUnreadAlerts(0);
      return [];
    }
    try {
      const rows = await fetchInAppNotifications(client, user.id, 30);
      setInAppNotifications(rows);
      setUnreadAlerts(rows.filter((row) => !row.read_at).length);
      if (Platform.OS === 'web') {
        if (!showNew || !alertsPrimedRef.current) {
          rows.forEach((row) => seenAlertIdsRef.current.add(row.id));
          alertsPrimedRef.current = true;
        } else {
          const fresh = rows.filter((row) => !row.read_at && !seenAlertIdsRef.current.has(row.id));
          rows.forEach((row) => seenAlertIdsRef.current.add(row.id));
          if (fresh.length) {
            const latest = fresh[0];
            const shown = showBrowserAlert(latest, () => handleAlertLink(latest.link_url));
            if (!shown) setNotice(`New alert · ${latest.title}`);
          }
        }
      }
      return rows;
    } catch {
      return [];
    }
  }, [handleAlertLink, user?.id]);

  useEffect(() => {
    alertsPrimedRef.current = false;
    seenAlertIdsRef.current.clear();
    if (!supabase || !user) {
      setInAppNotifications([]);
      setUnreadAlerts(0);
      return;
    }
    void refreshInAppNotifications(false);
    const timer = setInterval(() => { void refreshInAppNotifications(true); }, 30_000);
    const onFocus = () => { void refreshInAppNotifications(true); };
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') void refreshInAppNotifications(true);
    };
    if (Platform.OS === 'web' && typeof window !== 'undefined') window.addEventListener('focus', onFocus);
    if (Platform.OS === 'web' && typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(timer);
      if (Platform.OS === 'web' && typeof window !== 'undefined') window.removeEventListener('focus', onFocus);
      if (Platform.OS === 'web' && typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [user?.id, refreshInAppNotifications]);

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    setAuthRefreshActive(true);
    const appStateSubscription = subscribeToAppState();
    const { data: authSubscription } = client.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null);
      if (event === 'PASSWORD_RECOVERY') setRecoveryMode(true);
      if (event === 'SIGNED_OUT') setRecoveryMode(false);
    });
    void client.auth.getSession().then(({ data: sessionData }) => {
      setUser(sessionData.session?.user ?? null);
    });

    const completeAuthLink = async (url: string) => {
      try {
        const parsed = new URL(url);
        const fragment = new URLSearchParams(parsed.hash.replace(/^#/, ''));
        if (parsed.protocol === 'southgaplus:') {
          const target = parsed.hostname.toLowerCase();
          const slug = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
          if (slug && ['article', 'author', 'video', 'game'].includes(target)) {
            setActiveTab(target === 'video' ? 'watch' : target === 'game' ? 'scores' : 'home');
            if (target === 'article') setRoute({ kind: 'article', slug });
            if (target === 'author') setRoute({ kind: 'author', slug });
            if (target === 'video') setRoute({ kind: 'video', slug });
            if (target === 'game') setRoute({ kind: 'game', gameId: slug });
            return;
          }
        }
        const queryType = parsed.searchParams.get('type') || fragment.get('type');
        if (queryType === 'recovery' || parsed.pathname.includes('reset')) setRecoveryMode(true);
        const code = parsed.searchParams.get('code');
        if (code) {
          const { error } = await client.auth.exchangeCodeForSession(code);
          if (error) setNotice(error.message);
          return;
        }
        const accessToken = parsed.searchParams.get('access_token') || fragment.get('access_token');
        const refreshToken = parsed.searchParams.get('refresh_token') || fragment.get('refresh_token');
        if (accessToken && refreshToken) {
          const { error } = await client.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
          if (error) setNotice(error.message);
        }
      } catch {
        setNotice('The authentication link could not be opened. Request a new link and try again.');
      }
    };
    const openAlertDestination = (url: unknown) => {
      handleAlertLink(url);
    };
    const handleNotificationResponse = (response: Notifications.NotificationResponse) => {
      const data = response.notification.request.content.data ?? {};
      openAlertDestination(data.link_url ?? data.url);
    };
    const notificationSubscription = Notifications.addNotificationResponseReceivedListener(handleNotificationResponse);
    void Notifications.getLastNotificationResponseAsync().then((response) => {
      if (!response) return;
      handleNotificationResponse(response);
      return Notifications.clearLastNotificationResponseAsync();
    }).catch(() => undefined);
    void Linking.getInitialURL().then((url) => { if (url) void completeAuthLink(url); });
    const linkSubscription = Linking.addEventListener('url', ({ url }) => { void completeAuthLink(url); });

    return () => {
      authSubscription.subscription.unsubscribe();
      notificationSubscription.remove();
      linkSubscription.remove();
      appStateSubscription?.remove();
      setAuthRefreshActive(false);
    };
  }, [handleAlertLink]);

  useEffect(() => {
    if (user) setGuestMode(false);
  }, [user?.id]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof localStorage === 'undefined') return;
    if (route.kind === 'owner') return;
    if (booted && user && profile?.id === user.id && !recoveryMode && !guestMode
      && followedSchools.size === 0 && followedTeams.size === 0 && followedSports.size === 0
      && !localStorage.getItem('southgaplus.onboarding-done') && !onboardingShownRef.current) {
      onboardingShownRef.current = true;
      setActiveTab('home');
      setRoute({ kind: 'onboarding' });
    }
  }, [booted, user, profile?.id, recoveryMode, guestMode, followedSchools.size, followedTeams.size, followedSports.size, route.kind]);

  const finishOnboarding = (skipped: boolean) => {
    try {
      if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
        localStorage.setItem('southgaplus.onboarding-done', skipped ? 'skipped' : 'done');
      }
    } catch {
      // Storage may be unavailable; onboarding simply offers itself again next visit.
    }
    selectTab('home');
  };

  useEffect(() => {
    if (!recoveryMode) return;
    setActiveTab('profile');
    setRoute({ kind: 'tab', tab: 'profile' });
  }, [recoveryMode]);

  useEffect(() => {
    if (!supabase || !user) {
      setProfile(null);
      setFollowedSchools(new Set());
      setFollowedTeams(new Set());
      setFollowedSports(new Set());
      return;
    }
    let alive = true;
    void Promise.all([fetchProfile(supabase, user.id), fetchAffinities(supabase, user.id)])
      .then(([nextProfile, affinities]) => {
        if (!alive) return;
        setProfile(nextProfile);
        setFollowedSchools(affinities.schools);
        setFollowedTeams(affinities.teams);
        setFollowedSports(affinities.sports);
      })
      .catch((error) => {
        if (alive) setNotice(`Account details could not be loaded: ${errorMessage(error)}`);
      });
    return () => { alive = false; };
  }, [user?.id]);

  const selectTab = (tab: Tab) => {
    setActiveTab(tab);
    setRoute({ kind: 'tab', tab });
    setNotice('');
  };
  const showNewsroom = (articleId?: string) => {
    if (!moduleEnabled('newsroom')) { setNotice('The newsroom module is temporarily unavailable.'); return; }
    const editSlug = articleId ? editorial.articles.find((article) => article.id === articleId)?.slug : undefined;
    setActiveTab('home');
    setRoute({ kind: 'newsroom', editSlug });
  };
  const showEditorialAI = (returnTo: 'newsroom' | 'owner') => {
    if (!user || !['owner', 'admin', 'editor'].includes(profile?.role ?? '')) {
      setNotice('SouthGa AI is restricted to authorized editorial staff.');
      return;
    }
    setActiveTab(returnTo === 'owner' ? 'profile' : 'home');
    setRoute({ kind: 'editorial-ai', returnTo });
  };
  const openAIDraftInNewsroom = async (slug: string) => {
    if (!moduleEnabled('newsroom')) { setNotice('The newsroom module is temporarily unavailable.'); return; }
    await refreshEditorial(true);
    setActiveTab('home');
    setRoute({ kind: 'newsroom', editSlug: slug });
  };
  const showAthletics = (target?: AthleticsTarget) => {
    if (!moduleEnabled('athletics')) { setNotice('The athletics module is temporarily unavailable.'); return; }
    setActiveTab('schools');
    setRoute({ kind: 'athletics', target });
  };
  const showCommunity = (schoolId?: string) => {
    if (!moduleEnabled('community')) { setNotice('The regional history and community module is temporarily unavailable.'); return; }
    setActiveTab('schools');
    setRoute({ kind: 'community', schoolId });
  };
  const showArticle = (slug: string) => { setActiveTab('home'); setRoute({ kind: 'article', slug }); };
  const showAuthor = (slug: string) => { setActiveTab('home'); setRoute({ kind: 'author', slug }); };
  const showVideo = (slug: string) => { setActiveTab('watch'); setRoute({ kind: 'video', slug }); };
  const showOwnerCenter = () => {
    if (!user || profile?.role !== 'owner') { setNotice('Owner access is required to open the control center.'); return; }
    setActiveTab('profile');
    setRoute({ kind: 'owner' });
  };
  const requestSignIn = () => selectTab('profile');
  const showAlertCenter = () => {
    if (!user) { requestSignIn(); return; }
    setActiveTab('profile');
    setRoute({ kind: 'alerts' });
  };
  const showGame = (gameId: string) => setRoute({ kind: 'game', gameId });
  const selectedGame = route.kind === 'game' || route.kind === 'score' ? data.games.find((game) => game.id === route.gameId) : undefined;
  const selectedArticle = route.kind === 'article' ? editorial.articles.find((article) => article.slug === route.slug) : undefined;
  const selectedAuthor = route.kind === 'author' ? editorial.authors.find((author) => author.slug === route.slug) : undefined;
  const selectedVideo = route.kind === 'video' ? editorial.videos.find((video) => video.slug === route.slug) : undefined;
  const staff = canEnterScores(profile);
  const editorialStaff = profile?.role === 'owner' || profile?.role === 'admin' || profile?.role === 'editor';

  const onToggleSchool = async (school: School) => {
    if (!supabase || !user) return requestSignIn();
    const wasFollowing = followedSchools.has(school.id);
    try {
      await toggleSchoolFollow(supabase, user.id, school.id, wasFollowing);
      setFollowedSchools((current) => {
        const next = new Set(current);
        if (wasFollowing) next.delete(school.id); else next.add(school.id);
        return next;
      });
    } catch (error) {
      setNotice(`Could not update school follow: ${errorMessage(error)}`);
    }
  };

  const onToggleTeam = async (team: Team) => {
    if (!supabase || !user) return requestSignIn();
    const wasFollowing = followedTeams.has(team.id);
    try {
      await toggleFavorite(supabase, user.id, 'team', team.id, wasFollowing);
      setFollowedTeams((current) => {
        const next = new Set(current);
        if (wasFollowing) next.delete(team.id); else next.add(team.id);
        return next;
      });
    } catch (error) {
      setNotice(`Could not update team follow: ${errorMessage(error)}`);
    }
  };

  const onToggleSport = async (sport: Sport) => {
    if (!supabase || !user) return requestSignIn();
    const wasFollowing = followedSports.has(sport.id);
    try {
      await toggleFavorite(supabase, user.id, 'sport', sport.id, wasFollowing);
      setFollowedSports((current) => {
        const next = new Set(current);
        if (wasFollowing) next.delete(sport.id); else next.add(sport.id);
        return next;
      });
    } catch (error) {
      setNotice(`Could not update sport follow: ${errorMessage(error)}`);
    }
  };

  const onSaveScore = async (payload: {
    gameId: string;
    homeScore: number;
    awayScore: number;
    status: string;
    periodLabel: string;
    periods: Array<{ period_number: number; period_name: string; home_score: number; away_score: number }>;
  }) => {
    if (!supabase || !staff || !moduleEnabled('scores')) throw new Error('Score entry is unavailable or your account is not authorized.');
    await saveManualScore(supabase, payload);
    await refreshData();
    setRoute({ kind: 'game', gameId: payload.gameId });
    setNotice('Score saved. This update is labeled manual.');
  };

  const onOpenMediaSource = async (video: Video) => {
    if (video.rights_status !== 'authorized' || !video.source_url.startsWith('https://')) {
      setNotice('This source is not marked as authorized and cannot be opened from SouthGa Watch.');
      return;
    }
    if (video.visibility !== 'public' && !editorialStaff) {
      setNotice('This video is private.');
      return;
    }
    try {
      if (Platform.OS !== 'web' || !video.source_url.startsWith(clipBase)) await Linking.openURL(await playableUrl(video.source_url));
      if (supabase && user) {
        const existing = editorial.watchHistory.find((item) => item.video_id === video.id);
        await recordVideoOpen(supabase, user.id, video.id, existing?.open_count ?? 0);
        await refreshEditorial();
      }
    } catch (error) {
      setNotice(`Could not open the authorized source: ${errorMessage(error)}`);
    }
  };

  const signOut = async () => {
    if (!supabase) return;
    let pushTokenCleanupFailed = false;
    if (Platform.OS === 'web') {
      await unregisterBrowserAlertDevice(supabase).catch(() => { pushTokenCleanupFailed = true; });
    } else {
      try {
        const token = await SecureStore.getItemAsync('southgaplus.expo-push-token');
        if (token) await unregisterPushDevice(supabase, token);
      } catch {
        pushTokenCleanupFailed = true;
      } finally {
        await SecureStore.deleteItemAsync('southgaplus.expo-push-token').catch(() => undefined);
      }
    }
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    setNotice(pushTokenCleanupFailed
      ? 'You have signed out. This device could not reach the server to unregister its push token.'
      : 'You have signed out.');
  };

  const openScoreDesk = () => {
    if (!staff) {
      setNotice('Score entry is restricted to authorized staff accounts.');
      return;
    }
    if (!moduleEnabled('scores')) {
      setNotice('The scores module is temporarily unavailable.');
      return;
    }
    selectTab('scores');
  };
  const openOwnerScore = (gameId?: string) => {
    if (!gameId) { openScoreDesk(); return; }
    if (!staff || !moduleEnabled('scores')) { openScoreDesk(); return; }
    setActiveTab('scores');
    setRoute({ kind: 'score', gameId });
  };
  const openOwnerVideo = (videoId?: string) => {
    if (!videoId) { selectTab('watch'); return; }
    const video = editorial.videos.find((item) => item.id === videoId);
    if (video) showVideo(video.slug);
    else setNotice('That video is not available in the loaded editorial records. Refresh and try again.');
  };

  const goBackToTab = () => setRoute({ kind: 'tab', tab: activeTab });
  const goBackToNewsroom = () => setRoute({ kind: 'newsroom' });

  let screen: React.ReactNode;
  if (route.kind === 'game') {
    screen = moduleEnabled('scores') ? (
      <GameDetailScreen
        game={selectedGame}
        canScore={staff}
        user={user}
        onBack={goBackToTab}
        onEdit={() => staff ? setRoute({ kind: 'score', gameId: route.gameId }) : setNotice('Score entry is restricted to authorized staff accounts.')}
        onSignIn={requestSignIn}
      />
    ) : <DisabledModuleScreen name="Scores" onBack={goBackToTab} />;
  } else if (route.kind === 'score') {
    screen = !moduleEnabled('scores') ? <DisabledModuleScreen name="Scores" onBack={goBackToTab} /> : staff ? (
      <ScoreEntryScreen game={selectedGame} onBack={goBackToTab} onSave={onSaveScore} />
    ) : (
      <ScrollPage>
        <ScreenHeading eyebrow="SECURE ACCESS" title="Score desk" />
        <EmptyState title="Authorized staff only" detail="Your account does not have score-entry permission. Database policies also reject unauthorized writes." action="Return to scoreboard" onAction={goBackToTab} />
      </ScrollPage>
    );
  } else if (route.kind === 'newsroom') {
    screen = (
      <NewsroomScreen
        editorial={editorial}
        user={user}
        role={profile?.role}
        authorName={profile?.display_name || user?.email?.split('@')[0] || 'SouthGa+ Staff'}
        initialEditSlug={route.editSlug}
        onArticle={showArticle}
        onAuthor={showAuthor}
        onOpenAI={() => showEditorialAI('newsroom')}
        onBack={goBackToTab}
        onChanged={() => refreshEditorial(true)}
      />
    );
  } else if (route.kind === 'article') {
    screen = (
      <ArticleScreen
        article={selectedArticle}
        author={editorial.authors.find((author) => author.id === selectedArticle?.author_id)}
        related={editorial.articles.filter((article) => article.status === 'published' && article.id !== selectedArticle?.id)}
        canManage={editorialStaff}
        onBack={goBackToTab}
        onAuthor={showAuthor}
        onArticle={showArticle}
        onChanged={() => { void refreshEditorial(true); }}
      />
    );
  } else if (route.kind === 'author') {
    screen = (
      <AuthorScreen
        author={selectedAuthor}
        articles={editorial.articles.filter((article) => article.status === 'published')}
        onBack={goBackToTab}
        onArticle={showArticle}
      />
    );
  } else if (route.kind === 'video') {
    screen = (
      <VideoScreen
        video={selectedVideo}
        canManage={editorialStaff}
        onBack={goBackToTab}
        onOpenMedia={(video) => { void onOpenMediaSource(video); }}
        onChanged={() => { void refreshEditorial(true); }}
      />
    );
  } else if (route.kind === 'athletics') {
    screen = moduleEnabled('athletics') ? (
      <AthleticsScreen
        athletics={athletics}
        core={data}
        user={user}
        role={profile?.role}
        initialSection={route.target?.section}
        initialRecordId={route.target?.recordId}
        onBack={goBackToTab}
        onGame={showGame}
        onChanged={() => { void refreshAthletics(true); void refreshData(); }}
      />
    ) : <DisabledModuleScreen name="Athletics" onBack={goBackToTab} />;
  } else if (route.kind === 'community') {
    screen = moduleEnabled('community') ? <RegionalHistoryCommunityScreen core={data} user={user} role={profile?.role} initialSchoolId={route.schoolId} followedSchools={followedSchools} onBack={goBackToTab} onSignIn={requestSignIn} onToggleSchool={onToggleSchool} /> : <DisabledModuleScreen name="Community" onBack={goBackToTab} />;
  } else if (route.kind === 'alerts') {
    screen = user ? (
      <AlertCenter
        user={user}
        profile={profile}
        schools={data.schools}
        sports={data.sports}
        notifications={inAppNotifications}
        onRefreshNotifications={() => { void refreshInAppNotifications(false); }}
        onOpenAlertLink={handleAlertLink}
        onRefreshOffline={() => { void refreshData(); void refreshEditorial(true); }}
        onBack={() => setRoute({ kind: 'tab', tab: 'profile' })}
      />
    ) : <ScrollPage><EmptyState title="Sign in to manage alerts" detail="Notification preferences are attached to your SouthGa+ account." action="Back to profile" onAction={() => selectTab('profile')} /></ScrollPage>;
  } else if (route.kind === 'editorial-ai') {
    screen = user ? <EditorialAIScreen user={user} role={profile?.role} onBack={() => setRoute(route.returnTo === 'owner' ? { kind: 'owner' } : { kind: 'newsroom' })} onOpenArticleDraft={(slug) => void openAIDraftInNewsroom(slug)} /> : <ScrollPage><EmptyState title="Editorial staff sign-in required" detail="SouthGa AI is a private workspace for authorized newsroom staff." action="Back to profile" onAction={() => selectTab('profile')} /></ScrollPage>;
  } else if (route.kind === 'owner') {
    screen = (
      <OwnerHQGate
        user={user}
        onBack={() => { void refreshData(); setRoute({ kind: 'tab', tab: 'profile' }); }}
        onSignOut={signOut}
      >
        {user ? (
          <OwnerControlCenter
            user={user}
            editorial={editorial}
            onEditorialChanged={() => refreshEditorial(true)}
            schools={data.schools}
            sports={data.sports}
            teams={data.teams}
            games={data.games}
            athletes={athletics.athletes}
            onBack={() => { void refreshData(); setRoute({ kind: 'tab', tab: 'profile' }); }}
            onSignOut={() => { void signOut(); }}
            onOpenScores={openOwnerScore}
            onOpenNewsroom={showNewsroom}
            onOpenWatch={openOwnerVideo}
            onOpenAthletics={showAthletics}
            onOpenCommunity={() => showCommunity()}
            onOpenAlerts={showAlertCenter}
            onOpenEditorialAI={() => showEditorialAI('owner')}
            onModulesChanged={() => { void reloadPlatformModules(); }}
          />
        ) : null}
      </OwnerHQGate>
    );
  } else if (route.kind === 'search') {
    screen = <UniversalSearchScreen onBack={goBackToTab} onArticle={showArticle} onVideo={showVideo} onAthlete={(athleteId) => showAthletics({ section: 'athletes', recordId: athleteId })} onSchool={(schoolId) => showCommunity(schoolId)} onTeam={(teamId) => showAthletics({ section: 'standings', recordId: teamId })} onSport={() => selectTab('schools')} />;
  } else if (route.kind === 'pickem') {
    screen = <PickEmScreen user={user} onBack={goBackToTab} onSignIn={requestSignIn} />;
  } else if (route.kind === 'season') {
    screen = moduleEnabled('scores') ? <SeasonHubScreen core={data} onGame={showGame} onBack={goBackToTab} /> : <DisabledModuleScreen name="Scores" onBack={goBackToTab} />;
  } else if (route.kind === 'onboarding') {
    screen = (
      <OnboardingScreen
        schools={data.schools}
        sports={data.sports}
        followedSchoolIds={followedSchools}
        followedSportIds={followedSports}
        saving={onboardingSaving}
        onToggleSchool={onToggleSchool}
        onToggleSport={onToggleSport}
        onFinish={() => finishOnboarding(false)}
        onSkip={() => finishOnboarding(true)}
      />
    );
  } else if (route.tab === 'home') {
    screen = <HomeScreen games={data.games} schools={data.schools} user={user} followedSchoolIds={followedSchools} loading={dataLoading} error={dataError} wide={wide} liveNow={liveStatusNow} newsroomEnabled={moduleEnabled('newsroom')} onGame={showGame} onTab={selectTab} onOpenPickEm={() => setRoute({ kind: 'pickem' })} onOpenSeasonHub={() => setRoute({ kind: 'season' })} articles={editorial.articles} authors={editorial.authors} onArticle={showArticle} onNewsroom={showNewsroom} />;
  } else if (route.tab === 'scores') {
    screen = moduleEnabled('scores') ? <ScoresScreen games={data.games} sports={data.sports} seasons={data.seasons} loading={dataLoading} error={dataError} wide={wide} liveNow={liveStatusNow} sponsorExclusions={[...followedSchools]} onGame={showGame} /> : <DisabledModuleScreen name="Scores" onBack={() => selectTab('home')} />;
  } else if (route.tab === 'schools') {
    screen = <DirectoryScreen schools={data.schools} teams={data.teams} sports={data.sports} followedSchools={followedSchools} followedTeams={followedTeams} followedSports={followedSports} user={user} wide={wide} onToggleSchool={onToggleSchool} onToggleTeam={onToggleTeam} onToggleSport={onToggleSport} onSignIn={requestSignIn} onAthletics={showAthletics} onCommunity={showCommunity} athleticsEnabled={moduleEnabled('athletics')} communityEnabled={moduleEnabled('community')} />;
  } else if (route.tab === 'watch') {
    screen = moduleEnabled('watch') ? (
      <WatchScreen
        editorial={editorial}
        user={user}
        role={profile?.role}
        onVideo={showVideo}
        onChanged={() => { void refreshEditorial(true); }}
        excludeSchoolIds={[...followedSchools]}
      />
    ) : <DisabledModuleScreen name="SouthGa Watch" onBack={() => selectTab('home')} />;
  } else {
    screen = (
      <ProfileScreen
        user={user}
        profile={profile}
        recoveryMode={recoveryMode}
        followedCount={followedSchools.size + followedTeams.size + followedSports.size}
        canScore={staff}
        schools={data.schools}
        pushStatus={pushStatus}
        onSignOut={signOut}
        onOpenScoreDesk={openScoreDesk}
        onOpenOwnerCenter={showOwnerCenter}
        onOpenAlerts={showAlertCenter}
        onOpenPickEm={() => setRoute({ kind: 'pickem' })}
        onOpenSeasonHub={() => setRoute({ kind: 'season' })}
        onOpenOwnerHQ={() => setRoute({ kind: 'owner' })}
        onRecoveryComplete={() => setRecoveryMode(false)}
      />
    );
  }

  const onRefresh = () => {
    if (!supabase) {
      setNotice('Connect Supabase in .env before loading live directory and scoreboard data.');
      return;
    }
    setRefreshing(true);
    void refreshData();
    void refreshEditorial(true);
    void refreshAthletics(true);
  };

  const showAuthGate = booted && Platform.OS === 'web' && !user && !guestMode && !recoveryMode;
  const liveOnBoard = currentLiveGames(data.games, liveStatusNow)[0];
  const breakingOnBoard = editorial.articles.find((article) => article.status === 'published' && article.is_breaking);
  const headerTicker = liveOnBoard
    ? `LIVE NOW · ${teamTitle(liveOnBoard.away_team)} ${liveOnBoard.away_score ?? '—'} at ${teamTitle(liveOnBoard.home_team)} ${liveOnBoard.home_score ?? '—'}${liveOnBoard.period_label ? ` · ${liveOnBoard.period_label}` : ''} · ${liveUpdateLabel(liveOnBoard.updated_at!, liveStatusNow)}`
    : breakingOnBoard
      ? `BREAKING · ${breakingOnBoard.title}`
      : '';
  const handleHeaderTicker = liveOnBoard ? () => showGame(liveOnBoard.id) : breakingOnBoard ? () => showArticle(breakingOnBoard.slug) : undefined;

  return (
    <SafeAreaView style={screenStyles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor={palette.background} />
      {showAuthGate && route.kind !== 'owner' ? (
        <AuthScreen
          gate
          recoveryMode={recoveryMode}
          onRecoveryComplete={() => setRecoveryMode(false)}
          onContinueAsGuest={() => setGuestMode(true)}
          onOpenOwnerHQ={() => setRoute({ kind: 'owner' })}
        />
      ) : route.kind === 'owner' && !user ? (
        <OwnerHQGate
          user={null}
          onBack={() => setRoute({ kind: 'tab', tab: 'home' })}
          onSignOut={signOut}
        />
      ) : (
        <View style={screenStyles.appRoot}>
          <View pointerEvents="none" style={screenStyles.ambientBackdrop}>
            <View style={screenStyles.ambientOrbRed} />
            <View style={screenStyles.ambientOrbBlue} />
            <View style={screenStyles.ambientGrid} />
          </View>
          <Header
            onRefresh={onRefresh}
            refreshing={refreshing}
            user={user}
            onProfile={() => selectTab('profile')}
            desktop={desktop}
            activeTab={activeTab}
            onTab={selectTab}
            unreadAlerts={unreadAlerts}
            onAlerts={showAlertCenter}
            onSearch={() => setRoute({ kind: 'search' })}
            ticker={headerTicker}
            tickerTone={liveOnBoard ? 'live' : 'breaking'}
            onTicker={handleHeaderTicker}
          />
          {!supabaseConfigured ? <Feedback text="Supabase connection required: set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env." /> : null}
          {notice ? <Feedback text={notice} onDismiss={() => setNotice('')} /> : null}
          {(coreFreshness || editorialFreshness) && !demoMode ? (
            <View style={screenStyles.freshnessStrip}>
              {coreFreshness ? <Text numberOfLines={1} ellipsizeMode="tail" accessibilityLabel={freshnessLabel('Scores & schedules', coreFreshness)} style={[screenStyles.freshnessText, coreFreshness.source === 'device' && screenStyles.freshnessOffline]}>{compactFreshnessLabel('Scores & schedules', coreFreshness)}</Text> : null}
              {coreFreshness && editorialFreshness ? <Text style={screenStyles.freshnessDivider}>◆</Text> : null}
              {editorialFreshness ? <Text numberOfLines={1} ellipsizeMode="tail" accessibilityLabel={freshnessLabel('Published stories', editorialFreshness)} style={[screenStyles.freshnessText, editorialFreshness.source === 'device' && screenStyles.freshnessOffline]}>{compactFreshnessLabel('Stories', editorialFreshness)}</Text> : null}
            </View>
          ) : null}
          {demoMode ? (
            <View style={screenStyles.demoBanner}>
              <View style={screenStyles.demoBannerDot} />
              <Text style={screenStyles.demoBannerText}>PLACEHOLDER CONTENT — DEMO MODE · NOT LIVE DATA</Text>
              {Platform.OS === 'web' ? (
                <Pressable accessibilityRole="button" accessibilityLabel="Exit demo mode" onPress={() => {
                  try { sessionStorage.removeItem('southgaplus.demo'); sessionStorage.removeItem('southgaplus.demo-auth'); } catch { /* storage unavailable */ }
                  if (typeof window !== 'undefined') window.location.assign('/index.html');
                }} hitSlop={8}>
                  <Text style={screenStyles.demoBannerExit}>EXIT</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={screenStyles.screenBody}>
            <RouteTransition routeKey={JSON.stringify(route)}>{screen}</RouteTransition>
          </KeyboardAvoidingView>
          {!desktop ? <TabBar active={activeTab} onSelect={selectTab} /> : null}
        </View>
      )}
      <BootSplash onFinish={() => setBooted(true)} />
      <ConfirmHost />
    </SafeAreaView>
  );
}

const screenStyles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: palette.background },
  appRoot: { flex: 1, backgroundColor: palette.background, overflow: 'hidden' },
  ambientBackdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, overflow: 'hidden' },
  ambientOrbRed: { position: 'absolute', width: 560, height: 560, borderRadius: 280, backgroundColor: '#FF46550E', top: -300, right: -180 },
  ambientOrbBlue: { position: 'absolute', width: 680, height: 680, borderRadius: 340, backgroundColor: '#4D5EFF0B', bottom: -440, left: -260 },
  ambientGrid: { display: 'none' },
  bootSplash: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 40, backgroundColor: '#05070C', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, overflow: 'hidden' },
  bootGrid: { position: 'absolute', top: 0, bottom: 0, left: '8%', right: '8%', flexDirection: 'row', justifyContent: 'space-around', opacity: 0.5 },
  bootGridLine: { width: 1, height: '100%', backgroundColor: '#FFFFFF09' },
  bootGlowOne: { position: 'absolute', width: 380, height: 380, borderRadius: 190, backgroundColor: '#FF46551C', top: -150, right: -130 },
  bootGlowTwo: { position: 'absolute', width: 420, height: 420, borderRadius: 210, backgroundColor: '#4D5EFF15', bottom: -220, left: -180 },
  bootCornerTop: { position: 'absolute', top: 30, left: 24, right: 24, flexDirection: 'row', alignItems: 'center', gap: 8 },
  bootCornerBottom: { position: 'absolute', bottom: 30, left: 24, right: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  bootDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: palette.accent },
  bootCornerText: { color: '#7E8CA3', fontSize: 8, fontWeight: '800', letterSpacing: 1.8, fontFamily: fonts.mono },
  bootContent: { alignItems: 'center', maxWidth: 440 },
  bootEmblemWrap: { width: 172, height: 172, alignItems: 'center', justifyContent: 'center', marginBottom: 22 },
  bootEmblemHalo: { position: 'absolute', width: 190, height: 190, borderRadius: 95, backgroundColor: '#FF465518', borderWidth: 1, borderColor: '#FF46552C' },
  bootEmblem: { width: 128, height: 128, borderRadius: 34, borderWidth: 1, borderColor: '#33445E', backgroundColor: '#0C1320', alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-3deg' }] },
  bootEmblemCornerTop: { position: 'absolute', top: 14, left: 14, width: 22, height: 4, borderRadius: 2, backgroundColor: palette.accent },
  bootEmblemCornerBottom: { position: 'absolute', bottom: 14, right: 14, width: 22, height: 4, borderRadius: 2, backgroundColor: '#33445E' },
  bootMarkLetters: { flexDirection: 'row', alignItems: 'flex-start', transform: [{ rotate: '3deg' }] },
  bootMarkText: { color: palette.text, fontSize: 49, fontWeight: '900', letterSpacing: -1, fontFamily: fonts.display },
  bootMarkPlus: { color: palette.accent, fontSize: 24, fontWeight: '900', marginTop: 5, marginLeft: 2, fontFamily: fonts.display },
  bootWordmark: { color: palette.text, fontSize: 42, fontWeight: '900', letterSpacing: 2.4, fontFamily: fonts.display },
  bootWordmarkPlus: { color: palette.accent, fontSize: 28, letterSpacing: 0 },
  bootRegion: { color: '#A7B4C8', fontSize: 9, fontWeight: '800', letterSpacing: 4.2, marginTop: 10, fontFamily: fonts.mono },
  bootTagline: { color: palette.accentHot, fontSize: 9, fontWeight: '800', letterSpacing: 1.5, textAlign: 'center', marginTop: 15, fontFamily: fonts.mono },
  bootProgressTrack: { width: 248, maxWidth: '90%', height: 3, borderRadius: 2, backgroundColor: '#1A2740', overflow: 'hidden', marginTop: 28 },
  bootProgressFill: { height: 3, backgroundColor: palette.accent, borderRadius: 2 },
  bootStageRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  bootStageDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: palette.accentHot },
  bootStage: { color: '#8594AB', fontSize: 8, fontWeight: '800', letterSpacing: 1.5, fontFamily: fonts.mono },

  screenBody: { flex: 1 },
  freshnessStrip: { paddingHorizontal: 16, paddingTop: 7, paddingBottom: 3, flexDirection: 'row', flexWrap: 'nowrap', justifyContent: 'center', alignItems: 'center', gap: 8 },
  freshnessText: { color: '#7E8CA3', fontSize: 8, lineHeight: 12, fontFamily: fonts.mono, flexShrink: 1 },
  freshnessDivider: { color: '#39465C', fontSize: 6 },
  freshnessOffline: { color: '#FFD58A' },
  demoBanner: { marginHorizontal: 16, marginTop: 8, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderStyle: 'dashed', borderColor: '#6B5320', backgroundColor: '#191307', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  demoBannerDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: palette.gold },
  demoBannerText: { color: '#FFD98A', fontSize: 8, fontWeight: '900', letterSpacing: 1.4, fontFamily: fonts.mono, flexShrink: 1 },
  demoBannerExit: { color: '#FFD98A', fontSize: 8, fontWeight: '900', letterSpacing: 1.1, textDecorationLine: 'underline', fontFamily: fonts.mono },
  feedback: { marginHorizontal: 16, marginTop: 10, paddingVertical: 11, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: '#5A2E3A', backgroundColor: '#24131B', flexDirection: 'row', alignItems: 'center', gap: 10 },
  feedbackText: { color: '#F4BEC4', fontSize: 11, lineHeight: 17, flex: 1 },
  feedbackClose: { color: '#F4BEC4', fontSize: 21, fontWeight: '300' },
  buttonRow: { flexDirection: 'column', gap: 9, marginTop: 5 },
  buttonRowWide: { flexDirection: 'row', alignItems: 'center' },
  gameGrid: { gap: 12 },
  gameGridWide: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  filterBlock: { gap: 9 },
  filterLabel: { color: '#8C9CB2', fontSize: 8, fontWeight: '900', letterSpacing: 1.3, fontFamily: fonts.mono },
  chipRow: { flexDirection: 'row', gap: 8, paddingVertical: 2 },
  chip: { minHeight:44, justifyContent:'center',borderRadius: 99, paddingHorizontal: 14, paddingVertical: 9, backgroundColor: '#0B111B', borderWidth: 1, borderColor: '#29384F' },
  chipActive: { backgroundColor: '#2B1118', borderColor: '#8A3743' },
  chipText: { color: palette.silver, fontSize: 14, fontWeight: '800', fontFamily: fonts.body },
  chipTextActive: { color: '#FFE1E5' },
  scoreSourceNote: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 13, borderRadius: 14, backgroundColor: '#0B111B', borderWidth: 1, borderColor: '#26354C' },
  scoreSourceIcon: { width: 18, height: 18, borderRadius: 9, overflow: 'hidden', textAlign: 'center', color: palette.silver, borderWidth: 1, borderColor: '#687990', fontSize: 11, fontWeight: '800' },
  scoreSourceText: { color: '#A4B1C4', fontSize: 10, lineHeight: 16, flex: 1, fontFamily: fonts.body },
  schoolMark: { width: 52, height: 52, borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  schoolMarkText: { fontWeight: '900', fontSize: 16, letterSpacing: 0.5, fontFamily: fonts.display },
  directoryGrid: { gap: 12 },
  directoryGridWide: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  directoryCardWide: { width: '48.6%' },
  schoolCard: { gap: 13, padding: 17 },
  schoolCardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  schoolTitleWrap: { flex: 1, minWidth: 0, gap: 4 },
  cardTitle: { color: palette.text, fontSize: 15, fontWeight: '800', fontFamily: fonts.body },
  bodyCopy: { color: palette.muted, fontSize: 14, lineHeight: 21, fontFamily: fonts.body },
  schoolTags: { flexDirection: 'row', gap: 7, flexWrap: 'wrap' },
  inlinePrompt: { padding: 13, borderRadius: 14, borderWidth: 1, borderColor: '#2D3D55', backgroundColor: '#0B111B', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  inlinePromptText: { color: palette.muted, fontSize: 11, flex: 1, lineHeight: 17, fontFamily: fonts.body },
  sportCard: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sportOrb: { width: 46, height: 46, borderRadius: 15, borderWidth: 1, borderColor: '#31435D', backgroundColor: '#121C2C', alignItems: 'center', justifyContent: 'center' },
  sportOrbText: { color: palette.silver, fontSize: 20, fontWeight: '900', fontFamily: fonts.display },
  backLink: { alignSelf: 'flex-start', paddingVertical: 5 },
  backLinkText: { color: palette.silver, fontSize: 9, fontWeight: '900', letterSpacing: 1.1, fontFamily: fonts.mono },
  detailScoreboard: { padding: 20, borderRadius: 24, backgroundColor: '#0B111B', borderWidth: 1, borderColor: '#2B3D58', gap: 18 },
  detailMeta: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', justifyContent: 'center' },
  detailTeamsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 5 },
  detailTeam: { flex: 1, alignItems: 'center', gap: 9, minWidth: 0 },
  detailTeamName: { color: palette.text, fontSize: 13, fontWeight: '800', textAlign: 'center', fontFamily: fonts.body },
  detailTeamSub: { color: palette.muted, fontSize: 8, letterSpacing: 1.1, fontWeight: '900', fontFamily: fonts.mono },
  detailScoreBlock: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  detailScore: { color: palette.text, fontSize: 40, fontWeight: '900', fontVariant: ['tabular-nums'], fontFamily: fonts.display },
  scoreSeparator: { color: '#5E6F88', fontSize: 19 },
  detailVenue: { borderTopWidth: 1, borderTopColor: '#25354D', paddingTop: 14, flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  detailVenueText: { color: palette.muted, fontSize: 10, flexShrink: 1, fontFamily: fonts.body },
  timelineCard: { padding: 14, borderRadius: 16, backgroundColor: '#0B111B', borderWidth: 1, borderColor: '#26354C', gap: 10 },
  timelineRow: { flexDirection: 'row', gap: 8 },
  timelineStep: { flex: 1, alignItems: 'center', gap: 3, paddingVertical: 9, borderRadius: 11, backgroundColor: '#121D2E', borderWidth: 1, borderColor: '#22324A' },
  timelinePeriod: { color: '#8C9CB2', fontSize: 8, fontWeight: '900', letterSpacing: 1, fontFamily: fonts.mono },
  timelineScore: { color: palette.text, fontSize: 13, fontWeight: '900', fontVariant: ['tabular-nums'], fontFamily: fonts.display },
  periodTable: { backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, borderRadius: 16, overflow: 'hidden' },
  periodHeader: { flexDirection: 'row', backgroundColor: '#121D2E', paddingHorizontal: 14, paddingVertical: 12 },
  periodRow: { flexDirection: 'row', paddingHorizontal: 14, paddingVertical: 13, borderTopWidth: 1, borderTopColor: '#202E44' },
  periodCell: { flex: 1, color: palette.silver, textAlign: 'center', fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  periodLabelCell: { flex: 2, textAlign: 'left' },
  periodTeam: { color: palette.text },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#24334A', gap: 12 },
  detailRowLast: { borderBottomWidth: 0, paddingBottom: 1 },
  detailRowLabel: { color: palette.muted, fontSize: 11, fontFamily: fonts.body },
  detailRowValue: { color: palette.text, fontSize: 11, fontWeight: '700', textAlign: 'right', textTransform: 'capitalize', flexShrink: 1, fontFamily: fonts.body },
  formSectionTitle: { color: palette.silver, fontSize: 9, fontWeight: '900', letterSpacing: 1.2, fontFamily: fonts.mono },
  statusOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  scoreInputsRow: { flexDirection: 'row', gap: 10 },
  periodInputs: { gap: 12, borderTopWidth: 1, borderTopColor: '#24334A', paddingTop: 15 },
  periodInputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  periodInputName: { color: palette.silver, fontWeight: '900', fontSize: 11, width: 25, paddingBottom: 15, fontFamily: fonts.mono },
  profileCard: { flexDirection: 'row', alignItems: 'center', gap: 15, padding: 19, backgroundColor: palette.surface, borderRadius: 20, borderWidth: 1, borderColor: '#2A3C57' },
  profileAvatar: { width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center', backgroundColor: '#29141D', borderWidth: 1, borderColor: '#753A47' },
  profileAvatarText: { color: '#FFD7DA', fontSize: 22, fontWeight: '900', fontFamily: fonts.display },
  profileInfo: { flex: 1, gap: 4 },
  profileRole: { marginTop: 4 },
  accountStats: { flexDirection: 'row', gap: 12 },
  requestStatusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingTop: 9, borderTopWidth: 1, borderTopColor: '#25354C' },
  statNumberSmall: { color: palette.text, fontSize: 21, fontWeight: '900', marginBottom: 5, fontFamily: fonts.display },
  authModeRow: { flexDirection: 'row', borderRadius: 14, backgroundColor: '#070C14', borderWidth: 1, borderColor: '#202E44', padding: 5, gap: 4 },
  authMode: { flex: 1, minHeight: 42, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  authModeActive: { backgroundColor: '#27151C' },
  authModeText: { color: '#7F8EA4', fontSize: 9, fontWeight: '900', letterSpacing: 0.9, fontFamily: fonts.mono },
  authModeTextActive: { color: '#FFFFFF' },
  authFinePrint: { color: '#738299', fontSize: 9, lineHeight: 15, fontFamily: fonts.body },
  authFinePrintCompact: { fontSize: 8, lineHeight: 12 },
  headingBar: { width: 34, height: 4, borderRadius: 2, backgroundColor: palette.accent, marginBottom: 9 },

  authScreen: { flex: 1, backgroundColor: '#05070C', overflow: 'hidden', position: 'relative' },
  authScrollView: { flex: 1 },
  authAuraOne: { position: 'absolute', width: 620, height: 620, borderRadius: 310, backgroundColor: '#FF465518', top: -340, right: -180 },
  authAuraTwo: { position: 'absolute', width: 700, height: 700, borderRadius: 350, backgroundColor: '#4D5EFF15', bottom: -470, left: -260 },
  authGridLineOne: { position: 'absolute', top: 0, bottom: 0, left: '33%', width: 1, backgroundColor: '#FFFFFF09' },
  authScroll: { flexGrow: 1, paddingHorizontal: 16, paddingVertical: 24, alignItems: 'center', justifyContent: 'center' },
  authScrollWide: { paddingHorizontal: 36, paddingVertical: 38 },
  authScrollCompact: { paddingHorizontal: 12, paddingVertical: 10, justifyContent: 'flex-start' },
  authShell: { width: '100%', maxWidth: 1160, borderRadius: 28, overflow: 'hidden', borderWidth: 1, borderColor: '#293B56', backgroundColor: '#0A101A' },
  authShellWide: { flexDirection: 'row', minHeight: 680 },
  authShellCompact: { borderRadius: 22 },
  authBrandPanel: { padding: 27, backgroundColor: '#0B1220', gap: 24, overflow: 'hidden', position: 'relative' },
  authBrandPanelWide: { width: '52%', padding: 40, justifyContent: 'space-between', minHeight: 680 },
  authBrandPanelCompact: { paddingHorizontal: 18, paddingVertical: 13, gap: 0 },
  authBrandTop: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  authBrandMark: { width: 40, height: 40, borderRadius: 12, backgroundColor: palette.accent, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 1 },
  authBrandMarkText: { color: '#FFFFFF', fontSize: 19, fontWeight: '900', letterSpacing: -0.4, fontFamily: fonts.display },
  authBrandMarkPlus: { color: '#FFE5E7', fontSize: 11, fontWeight: '900', marginTop: -6 },
  authBrandWordmark: { color: palette.text, fontSize: 20, fontWeight: '900', letterSpacing: 1.3, fontFamily: fonts.display },
  authBrandWordmarkPlus: { color: palette.accent, fontSize: 16 },
  authBrandCaption: { color: '#8998AF', fontSize: 7, fontWeight: '900', letterSpacing: 1.4, marginTop: 2, fontFamily: fonts.mono },
  authBrandMiddle: { gap: 16, marginVertical: 8 },
  authBrandKicker: { color: palette.accentHot, fontSize: 8, fontWeight: '900', letterSpacing: 2, fontFamily: fonts.mono },
  authBrandHeadline: { color: palette.text, fontSize: 48, lineHeight: 48, fontWeight: '900', letterSpacing: -1.2, fontFamily: fonts.display },
  authBrandHeadlineWide: { fontSize: 68, lineHeight: 66, letterSpacing: -1.6 },
  authBrandHeadlineAccent: { color: palette.accent },
  authBrandCopy: { color: '#A8B6CA', fontSize: 13, lineHeight: 21, maxWidth: 460, fontFamily: fonts.body },
  authSignalStack: { gap: 1, borderTopWidth: 1, borderTopColor: '#1F2D43' },
  authSignalItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#1F2D43' },
  authSignalIndex: { color: '#66778F', fontSize: 8, fontWeight: '800', letterSpacing: 1, width: 20, fontFamily: fonts.mono },
  authSignalCopy: { flex: 1, gap: 3 },
  authSignalLabel: { color: '#E1E8F2', fontSize: 10, fontWeight: '900', letterSpacing: 1, fontFamily: fonts.mono },
  authSignalDetail: { color: '#8292A8', fontSize: 10, lineHeight: 15, fontFamily: fonts.body },
  authSignalArrow: { width: 29, height: 29, borderRadius: 10, borderWidth: 1, borderColor: '#2C3E58', alignItems: 'center', justifyContent: 'center', backgroundColor: '#0F1827' },
  authSignalArrowText: { color: palette.accentHot, fontSize: 13, fontWeight: '800' },
  authBrandFooter: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 4 },
  authBrandFooterDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: palette.accent },
  authBrandFooterText: { color: '#7789A1', fontSize: 7, fontWeight: '900', letterSpacing: 1.5, fontFamily: fonts.mono },
  authFormPanel: { padding: 25, backgroundColor: '#0A101A', gap: 19 },
  authFormPanelWide: { width: '48%', paddingHorizontal: 44, paddingVertical: 42, justifyContent: 'center', minHeight: 680 },
  authFormPanelCompact: { paddingHorizontal: 18, paddingVertical: 17, gap: 12 },
  authFormIntro: { gap: 8 },
  authFormIntroCompact: { gap: 4 },
  authFormEyebrow: { color: palette.accentHot, fontSize: 8, fontWeight: '900', letterSpacing: 1.8, fontFamily: fonts.mono },
  authFormTitle: { color: palette.text, fontSize: 34, fontWeight: '900', letterSpacing: -0.8, lineHeight: 37, fontFamily: fonts.display },
  authFormTitleCompact: { fontSize: 29, lineHeight: 32 },
  authFormCopy: { color: '#97A6BB', fontSize: 12, lineHeight: 19, fontFamily: fonts.body },
  authFormCopyCompact: { fontSize: 11, lineHeight: 16 },
  authFields: { gap: 13 },
  authFieldsCompact: { gap: 9 },
  authTextLink: { alignSelf: 'flex-start', paddingVertical: 4 },
  authTextLinkText: { color: '#D4DBE7', fontSize: 9, fontWeight: '900', letterSpacing: 1, fontFamily: fonts.mono },
  authDividerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  authDividerRule: { flex: 1, height: 1, backgroundColor: '#222F45' },
  authDividerText: { color: '#66768D', fontSize: 8, fontWeight: '800', letterSpacing: 1.2, fontFamily: fonts.mono },
  authGuestButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 15, paddingVertical: 13, borderRadius: 14, borderWidth: 1, borderColor: '#2B3D58', backgroundColor: '#0E1726' },
  authGuestButtonCompact: { paddingVertical: 10 },
  authGuestTitle: { color: palette.text, fontSize: 9, fontWeight: '900', letterSpacing: 1, fontFamily: fonts.mono },
  authGuestCopy: { color: '#8D9CB2', fontSize: 10, marginTop: 3, fontFamily: fonts.body },
  authGuestArrow: { color: palette.accentHot, fontSize: 21, fontWeight: '700' },
  authBenefitRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  authBenefitDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: palette.green },
  authBenefitText: { color: '#8D9DB3', fontSize: 10, flex: 1, fontFamily: fonts.body },
  authOwnerLink: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 44, paddingHorizontal: 12, marginTop: 2 },
  authOwnerLinkCompact: { minHeight: 36 },
  authOwnerLinkDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: palette.accentHot },
  authOwnerLinkText: { color: '#A9B7CB', fontSize: 9, fontWeight: '900', letterSpacing: 1.3, fontFamily: fonts.mono },
});
