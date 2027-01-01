import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, View, useWindowDimensions } from 'react-native';
import type { TextStyle, ViewStyle } from 'react-native';
import type { User } from '@supabase/supabase-js';
import { ActionButton, EmptyState, Field, LoadingState, ScrollPage, SectionTitle, Tag, formatDate, palette, styles as ui } from './components';
import { Alert } from './lib/confirm';
import { HypeStudio } from './hype-studio';
import {
  fetchOwnerCatalogData,
  fetchOwnerCenterData,
  fetchOwnerSchools,
  publishOwnerAnnouncement,
  reviewStaffAccessRequest,
  reviewSubmission,
  searchOwnerEntities,
  sendOwnerNotification,
  setMemberRole,
  setPlatformModule,
  updateOwnerBranding,
  upsertOwnerGame,
  upsertOwnerSchool,
  upsertOwnerSeason,
  upsertOwnerSport,
  upsertOwnerTeam,
} from './lib/owner';
import type {
  OwnerAuditEntry,
  OwnerCatalogData,
  OwnerCenterData,
  OwnerGame,
  OwnerGameWrite,
  OwnerSearchResult,
  OwnerSchoolWrite,
  OwnerSeasonWrite,
  OwnerSportWrite,
  OwnerTeam,
  OwnerTeamWrite,
  PlatformModule,
} from './lib/owner';
import { supabase } from './lib/supabase';
import { fetchOwnerEditorialData, setArticleStatus, setVideoRightsStatus, setVideoStatus } from './lib/data';
import type { EditorialData } from './lib/data';
import type { Article, Athlete, EditorialStatus, Game, Profile, Role, School, Sport, Team, Video, VideoRightsStatus } from './types';

type DashboardTab = 'overview' | 'manage' | 'content' | 'hype' | 'approvals' | 'publishing' | 'settings' | 'audit';
type AthleticsOwnerTarget = { section: 'athletes' | 'standings' | 'rankings' | 'records'; recordId: string };
type AnnouncementScope = 'all' | 'region' | 'school';
type SchoolDraft = OwnerSchoolWrite;
type SportDraft = OwnerSportWrite;
type SeasonDraft = OwnerSeasonWrite;
type TeamDraft = OwnerTeamWrite;
type GameDraft = OwnerGameWrite & { status: string };

const roleOptions: Role[] = ['reader', 'admin', 'editor', 'school_admin', 'contributor', 'moderator'];
const levels: Array<{ value: OwnerTeam['level']; label: string }> = [
  { value: 'varsity', label: 'Varsity' },
  { value: 'junior_varsity', label: 'Junior varsity' },
  { value: 'middle_school', label: 'Middle school' },
  { value: 'other', label: 'Other' },
];
const genders: Array<{ value: OwnerTeam['gender']; label: string }> = [
  { value: 'boys', label: 'Boys' },
  { value: 'girls', label: 'Girls' },
  { value: 'coed', label: 'Coed' },
  { value: 'mixed', label: 'Mixed' },
];

function catalogSlug(value: string): string {
  return value.toLocaleLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}
function humanRole(role: string): string {
  return role.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function ChoiceChip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: active }} onPress={onPress} style={[s.chip, active && s.chipActive]}>
      <Text style={[s.chipText, active && s.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

function SmallAction({ label, onPress, danger = false }: { label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={[s.smallAction, danger && s.smallActionDanger]}>
      <Text style={[s.smallActionText, danger && s.smallActionTextDanger]}>{label}</Text>
    </Pressable>
  );
}

function WorkflowCard({ title, detail, onPress, wide }: { title: string; detail: string; onPress: () => void; wide: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.workflowCard, wide && s.workflowCardWide, pressed && s.pressed]}>
      <Text style={s.workflowTitle}>{title}</Text>
      <Text style={s.note}>{detail}</Text>
      <Text style={s.workflowOpen}>OPEN WORKFLOW  →</Text>
    </Pressable>
  );
}

export function OwnerControlCenter({
  user, schools, sports, teams, games, athletes, editorial, onBack, onSignOut, onOpenScores, onOpenNewsroom, onOpenWatch,
  onOpenAthletics, onOpenCommunity, onOpenAlerts, onOpenEditorialAI, onModulesChanged, onEditorialChanged,
}: {
  user: User; schools: School[]; sports: Sport[]; teams: Team[]; games: Game[]; athletes: Athlete[]; editorial: EditorialData;
  onBack: () => void;
  onSignOut?: () => void;
  onOpenScores: (gameId?: string) => void;
  onOpenNewsroom: (storySlug?: string) => void;
  onOpenWatch: (videoId?: string) => void;
  onOpenAthletics: (target?: AthleticsOwnerTarget) => void;
  onOpenCommunity: () => void;
  onOpenAlerts: () => void;
  onOpenEditorialAI: () => void;
  onModulesChanged: () => void;
  onEditorialChanged: () => void | Promise<void>;
}) {
  const [tab, setTab] = useState<DashboardTab>('overview');
  const [data, setData] = useState<OwnerCenterData | null>(null);
  const [catalog, setCatalog] = useState<OwnerCatalogData | null>(null);
  const [allSchools, setAllSchools] = useState<School[]>(schools);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [search, setSearch] = useState('');
  const [searchResults, setSearchResults] = useState<OwnerSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [contentView, setContentView] = useState<'review' | 'all'>('review');
  const [ownerEditorial, setOwnerEditorial] = useState(editorial);
  const [contentSearch, setContentSearch] = useState('');
  const [expandedContentId, setExpandedContentId] = useState<string | null>(null);
  const [peopleQuery, setPeopleQuery] = useState('');
  const [roleDrafts, setRoleDrafts] = useState<Record<string, Role>>({});
  const [scope, setScope] = useState<AnnouncementScope>('all');
  const [selectedSchool, setSelectedSchool] = useState('');
  const [selectedRegion, setSelectedRegion] = useState('');
  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementBody, setAnnouncementBody] = useState('');
  const [notificationTitle, setNotificationTitle] = useState('');
  const [notificationBody, setNotificationBody] = useState('');
  const [notificationLink, setNotificationLink] = useState('');
  const [notificationRecipient, setNotificationRecipient] = useState<string | null>(null);
  const [brandingDraft, setBrandingDraft] = useState({
    siteName: '', tagline: '', primaryColor: '#0A0A0A', accentColor: '#C0C0C0', logoUrl: '',
    breakingEnabled: false, breakingText: '', breakingLink: '',
  });
  const [schoolDraft, setSchoolDraft] = useState<SchoolDraft | null>(null);
  const [sportDraft, setSportDraft] = useState<SportDraft | null>(null);
  const [seasonDraft, setSeasonDraft] = useState<SeasonDraft | null>(null);
  const [teamDraft, setTeamDraft] = useState<TeamDraft | null>(null);
  const [gameDraft, setGameDraft] = useState<GameDraft | null>(null);
  const { width } = useWindowDimensions();
  const wide = width >= 980;

  const load = useCallback(async (showSpinner = true) => {
    if (!supabase) {
      setError('Supabase is not configured. Owner tools require an authenticated server connection.');
      setLoading(false);
      return;
    }
    if (showSpinner) setLoading(true);
    try {
      const [next, managedSchools, nextCatalog, nextEditorial] = await Promise.all([
        fetchOwnerCenterData(supabase), fetchOwnerSchools(supabase), fetchOwnerCatalogData(supabase),
        fetchOwnerEditorialData(supabase, user.id),
      ]);
      setData(next);
      setAllSchools(managedSchools);
      setCatalog(nextCatalog);
      setOwnerEditorial(nextEditorial);
      if (next.branding) {
        setBrandingDraft({
          siteName: next.branding.site_name, tagline: next.branding.tagline,
          primaryColor: next.branding.primary_color, accentColor: next.branding.accent_color,
          logoUrl: next.branding.logo_url ?? '', breakingEnabled: next.branding.breaking_enabled,
          breakingText: next.branding.breaking_text ?? '', breakingLink: next.branding.breaking_link ?? '',
        });
      }
      setError('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The owner workspace could not be loaded.');
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, [user.id]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!supabase || search.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    let alive = true;
    setSearching(true);
    const timer = setTimeout(() => {
      void searchOwnerEntities(supabase!, search).then((rows) => {
        if (alive) setSearchResults(rows);
      }).catch((caught) => {
        if (alive) setMessage(caught instanceof Error ? caught.message : 'Search failed.');
      }).finally(() => { if (alive) setSearching(false); });
    }, 250);
    return () => { alive = false; clearTimeout(timer); };
  }, [search]);

  const run = async (operation: () => PromiseLike<unknown>, success: string): Promise<boolean> => {
    if (busy) return false;
    setBusy(true); setMessage('');
    let succeeded = false;
    try {
      await operation();
      setMessage(success);
      setSchoolDraft(null); setSportDraft(null); setSeasonDraft(null); setTeamDraft(null); setGameDraft(null);
      await load(false);
      if (search.trim().length >= 2 && supabase) setSearchResults(await searchOwnerEntities(supabase, search));
      succeeded = true;
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : 'That owner action could not be completed.');
    } finally { setBusy(false); }
    return succeeded;
  };

  const profileById = useMemo(() => new Map((data?.profiles ?? []).map((profile) => [profile.id, profile])), [data?.profiles]);
  const schoolById = useMemo(() => new Map(allSchools.map((school) => [school.id, school])), [allSchools]);
  const managedSports = catalog?.sports ?? sports;
  const managedSeasons = catalog?.seasons ?? [];
  const managedTeams = catalog?.teams ?? [];
  const managedGames = catalog?.games ?? [];
  const teamById = useMemo(() => new Map(managedTeams.map((team) => [team.id, team])), [managedTeams]);
  const regionNames = useMemo(() => [...new Set(allSchools.map((school) => school.region).filter((region): region is string => !!region))].sort(), [allSchools]);
  const visiblePeople = useMemo(() => (data?.profiles ?? []).filter((profile) =>
    [profile.display_name, profile.email, profile.role].some((value) => (value ?? '').toLocaleLowerCase().includes(peopleQuery.trim().toLocaleLowerCase())),
  ).slice(0, 60), [data?.profiles, peopleQuery]);
  const pendingRequests = (data?.requests ?? []).filter((request) => request.status === 'pending');
  const pendingSubmissions = (data?.submissions ?? []).filter((submission) => submission.status === 'pending');
  const tabs: Array<{ id: DashboardTab; label: string }> = [
    { id: 'overview', label: 'Overview' }, { id: 'manage', label: 'Manage' }, { id: 'content', label: 'Content' }, { id: 'hype', label: 'Hype Studio' },
    { id: 'approvals', label: 'Approvals' }, { id: 'publishing', label: 'Publishing' },
    { id: 'settings', label: 'Settings' }, { id: 'audit', label: 'Audit' },
  ];

  const teamCaption = (teamId: string) => {
    const team = teamById.get(teamId);
    if (!team) return 'Choose a team';
    const school = schoolById.get(team.school_id);
    const sport = managedSports.find((item) => item.id === team.sport_id)?.name;
    const label = team.name?.trim() || `${school?.short_name || school?.name || 'Team'} ${sport || ''}`.trim();
    return `${label} · ${humanRole(team.level)}`;
  };

  const newSportDraft = () => setSportDraft({ id: null, name: '', slug: '', icon: '', sort_order: managedSports.length + 1, season_label: '' });
  const newSeasonDraft = () => setSeasonDraft({ id: null, name: '', slug: '', start_date: '', end_date: '', is_current: false });
  const newTeamDraft = () => setTeamDraft({
    id: null, school_id: allSchools[0]?.id ?? '', sport_id: managedSports[0]?.id ?? '',
    season_id: managedSeasons.find((season) => season.is_current)?.id ?? managedSeasons[0]?.id ?? '',
    name: '', level: 'varsity', gender: 'coed', classification: '',
  });
  const newSchoolDraft = () => setSchoolDraft({
    id: null, name: '', slug: '', short_name: '', city: '', region: '', level: 'high',
    data_status: 'pending', is_active: true, primary_color: null, secondary_color: null, logo_url: null,
  });
  const newGameDraft = () => {
    const seasonId = managedSeasons.find((season) => season.is_current)?.id ?? managedSeasons[0]?.id ?? '';
    const sportId = managedSports[0]?.id ?? '';
    const available = managedTeams.filter((team) => team.season_id === seasonId && team.sport_id === sportId);
    setGameDraft({
      id: null, season_id: seasonId, sport_id: sportId, home_team_id: available[0]?.id ?? '', away_team_id: available[1]?.id ?? '',
      game_date: '', timezone: 'America/New_York', venue: '', venue_city: '', is_neutral_site: false, published: true, status: 'scheduled',
    });
  };

  const openSearchResult = (result: OwnerSearchResult) => {
    switch (result.entity_type) {
      case 'game': {
        const game = managedGames.find((item) => item.id === result.entity_id);
        if (game) setGameDraft({ ...game });
        break;
      }
      case 'story': onOpenNewsroom(result.entity_id); break;
      case 'video': onOpenWatch(result.entity_id); break;
      case 'athlete': onOpenAthletics({ section: 'athletes', recordId: result.entity_id }); break;
      case 'standing': onOpenAthletics({ section: 'standings', recordId: result.entity_id }); break;
      case 'ranking': onOpenAthletics({ section: 'rankings', recordId: result.entity_id }); break;
      case 'record': onOpenAthletics({ section: 'records', recordId: result.entity_id }); break;
      case 'school': {
        const school = allSchools.find((item) => item.id === result.entity_id);
        if (school) setSchoolDraft({
          id: school.id, name: school.name, slug: school.slug, short_name: school.short_name, city: school.city,
          region: school.region ?? null, level: school.level, data_status: school.data_status, is_active: school.is_active,
          primary_color: school.primary_color, secondary_color: school.secondary_color, logo_url: school.logo_url,
        });
        break;
      }
      case 'team': {
        const team = managedTeams.find((item) => item.id === result.entity_id);
        if (team) setTeamDraft({ ...team });
        break;
      }
      case 'sport': {
        const sport = managedSports.find((item) => item.id === result.entity_id);
        if (sport) setSportDraft({ ...sport, id: sport.id, season_label: sport.season_label ?? null });
        break;
      }
      case 'season': {
        const season = managedSeasons.find((item) => item.id === result.entity_id);
        if (season) setSeasonDraft({ ...season });
        break;
      }
    }
  };

  const saveSchool = () => {
    if (!supabase || !schoolDraft) return;
    const input = { ...schoolDraft, name: schoolDraft.name.trim(), slug: schoolDraft.slug.trim() || catalogSlug(schoolDraft.name) };
    if (!input.name || !input.slug) { setMessage('Enter a school name that can create a directory slug.'); return; }
    Alert.alert(input.id ? 'Save school profile?' : 'Add school to the directory?', `${input.name} will be ${input.is_active ? 'active' : 'inactive'} in the directory.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: input.id ? 'Save profile' : 'Add school', onPress: () => void run(() => upsertOwnerSchool(supabase!, input), input.id ? 'School profile updated.' : 'School added to the directory.') },
    ]);
  };
  const saveSport = () => {
    if (!supabase || !sportDraft) return;
    const input = { ...sportDraft, name: sportDraft.name.trim(), slug: sportDraft.slug.trim() || catalogSlug(sportDraft.name) };
    if (!input.name || !input.slug) { setMessage('Enter a sport name that can create a catalog slug.'); return; }
    void run(() => upsertOwnerSport(supabase!, input), 'Sport saved.');
  };
  const saveSeason = () => {
    if (!supabase || !seasonDraft) return;
    const input = { ...seasonDraft, name: seasonDraft.name.trim(), slug: seasonDraft.slug.trim() || catalogSlug(seasonDraft.name), start_date: seasonDraft.start_date?.trim() || null, end_date: seasonDraft.end_date?.trim() || null };
    if (!input.name || !input.slug) { setMessage('Enter a season name that can create a catalog slug.'); return; }
    void run(() => upsertOwnerSeason(supabase!, input), 'Season saved.');
  };
  const saveTeam = () => {
    if (!supabase || !teamDraft) return;
    if (!teamDraft.school_id || !teamDraft.sport_id || !teamDraft.season_id) { setMessage('Choose a school, sport, and season for this team.'); return; }
    const input = { ...teamDraft, name: teamDraft.name?.trim() || null, classification: teamDraft.classification?.trim() || null };
    void run(() => upsertOwnerTeam(supabase!, input), 'Team saved.');
  };
  const saveGame = () => {
    if (!supabase || !gameDraft) return;
    if (!gameDraft.sport_id || !gameDraft.season_id || !gameDraft.home_team_id || !gameDraft.away_team_id) { setMessage('Choose a sport, season, home team, and away team.'); return; }
    if (gameDraft.home_team_id === gameDraft.away_team_id) { setMessage('Choose two different teams.'); return; }
    const parsed = new Date(gameDraft.game_date);
    if (!gameDraft.game_date.trim() || Number.isNaN(parsed.getTime())) { setMessage('Enter the game date and time in ISO format, including the local UTC offset.'); return; }
    const input: OwnerGameWrite = { ...gameDraft, game_date: parsed.toISOString(), timezone: gameDraft.timezone.trim(), venue: gameDraft.venue?.trim() || null, venue_city: gameDraft.venue_city?.trim() || null };
    void run(() => upsertOwnerGame(supabase!, input), gameDraft.id ? 'Game schedule updated.' : 'Scheduled game created.');
  };

  const changeRole = (profile: Profile) => {
    const nextRole = roleDrafts[profile.id] ?? profile.role;
    if (nextRole === profile.role) return;
    Alert.alert('Change member role?', `${profile.display_name || profile.email || 'This member'} will become ${humanRole(nextRole)}.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Change role', onPress: () => { if (supabase) void run(() => setMemberRole(supabase!, profile.id, nextRole), `Role updated to ${humanRole(nextRole)}.`); } },
    ]);
  };
  const decideRequest = (requestId: string, decision: 'approve' | 'reject') => {
    if (!supabase) return;
    void run(() => reviewStaffAccessRequest(supabase!, requestId, decision), decision === 'approve' ? 'Request approved.' : 'Request rejected.');
  };
  const decideSubmission = (submissionId: string, status: 'approved' | 'rejected') => {
    if (!supabase) return;
    void run(() => reviewSubmission(supabase!, submissionId, status), `Submission ${status}.`);
  };
  const changeArticleStatus = (article: Article, status: EditorialStatus, success: string) => {
    if (!supabase) return;
    const publishedAt = status === 'published' ? new Date().toISOString() : status === 'archived' ? article.published_at : null;
    void run(async () => {
      if (status === 'published' && article.status === 'review') {
        await setArticleStatus(supabase!, article.id, 'approved', null);
      }
      await setArticleStatus(supabase!, article.id, status, publishedAt);
    }, success).then((saved) => { if (saved) void onEditorialChanged(); });
  };
  const takeDownArticle = (article: Article) => Alert.alert('Take down this story?', 'It will disappear from the public newsroom and remain in the archive so you can restore it later.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Take down story', style: 'destructive', onPress: () => changeArticleStatus(article, 'archived', 'Story taken down and archived.') },
  ]);
  const changeVideoStatus = (video: Video, status: EditorialStatus, success: string) => {
    if (!supabase) return;
    const publishedAt = status === 'published' ? new Date().toISOString() : status === 'archived' ? video.published_at : null;
    void run(async () => {
      if (status === 'published' && video.status === 'review') {
        await setVideoStatus(supabase!, video.id, 'approved', null);
      }
      await setVideoStatus(supabase!, video.id, status, publishedAt);
    }, success).then((saved) => { if (saved) void onEditorialChanged(); });
  };
  const takeDownVideo = (video: Video) => Alert.alert('Take down this video?', 'It will disappear from public Watch and remain in the archive so you can restore it later.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Take down video', style: 'destructive', onPress: () => changeVideoStatus(video, 'archived', 'Video taken down and archived.') },
  ]);
  const changeVideoRights = (video: Video, status: VideoRightsStatus) => {
    if (!supabase) return;
    const action = status === 'authorized' ? 'Confirm rights are cleared?' : 'Mark this source as denied?';
    const detail = status === 'authorized'
      ? 'Only confirm rights after you have verified permission to publish this video.'
      : 'The video cannot be approved or published while its rights are denied.';
    Alert.alert(action, detail, [
      { text: 'Cancel', style: 'cancel' },
      { text: status === 'authorized' ? 'Confirm rights' : 'Deny rights', style: status === 'denied' ? 'destructive' : 'default', onPress: () => {
        void run(() => setVideoRightsStatus(supabase!, video.id, status), status === 'authorized' ? 'Video rights confirmed.' : 'Video rights marked denied.')
          .then((saved) => { if (saved) void onEditorialChanged(); });
      } },
    ]);
  };
  const submitAnnouncement = () => {
    if (!supabase) return;
    const schoolId = scope === 'school' ? selectedSchool : null;
    const region = scope === 'region' ? selectedRegion : null;
    if ((scope === 'school' && !schoolId) || (scope === 'region' && !region)) { setMessage('Choose a school or region before publishing.'); return; }
    void run(() => publishOwnerAnnouncement(supabase!, { title: announcementTitle, body: announcementBody, schoolId, region, sportId: null }), 'Announcement published.')
      .then((saved) => { if (saved) { setAnnouncementTitle(''); setAnnouncementBody(''); } });
  };
  const submitNotification = () => {
    if (!supabase) return;
    if (notificationTitle.trim().length < 3) { setMessage('Add a notification title.'); return; }
    void run(async () => {
      const count = await sendOwnerNotification(supabase!, {
        title: notificationTitle, body: notificationBody, linkUrl: notificationLink, userId: notificationRecipient,
      });
      setMessage(`In-app notification created for ${count} ${count === 1 ? 'member' : 'members'}.`);
    }, 'Notification sent.').then((saved) => {
      if (saved) { setNotificationTitle(''); setNotificationBody(''); setNotificationLink(''); setNotificationRecipient(null); }
    });
  };
  const toggleModule = (module: PlatformModule) => {
    if (!supabase) return;
    Alert.alert(`${module.enabled ? 'Disable' : 'Enable'} ${module.label}?`, 'This changes whether the module is available to users.', [
      { text: 'Cancel', style: 'cancel' },
      { text: module.enabled ? 'Disable module' : 'Enable module', onPress: () => { void run(async () => { await setPlatformModule(supabase!, module.module_key, !module.enabled); onModulesChanged(); }, `${module.label} ${module.enabled ? 'disabled' : 'enabled'}.`); } },
    ]);
  };
  const saveBranding = () => {
    if (!supabase) return;
    void run(() => updateOwnerBranding(supabase!, brandingDraft), 'Branding settings saved.');
  };

  const renderAuditEntry = (entry: OwnerAuditEntry) => (
    <View key={`audit-${entry.id}`} style={s.activityRow}>
      <View style={s.activityDot} />
      <View style={s.activityText}>
        <Text style={s.activityTitle}>{entry.action.replaceAll('_', ' ')} · {entry.entity}</Text>
        <Text style={s.meta}>{entry.actor_email || 'System action'}{entry.entity_id ? ` · ${entry.entity_id.slice(0, 8)}` : ''}</Text>
        <Text style={s.meta}>{formatDate(entry.created_at)}</Text>
      </View>
    </View>
  );

  const renderPerson = (profile: Profile) => {
    const selectedRole = roleDrafts[profile.id] ?? profile.role;
    const isDesignated = profile.id === user.id || profile.role === 'owner';
    return (
      <View key={profile.id} style={s.card}>
        <View style={s.personHeader}>
          <View style={s.personAvatar}><Text style={s.personAvatarText}>{(profile.display_name || profile.email || 'S').trim().charAt(0).toUpperCase()}</Text></View>
          <View style={s.personText}><Text style={s.cardTitle}>{profile.display_name || profile.email || 'SouthGa+ member'}</Text><Text style={s.meta}>{profile.email || 'Email not listed'}</Text></View>
          <Tag tone={profile.role === 'owner' ? 'live' : 'neutral'}>{humanRole(profile.role).toUpperCase()}</Tag>
        </View>
        {isDesignated ? <Text style={s.note}>Designated owner · Role changes are provisioned in trusted SQL only.</Text> : (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>
              {roleOptions.map((role) => <ChoiceChip key={role} label={humanRole(role)} active={selectedRole === role} onPress={() => setRoleDrafts((current) => ({ ...current, [profile.id]: role }))} />)}
            </ScrollView>
            <ActionButton label={busy ? 'Saving…' : 'Apply role change'} variant="secondary" compact disabled={busy || selectedRole === profile.role} onPress={() => changeRole(profile)} />
          </>
        )}
      </View>
    );
  };

  const renderOverview = () => {
    const snapshot = data?.snapshot;
    const reviewCount = ownerEditorial.articles.filter((article) => article.status === 'review').length + ownerEditorial.videos.filter((video) => video.status === 'review').length;
    const metrics: Array<[string, number | undefined]> = [
      ['MEMBERS', snapshot?.profiles], ['SCHOOLS', snapshot?.active_schools], ['PUBLISHED GAMES', snapshot?.published_games],
      ['STORIES IN REVIEW', snapshot?.stories_in_review], ['VIDEOS IN REVIEW', ownerEditorial.videos.filter((video) => video.status === 'review').length],
      ['ACCESS REQUESTS', snapshot?.pending_access_requests], ['COMMUNITY QUEUE', snapshot?.pending_community_items],
    ];
    return (
      <View style={s.sectionStack}>
        <View style={s.hero}>
          <Text style={ui.eyebrow}>SOUTHGA+ · OWNER CONSOLE</Text>
          <Text style={s.heroTitle}>Platform overview</Text>
          <Text style={s.heroCopy}>Owner-only controls for publishing, access, operations, and review. Every privileged action is rechecked by database functions and policies.</Text>
          <Text style={s.meta}>Signed in as {user.email || 'designated owner'} · Server authorization confirmed</Text>
        </View>
        <View style={s.reviewBanner}>
          <View style={s.reviewBannerText}>
            <Text style={s.reviewBannerCount}>{reviewCount}</Text>
            <Text style={s.reviewBannerLabel}>{reviewCount === 1 ? 'story or video needs review' : 'stories and videos need review'}</Text>
          </View>
          <Pressable accessibilityRole="button" onPress={() => setTab('content')} style={({ pressed }) => [s.reviewButton, pressed && s.pressed]}>
            <Text style={s.reviewButtonText}>Open review queue</Text>
          </Pressable>
        </View>
        <View style={s.metricGrid}>{metrics.map(([label, value]) => (
          <View key={label} style={s.metricCard}><Text style={s.metricValue}>{value ?? '—'}</Text><Text style={s.metricLabel}>{label}</Text></View>
        ))}</View>
        <View style={s.card}>
          <SectionTitle title="Operational queues" />
          {([
            ['Stories and videos awaiting review', ownerEditorial.articles.filter((article) => article.status === 'review').length + ownerEditorial.videos.filter((video) => video.status === 'review').length, () => setTab('content')],
            ['Public submissions', snapshot?.pending_submissions ?? 0, () => setTab('approvals')],
            ['Open community reports', snapshot?.open_community_reports ?? 0, onOpenCommunity],
            ['Pending access requests', snapshot?.pending_access_requests ?? 0, () => setTab('approvals')],
            ['Published stories / videos', `${snapshot?.published_stories ?? 0} / ${snapshot?.published_videos ?? 0}`, () => setTab('manage')],
          ] as Array<[string, string | number, () => void]>).map(([label, value, action], index, list) => (
            <Pressable key={label} accessibilityRole="button" onPress={action} style={[s.queueRow, index === list.length - 1 && s.queueRowLast]}>
              <Text style={s.queueLabel}>{label}</Text><Text style={s.queueCount}>{value}</Text>
            </Pressable>
          ))}
        </View>
        <View>
          <SectionTitle title="Open a workflow" />
          <View style={[s.workflowGrid, wide && s.workflowGridWide]}>
            <WorkflowCard title="Score desk" detail="Schedule and score updates" onPress={() => onOpenScores()} wide={wide} />
            <WorkflowCard title="Newsroom" detail="Review, publish, schedule" onPress={() => onOpenNewsroom()} wide={wide} />
            <WorkflowCard title="SouthGa Watch" detail="Video rights and publishing" onPress={() => onOpenWatch()} wide={wide} />
            <WorkflowCard title="Athletics" detail="Athletes, stats, standings" onPress={() => onOpenAthletics()} wide={wide} />
            <WorkflowCard title="Community" detail="Moderation and safety" onPress={onOpenCommunity} wide={wide} />
            <WorkflowCard title="Alerts & offline" detail="Schedule targeted alerts and manage push" onPress={onOpenAlerts} wide={wide} />
            <WorkflowCard title="SouthGa AI" detail="Private drafts for human editorial review" onPress={onOpenEditorialAI} wide={wide} />
          </View>
        </View>
        <View>
          <SectionTitle title="Recent platform activity" action="VIEW AUDIT" onAction={() => setTab('audit')} />
          {data?.audit.slice(0, 6).map(renderAuditEntry)}
          {!data?.audit.length ? <Text style={s.note}>No audited platform changes yet.</Text> : null}
        </View>
      </View>
    );
  };

  const renderManage = () => (
    <View style={s.sectionStack}>
      <Text style={ui.eyebrow}>PLATFORM SEARCH</Text>
      <Text style={[ui.screenTitle, s.screenTitle]}>Manage data</Text>
      <Field label="SEARCH PLATFORM DATA" value={search} onChangeText={setSearch} placeholder="School, sport, season, matchup, story, or athlete" autoCapitalize="none" />
      <View style={s.actionRow}>
        <ActionButton label="Add school" variant="secondary" compact onPress={newSchoolDraft} />
        <ActionButton label="Add sport" variant="secondary" compact onPress={newSportDraft} />
        <ActionButton label="Add season" variant="secondary" compact onPress={newSeasonDraft} />
        <ActionButton label="Add team" variant="secondary" compact onPress={newTeamDraft} />
        <ActionButton label="Add scheduled game" compact onPress={newGameDraft} />
      </View>
      {searching ? <ActivityIndicator color={palette.accent} /> : null}
      {search.trim().length > 1 ? searchResults.length ? searchResults.map((result) => (
        <View key={`${result.entity_type}-${result.entity_id}`} style={s.card}>
          <View style={s.personHeader}><View style={s.personText}><Text style={s.cardTitle}>{result.title}</Text><Text style={s.meta}>{result.detail || humanRole(result.entity_type)} · {result.status}</Text></View><Tag>{result.entity_type.toUpperCase()}</Tag></View>
          <ActionButton label="Open record" variant="secondary" compact onPress={() => openSearchResult(result)} />
        </View>
      )) : <EmptyState title="No matching records" detail="Try another name, school, or content phrase." /> : <EmptyState title="Search the platform" detail="Enter at least two characters to search active and inactive records, drafts, and published content." />}

      {schoolDraft ? (
        <View style={s.card}>
          <View style={s.personHeader}><Text style={s.cardTitle}>{schoolDraft.id ? 'Edit school profile' : 'Add school profile'}</Text><SmallAction label="Close" onPress={() => setSchoolDraft(null)} /></View>
          <Field label="SCHOOL NAME" value={schoolDraft.name} onChangeText={(name) => setSchoolDraft((current) => current ? { ...current, name, slug: current.id ? current.slug : catalogSlug(name) } : current)} maxLength={120} />
          <Field label="DIRECTORY SLUG" value={schoolDraft.slug} onChangeText={(slug) => setSchoolDraft((current) => current ? { ...current, slug: catalogSlug(slug) } : current)} autoCapitalize="none" maxLength={100} />
          <Field label="SHORT NAME" value={schoolDraft.short_name ?? ''} onChangeText={(short_name) => setSchoolDraft((current) => current ? { ...current, short_name } : current)} maxLength={50} />
          <Field label="CITY" value={schoolDraft.city ?? ''} onChangeText={(city) => setSchoolDraft((current) => current ? { ...current, city } : current)} maxLength={80} />
          <Field label="REGION" value={schoolDraft.region ?? ''} onChangeText={(region) => setSchoolDraft((current) => current ? { ...current, region } : current)} maxLength={80} />
          <ChoiceChip label={schoolDraft.is_active ? 'Directory active ✓' : 'Directory inactive'} active={schoolDraft.is_active} onPress={() => setSchoolDraft((current) => current ? { ...current, is_active: !current.is_active } : current)} />
          <ActionButton label={busy ? 'Saving…' : schoolDraft.id ? 'Save school profile' : 'Add school'} onPress={saveSchool} disabled={busy || !schoolDraft.name.trim()} />
        </View>
      ) : null}

      {sportDraft ? (
        <View style={s.card}>
          <View style={s.personHeader}><Text style={s.cardTitle}>{sportDraft.id ? 'Edit sport' : 'New sport'}</Text><SmallAction label="Close" onPress={() => setSportDraft(null)} /></View>
          <Field label="SPORT NAME" value={sportDraft.name} onChangeText={(name) => setSportDraft((current) => current ? { ...current, name, slug: current.id ? current.slug : catalogSlug(name) } : current)} maxLength={80} />
          <Field label="SLUG" value={sportDraft.slug} onChangeText={(slug) => setSportDraft((current) => current ? { ...current, slug: catalogSlug(slug) } : current)} autoCapitalize="none" maxLength={100} />
          <ActionButton label={busy ? 'Saving…' : 'Save sport'} onPress={saveSport} disabled={busy} />
        </View>
      ) : null}

      {seasonDraft ? (
        <View style={s.card}>
          <View style={s.personHeader}><Text style={s.cardTitle}>{seasonDraft.id ? 'Edit season' : 'New season'}</Text><SmallAction label="Close" onPress={() => setSeasonDraft(null)} /></View>
          <Field label="SEASON NAME" value={seasonDraft.name} onChangeText={(name) => setSeasonDraft((current) => current ? { ...current, name, slug: current.id ? current.slug : catalogSlug(name) } : current)} maxLength={80} />
          <Field label="SLUG" value={seasonDraft.slug} onChangeText={(slug) => setSeasonDraft((current) => current ? { ...current, slug: catalogSlug(slug) } : current)} autoCapitalize="none" maxLength={100} />
          <View style={s.formPair}>
            <Field label="START DATE · YYYY-MM-DD" value={seasonDraft.start_date ?? ''} onChangeText={(start_date) => setSeasonDraft((current) => current ? { ...current, start_date } : current)} autoCapitalize="none" maxLength={10} />
            <Field label="END DATE · YYYY-MM-DD" value={seasonDraft.end_date ?? ''} onChangeText={(end_date) => setSeasonDraft((current) => current ? { ...current, end_date } : current)} autoCapitalize="none" maxLength={10} />
          </View>
          <ChoiceChip label={seasonDraft.is_current ? 'Current season ✓' : 'Set as current season'} active={seasonDraft.is_current} onPress={() => setSeasonDraft((current) => current ? { ...current, is_current: !current.is_current } : current)} />
          <ActionButton label={busy ? 'Saving…' : 'Save season'} onPress={saveSeason} disabled={busy} />
        </View>
      ) : null}

      {teamDraft ? (
        <View style={s.card}>
          <View style={s.personHeader}><Text style={s.cardTitle}>{teamDraft.id ? 'Edit school team' : 'New school team'}</Text><SmallAction label="Close" onPress={() => setTeamDraft(null)} /></View>
          <Field label="TEAM DISPLAY NAME · OPTIONAL" value={teamDraft.name ?? ''} onChangeText={(name) => setTeamDraft((current) => current ? { ...current, name } : current)} maxLength={100} />
          <Text style={s.meta}>SCHOOL</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>{allSchools.map((school) => <ChoiceChip key={school.id} label={school.short_name || school.name} active={teamDraft.school_id === school.id} onPress={() => setTeamDraft((current) => current ? { ...current, school_id: school.id } : current)} />)}</ScrollView>
          <Text style={s.meta}>SPORT</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>{managedSports.map((sport) => <ChoiceChip key={sport.id} label={sport.name} active={teamDraft.sport_id === sport.id} onPress={() => setTeamDraft((current) => current ? { ...current, sport_id: sport.id } : current)} />)}</ScrollView>
          <Text style={s.meta}>SEASON</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>{managedSeasons.map((season) => <ChoiceChip key={season.id} label={season.name} active={teamDraft.season_id === season.id} onPress={() => setTeamDraft((current) => current ? { ...current, season_id: season.id } : current)} />)}</ScrollView>
          <Text style={s.meta}>LEVEL</Text>
          <View style={s.chipRow}>{levels.map((level) => <ChoiceChip key={level.value} label={level.label} active={teamDraft.level === level.value} onPress={() => setTeamDraft((current) => current ? { ...current, level: level.value } : current)} />)}</View>
          <Text style={s.meta}>TEAM CATEGORY</Text>
          <View style={s.chipRow}>{genders.map((gender) => <ChoiceChip key={gender.value} label={gender.label} active={teamDraft.gender === gender.value} onPress={() => setTeamDraft((current) => current ? { ...current, gender: gender.value } : current)} />)}</View>
          <ActionButton label={busy ? 'Saving…' : 'Save team'} onPress={saveTeam} disabled={busy || !allSchools.length || !managedSports.length || !managedSeasons.length} />
        </View>
      ) : null}

      {gameDraft ? (
        <View style={s.card}>
          <View style={s.personHeader}><Text style={s.cardTitle}>{gameDraft.id ? 'Edit game schedule' : 'Create scheduled game'}</Text><SmallAction label="Close" onPress={() => setGameDraft(null)} /></View>
          <Text style={s.meta}>SPORT</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>{managedSports.map((sport) => <ChoiceChip key={sport.id} label={sport.name} active={gameDraft.sport_id === sport.id} onPress={() => setGameDraft((current) => current ? { ...current, sport_id: sport.id, home_team_id: '', away_team_id: '' } : current)} />)}</ScrollView>
          <Text style={s.meta}>SEASON</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>{managedSeasons.map((season) => <ChoiceChip key={season.id} label={season.name} active={gameDraft.season_id === season.id} onPress={() => setGameDraft((current) => current ? { ...current, season_id: season.id, home_team_id: '', away_team_id: '' } : current)} />)}</ScrollView>
          <Text style={s.meta}>HOME TEAM</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>{managedTeams.filter((team) => team.sport_id === gameDraft.sport_id && team.season_id === gameDraft.season_id).map((team) => <ChoiceChip key={team.id} label={teamCaption(team.id)} active={gameDraft.home_team_id === team.id} onPress={() => setGameDraft((current) => current ? { ...current, home_team_id: team.id, away_team_id: current.away_team_id === team.id ? '' : current.away_team_id } : current)} />)}</ScrollView>
          <Text style={s.meta}>AWAY TEAM</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>{managedTeams.filter((team) => team.id !== gameDraft.home_team_id && team.sport_id === gameDraft.sport_id && team.season_id === gameDraft.season_id).map((team) => <ChoiceChip key={team.id} label={teamCaption(team.id)} active={gameDraft.away_team_id === team.id} onPress={() => setGameDraft((current) => current ? { ...current, away_team_id: team.id } : current)} />)}</ScrollView>
          <Field label="GAME DATE & TIME · ISO WITH UTC OFFSET" value={gameDraft.game_date} onChangeText={(game_date) => setGameDraft((current) => current ? { ...current, game_date } : current)} placeholder="2026-09-04T19:30:00-04:00" autoCapitalize="none" maxLength={40} />
          <Field label="TIME ZONE" value={gameDraft.timezone} onChangeText={(timezone) => setGameDraft((current) => current ? { ...current, timezone } : current)} placeholder="America/New_York" autoCapitalize="none" maxLength={80} />
          <Field label="VENUE · OPTIONAL" value={gameDraft.venue ?? ''} onChangeText={(venue) => setGameDraft((current) => current ? { ...current, venue } : current)} maxLength={160} />
          <Field label="VENUE CITY · OPTIONAL" value={gameDraft.venue_city ?? ''} onChangeText={(venue_city) => setGameDraft((current) => current ? { ...current, venue_city } : current)} maxLength={100} />
          <ChoiceChip label={gameDraft.is_neutral_site ? 'Neutral site ✓' : 'Mark neutral site'} active={gameDraft.is_neutral_site} onPress={() => setGameDraft((current) => current ? { ...current, is_neutral_site: !current.is_neutral_site } : current)} />
          <ChoiceChip label={gameDraft.published ? 'Published schedule ✓' : 'Keep schedule private'} active={gameDraft.published} onPress={() => setGameDraft((current) => current ? { ...current, published: !current.published } : current)} />
          {gameDraft.id ? <ActionButton label="Open score entry" variant="secondary" compact onPress={() => onOpenScores(gameDraft.id ?? undefined)} /> : null}
          <ActionButton label={busy ? 'Saving…' : gameDraft.id ? 'Save game schedule' : 'Create scheduled game'} onPress={saveGame} disabled={busy} />
        </View>
      ) : null}

      <View>
        <SectionTitle title="Members & roles" />
        <Field label="FILTER MEMBERS" value={peopleQuery} onChangeText={setPeopleQuery} placeholder="Name, email, or role" autoCapitalize="none" />
        {visiblePeople.length ? (
          <View style={wide ? s.memberGrid : undefined}>
            {visiblePeople.map((profile) => <View key={profile.id} style={wide ? s.memberCell : undefined}>{renderPerson(profile)}</View>)}
          </View>
        ) : <EmptyState title="No matching members" detail="Member accounts appear here after registration." />}
      </View>
    </View>
  );

  const renderContent = () => {
    const term = contentSearch.trim().toLocaleLowerCase();
    const matches = (status: string, values: Array<string | null | undefined>) =>
      (contentView === 'all' || status === 'review')
      && (!term || values.some((value) => (value ?? '').toLocaleLowerCase().includes(term)));
    const stories = ownerEditorial.articles.filter((article) => matches(article.status, [article.title, article.excerpt, article.body, article.author_name, article.category]));
    const videos = ownerEditorial.videos.filter((video) => matches(video.status, [video.title, video.description, video.source_label, video.category]));
    const showBody = (key: string, value: string) => (
      <>
        <Text numberOfLines={expandedContentId === key ? undefined : 5} style={s.body}>{value || 'No description provided.'}</Text>
        {value.length > 220 ? <SmallAction label={expandedContentId === key ? 'Show less' : 'Read full submission'} onPress={() => setExpandedContentId(expandedContentId === key ? null : key)} /> : null}
      </>
    );
    return (
      <View style={s.sectionStack}>
        <Text style={ui.eyebrow}>OWNER EDITORIAL DESK</Text>
        <Text style={[ui.screenTitle, s.screenTitle]}>Stories & Watch</Text>
        <Text style={s.note}>Review submitted work, publish approved coverage, or take public content down. Archived items can be restored; video rights must be confirmed before approval or publication.</Text>
        <View style={s.chipRow}>
          <ChoiceChip label={`Needs review · ${ownerEditorial.articles.filter((item) => item.status === 'review').length + ownerEditorial.videos.filter((item) => item.status === 'review').length}`} active={contentView === 'review'} onPress={() => setContentView('review')} />
          <ChoiceChip label="All content" active={contentView === 'all'} onPress={() => setContentView('all')} />
        </View>
        <Field label="SEARCH STORIES & VIDEOS" value={contentSearch} onChangeText={setContentSearch} placeholder="Title, author, category, or source" autoCapitalize="none" />
        <View>
          <SectionTitle title={`Stories · ${stories.length}${contentView === 'review' ? ' awaiting review' : ''}`} />
          {stories.length ? stories.map((article) => {
            const key = `article:${article.id}`;
            return (
              <View key={key} style={s.card}>
                <View style={s.personHeader}>
                  <View style={s.personText}><Text style={s.cardTitle}>{article.title}</Text><Text style={s.meta}>{article.author_name || 'SouthGa+ staff'} · {article.category} · {formatDate(article.created_at)}</Text></View>
                  <Tag tone={article.status === 'published' ? 'success' : article.status === 'review' ? 'warning' : 'neutral'}>{article.status.toUpperCase()}</Tag>
                </View>
                {showBody(key, article.body || article.excerpt || '')}
                <View style={s.actionRow}>
                  <SmallAction label="Open story editor" onPress={() => onOpenNewsroom(article.id)} />
                  {article.status === 'review' ? <>
                    <ActionButton label="Approve" compact disabled={busy} onPress={() => changeArticleStatus(article, 'approved', 'Story approved for publication.')} />
                    <ActionButton label="Approve & publish" compact disabled={busy} onPress={() => changeArticleStatus(article, 'published', 'Story published.')} />
                    <ActionButton label="Return to draft" variant="secondary" compact disabled={busy} onPress={() => changeArticleStatus(article, 'draft', 'Story returned to drafts for edits.')} />
                  </> : null}
                  {['approved', 'scheduled', 'draft'].includes(article.status) ? <ActionButton label="Publish now" compact disabled={busy} onPress={() => changeArticleStatus(article, 'published', 'Story published.')} /> : null}
                  {article.status === 'archived' ? <ActionButton label="Restore as draft" variant="secondary" compact disabled={busy} onPress={() => changeArticleStatus(article, 'draft', 'Story restored as a private draft.')} /> : article.status === 'published' ? (
                    <ActionButton label="Take down" variant="danger" compact disabled={busy} onPress={() => takeDownArticle(article)} />
                  ) : null}
                </View>
              </View>
            );
          }) : <EmptyState title={contentView === 'review' ? 'No stories awaiting review' : 'No stories found'} detail={contentView === 'review' ? 'New story submissions will appear here as soon as they are sent for review.' : 'Try another search phrase.'} />}
        </View>
        <View>
          <SectionTitle title={`Videos · ${videos.length}${contentView === 'review' ? ' awaiting review' : ''}`} />
          {videos.length ? videos.map((video) => {
            const key = `video:${video.id}`;
            const rightsCleared = video.rights_status === 'authorized';
            return (
              <View key={key} style={s.card}>
                <View style={s.personHeader}>
                  <View style={s.personText}><Text style={s.cardTitle}>{video.title}</Text><Text style={s.meta}>{video.category} · {video.source_label} · {formatDate(video.created_at)}</Text></View>
                  <Tag tone={video.status === 'published' ? 'success' : video.status === 'review' ? 'warning' : 'neutral'}>{video.status.toUpperCase()}</Tag>
                </View>
                {showBody(key, video.description)}
                <View style={s.statusRow}><Text style={s.meta}>RIGHTS · {video.rights_status.toUpperCase()} · VISIBILITY · {video.visibility.toUpperCase()}</Text></View>
                <View style={s.actionRow}>
                  <SmallAction label="Open video details" onPress={() => onOpenWatch(video.id)} />
                  {!rightsCleared ? <ActionButton label="Confirm rights cleared" variant="secondary" compact disabled={busy} onPress={() => changeVideoRights(video, 'authorized')} /> : null}
                  {video.rights_status === 'pending' && video.status !== 'published' ? <ActionButton label="Deny rights" variant="danger" compact disabled={busy} onPress={() => changeVideoRights(video, 'denied')} /> : null}
                  {video.status === 'review' ? <>
                    <ActionButton label="Approve" compact disabled={busy || !rightsCleared} onPress={() => changeVideoStatus(video, 'approved', 'Video approved for publication.')} />
                    <ActionButton label="Approve & publish" compact disabled={busy || !rightsCleared} onPress={() => changeVideoStatus(video, 'published', 'Video published.')} />
                    <ActionButton label="Return to draft" variant="secondary" compact disabled={busy} onPress={() => changeVideoStatus(video, 'draft', 'Video returned to drafts.')} />
                  </> : null}
                  {['approved', 'scheduled', 'draft'].includes(video.status) && rightsCleared ? <ActionButton label="Publish now" compact disabled={busy} onPress={() => changeVideoStatus(video, 'published', 'Video published.')} /> : null}
                  {video.status === 'archived' ? <ActionButton label="Restore as draft" variant="secondary" compact disabled={busy} onPress={() => changeVideoStatus(video, 'draft', 'Video restored as a private draft.')} /> : video.status === 'published' ? (
                    <ActionButton label="Take down" variant="danger" compact disabled={busy} onPress={() => takeDownVideo(video)} />
                  ) : null}
                </View>
                {!rightsCleared && video.status === 'review' ? <Text style={s.note}>Rights must be confirmed before approval or publishing.</Text> : null}
              </View>
            );
          }) : <EmptyState title={contentView === 'review' ? 'No videos awaiting review' : 'No videos found'} detail={contentView === 'review' ? 'New Watch submissions will appear here once their uploader submits them for review.' : 'Try another search phrase.'} />}
        </View>
      </View>
    );
  };

  const renderApprovals = () => (
    <View style={s.sectionStack}>
      <Text style={ui.eyebrow}>REVIEW QUEUES</Text>
      <Text style={[ui.screenTitle, s.screenTitle]}>Approvals</Text>
      <View><SectionTitle title={`Staff access requests · ${pendingRequests.length}`} />
        {pendingRequests.length ? pendingRequests.map((request) => (
          <View key={request.id} style={s.card}>
            <View style={s.personHeader}>
              <View style={s.personText}><Text style={s.cardTitle}>{profileById.get(request.applicant_id)?.display_name || profileById.get(request.applicant_id)?.email || 'Applicant'}</Text><Text style={s.meta}>{humanRole(request.requested_role)} · {schoolById.get(request.school_id)?.name || 'School'}</Text></View>
              <Tag tone="warning">PENDING</Tag>
            </View>
            <Text style={s.body}>{request.reason}</Text>
            <View style={s.actionRow}>
              <ActionButton label="Approve" compact onPress={() => decideRequest(request.id, 'approve')} disabled={busy} />
              <ActionButton label="Reject" variant="danger" compact onPress={() => decideRequest(request.id, 'reject')} disabled={busy} />
            </View>
          </View>
        )) : <EmptyState title="No pending access requests" detail="School-scoped access requests appear here for owner review." />}
      </View>
      <View><SectionTitle title={`Public submissions · ${pendingSubmissions.length}`} />
        {pendingSubmissions.length ? pendingSubmissions.map((submission) => (
          <View key={submission.id} style={s.card}>
            <View style={s.personHeader}><Text style={s.cardTitle}>{submission.title}</Text><Tag tone="warning">PENDING</Tag></View>
            <Text style={s.body}>{submission.body}</Text>
            <View style={s.actionRow}>
              <ActionButton label="Approve" compact onPress={() => decideSubmission(submission.id, 'approved')} disabled={busy} />
              <ActionButton label="Reject" variant="danger" compact onPress={() => decideSubmission(submission.id, 'rejected')} disabled={busy} />
            </View>
          </View>
        )) : <EmptyState title="No pending submissions" detail="Public tips and corrections appear here." />}
      </View>
    </View>
  );

  const renderPublishing = () => (
    <View style={s.sectionStack}>
      <Text style={ui.eyebrow}>ANNOUNCEMENTS & ALERTS</Text>
      <Text style={[ui.screenTitle, s.screenTitle]}>Publishing</Text>
      <View style={s.card}>
        <SectionTitle title="Publish targeted announcement" />
        <Text style={s.meta}>AUDIENCE</Text>
        <View style={s.chipRow}>{(['all', 'region', 'school'] as const).map((item) => <ChoiceChip key={item} label={humanRole(item)} active={scope === item} onPress={() => setScope(item)} />)}</View>
        {scope === 'region' ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>{regionNames.map((region) => <ChoiceChip key={region} label={region} active={selectedRegion === region} onPress={() => setSelectedRegion(region)} />)}</ScrollView> : null}
        {scope === 'school' ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>{allSchools.map((school) => <ChoiceChip key={school.id} label={school.short_name || school.name} active={selectedSchool === school.id} onPress={() => setSelectedSchool(school.id)} />)}</ScrollView> : null}
        <Field label="ANNOUNCEMENT TITLE" value={announcementTitle} onChangeText={setAnnouncementTitle} maxLength={140} />
        <Field label="MESSAGE" value={announcementBody} onChangeText={setAnnouncementBody} multiline maxLength={2000} />
        <ActionButton label={busy ? 'Publishing…' : 'Publish announcement'} onPress={submitAnnouncement} disabled={busy || !announcementTitle.trim() || !announcementBody.trim()} />
      </View>
      <View style={s.card}>
        <SectionTitle title="Send in-app notification" />
        <Field label="TITLE" value={notificationTitle} onChangeText={setNotificationTitle} maxLength={120} />
        <Field label="BODY" value={notificationBody} onChangeText={setNotificationBody} multiline maxLength={1000} />
        <Field label="LINK · OPTIONAL HTTPS" value={notificationLink} onChangeText={setNotificationLink} autoCapitalize="none" />
        <Text style={s.meta}>RECIPIENT · LEAVE EMPTY FOR ALL MEMBERS</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>
          <ChoiceChip label="All members" active={notificationRecipient === null} onPress={() => setNotificationRecipient(null)} />
          {(data?.profiles ?? []).slice(0, 30).map((profile) => <ChoiceChip key={profile.id} label={profile.display_name || profile.email || 'Member'} active={notificationRecipient === profile.id} onPress={() => setNotificationRecipient(profile.id)} />)}
        </ScrollView>
        <ActionButton label={busy ? 'Sending…' : 'Send notification'} onPress={submitNotification} disabled={busy || !notificationTitle.trim()} />
      </View>
    </View>
  );

  const renderSettings = () => (
    <View style={s.sectionStack}>
      <Text style={ui.eyebrow}>PLATFORM SETTINGS</Text>
      <Text style={[ui.screenTitle, s.screenTitle]}>Settings</Text>
      <View style={s.card}>
        <SectionTitle title="Modules" />
        {data?.modules.map((module) => (
          <View key={module.module_key} style={s.moduleRow}>
            <View style={s.personText}><Text style={s.cardTitle}>{module.label}</Text><Text style={s.meta}>{module.enabled ? 'Enabled' : 'Disabled'}</Text></View>
            <Switch
              accessibilityLabel={`${module.enabled ? 'Disable' : 'Enable'} ${module.label}`}
              value={module.enabled}
              disabled={busy}
              onValueChange={() => toggleModule(module)}
              trackColor={{ false: '#48484A', true: palette.accent }}
            />
          </View>
        ))}
      </View>
      <View style={s.card}>
        <SectionTitle title="Branding" />
        <Field label="SITE NAME" value={brandingDraft.siteName} onChangeText={(siteName) => setBrandingDraft((current) => ({ ...current, siteName }))} />
        <Field label="TAGLINE" value={brandingDraft.tagline} onChangeText={(tagline) => setBrandingDraft((current) => ({ ...current, tagline }))} />
        <Field label="PRIMARY COLOR" value={brandingDraft.primaryColor} onChangeText={(primaryColor) => setBrandingDraft((current) => ({ ...current, primaryColor }))} autoCapitalize="none" />
        <Field label="ACCENT COLOR" value={brandingDraft.accentColor} onChangeText={(accentColor) => setBrandingDraft((current) => ({ ...current, accentColor }))} autoCapitalize="none" />
        <Field label="LOGO URL · OPTIONAL HTTPS" value={brandingDraft.logoUrl} onChangeText={(logoUrl) => setBrandingDraft((current) => ({ ...current, logoUrl }))} autoCapitalize="none" />
        <ChoiceChip label={brandingDraft.breakingEnabled ? 'Breaking banner enabled ✓' : 'Breaking banner off'} active={brandingDraft.breakingEnabled} onPress={() => setBrandingDraft((current) => ({ ...current, breakingEnabled: !current.breakingEnabled }))} />
        <ActionButton label={busy ? 'Saving…' : 'Save branding'} onPress={saveBranding} disabled={busy} />
      </View>
      <View style={s.card}>
        <SectionTitle title="Integrations status" />
        <Text style={s.body}>Supabase database: connected through the restricted owner workspace.</Text>
        <Text style={s.body}>SouthGa AI editorial function: provider status is reported inside the SouthGa AI workspace and Hype Studio.</Text>
        <Text style={s.note}>Provider secret configuration is managed in Supabase Edge Function secrets and is never exposed to the app.</Text>
      </View>
    </View>
  );

  const renderHype = () => (
    <HypeStudio user={user} schools={allSchools} games={games} athletes={athletes} />
  );

  const renderAudit = () => (
    <View style={s.sectionStack}>
      <Text style={ui.eyebrow}>AUDIT TRAIL</Text>
      <Text style={[ui.screenTitle, s.screenTitle]}>Audit</Text>
      <View>
        <SectionTitle title={`Platform administration · ${data?.audit.length ?? 0}`} />
        {data?.audit.length ? data.audit.map(renderAuditEntry) : <Text style={s.note}>No audited platform changes yet.</Text>}
      </View>
      <View>
        <SectionTitle title={`Community moderation · ${data?.communityAudit.length ?? 0}`} />
        {data?.communityAudit.length ? data.communityAudit.map((entry) => (
          <View key={entry.id} style={s.activityRow}>
            <View style={[s.activityDot, s.moderationDot]} />
            <View style={s.activityText}>
              <Text style={s.activityTitle}>{entry.action.replaceAll('_', ' ')} · {entry.content_type}</Text>
              <Text style={s.meta}>{entry.note || 'No note'} · {formatDate(entry.created_at)}</Text>
            </View>
          </View>
        )) : <Text style={s.note}>No moderation actions recorded yet.</Text>}
      </View>
    </View>
  );

  if (loading && !data) return <ScrollPage><ActionButton label="Back to profile" variant="quiet" compact onPress={onBack} /><LoadingState label="Verifying owner access and loading control center…" /></ScrollPage>;
  if (!data && error) return <ScrollPage><ActionButton label="Back to profile" variant="quiet" compact onPress={onBack} /><Text style={ui.eyebrow}>OWNER ACCESS</Text><Text style={[ui.screenTitle, s.screenTitle]}>Control center unavailable</Text><EmptyState title="Owner authorization required" detail={`${error} The dashboard role shown in the profile is not sufficient by itself.`} action="Retry" onAction={() => void load()} /></ScrollPage>;

  return (
    <ScrollPage>
      <Pressable accessibilityRole="button" onPress={onBack} style={s.backLink}><Text style={s.backText}>‹  BACK TO PROFILE</Text></Pressable>
      <View style={s.headingRow}>
        <View style={s.headingText}><Text style={ui.eyebrow}>SOUTHGA+ · RESTRICTED</Text><Text style={[ui.screenTitle, s.screenTitle]}>Owner Control Center</Text></View>
        <View style={s.headingActions}>
          {onSignOut ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Sign out of Owner HQ" onPress={onSignOut} style={s.signOutButton}>
              <Text style={s.signOutText}>SIGN OUT</Text>
            </Pressable>
          ) : null}
          <Pressable accessibilityRole="button" accessibilityLabel="Refresh owner data" onPress={() => void load()} style={s.refresh}><Text style={s.refreshText}>{loading ? '…' : '↻'}</Text></Pressable>
        </View>
      </View>
      {wide ? (
        <View style={[s.tabs, s.tabsWide]}>
          {tabs.map((item) => <ChoiceChip key={item.id} label={item.label} active={tab === item.id} onPress={() => setTab(item.id)} />)}
        </View>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.tabs}>
          {tabs.map((item) => <ChoiceChip key={item.id} label={item.label} active={tab === item.id} onPress={() => setTab(item.id)} />)}
        </ScrollView>
      )}
      {error ? <View style={s.errorBox}><Text style={s.errorText}>{error}</Text></View> : null}
      {message ? <Pressable accessibilityRole="button" onPress={() => setMessage('')} style={s.messageBox}><Text style={s.messageText}>{message}</Text><Text style={s.messageClose}>×</Text></Pressable> : null}
      {tab === 'overview' ? renderOverview() : null}
      {tab === 'manage' ? renderManage() : null}
      {tab === 'content' ? renderContent() : null}
      {tab === 'hype' ? renderHype() : null}
      {tab === 'approvals' ? renderApprovals() : null}
      {tab === 'publishing' ? renderPublishing() : null}
      {tab === 'settings' ? renderSettings() : null}
      {tab === 'audit' ? renderAudit() : null}
      {busy ? <View style={s.busyRow}><ActivityIndicator color={palette.accent} /></View> : null}
    </ScrollPage>
  );
}

const t = (fontSize: number, color: string = palette.text, fontWeight: TextStyle['fontWeight'] = '400'): TextStyle => ({ fontSize, color, fontWeight });
const card: ViewStyle = { backgroundColor: palette.surface, borderColor: '#2A3A51', borderWidth: 1, borderRadius: 22, padding: 16, gap: 12 };
const row: ViewStyle = { flexDirection: 'row', alignItems: 'center', gap: 10 };
const between: ViewStyle = { ...row, justifyContent: 'space-between' };
const wrap: ViewStyle = { flexDirection: 'row', flexWrap: 'wrap', gap: 8 };
const under: ViewStyle = { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#48484A' };
const pill: ViewStyle = { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 14, backgroundColor: palette.surfaceRaised };

export const ownerStyles = StyleSheet.create({
  sectionStack: { gap: 24 },
  backLink: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  backText: t(15, palette.accentHot, '600'),
  headingRow: between,
  headingText: { flex: 1 },
  headingActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  signOutButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 14, backgroundColor: palette.surface },
  signOutText: t(11, palette.muted, '700'),
  refresh: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.surface },
  refreshText: t(22),
  tabs: { flexDirection: 'row', gap: 8 },
  tabsWide: { flexWrap: 'wrap' },
  chip: { ...pill, alignSelf: 'flex-start' },
  chipActive: { backgroundColor: palette.text },
  chipText: t(15, palette.silver, '600'),
  chipTextActive: { color: '#000000' },
  chipRow: { flexDirection: 'row', gap: 8 },
  hero: { ...card, gap: 8 },
  heroTitle: { ...t(32, palette.text, '800'), lineHeight: 38 },
  screenTitle: { fontSize: 32, lineHeight: 38, fontWeight: '800' },
  heroCopy: { ...t(15, palette.muted), lineHeight: 21 },
  reviewBanner: { ...card, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' },
  reviewBannerText: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 140 },
  reviewBannerCount: t(28, palette.text, '800'),
  reviewBannerLabel: { ...t(14, palette.silver, '600'), flexShrink: 1 },
  reviewButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 14, backgroundColor: palette.text },
  reviewButtonText: t(13, '#000000', '700'),
  metricGrid: { ...wrap, gap: 12 },
  metricCard: { ...card, minWidth: '45%', flexGrow: 1, gap: 2 },
  metricValue: { ...t(32, palette.text, '800'), fontVariant: ['tabular-nums'] },
  metricLabel: t(11, palette.muted, '700'),
  card,
  cardTitle: { ...t(18, palette.text, '700'), flexShrink: 1 },
  body: { ...t(15, palette.silver), lineHeight: 21 },
  note: { ...t(13, palette.muted), lineHeight: 18 },
  meta: { ...t(12, palette.muted), lineHeight: 17 },
  queueRow: { ...under, ...between, minHeight: 52 },
  queueRowLast: { borderBottomWidth: 0 },
  queueLabel: { ...t(15, palette.silver), flex: 1 },
  queueCount: t(18, palette.text, '700'),
  workflowGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  workflowGridWide: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 0, rowGap: 12 },
  workflowCard: { ...card, width: '48.8%', gap: 4 },
  workflowCardWide: { width: '48.8%' },
  workflowTitle: t(17, palette.text, '700'),
  workflowOpen: { ...t(13, palette.accentHot, '700'), marginTop: 6 },
  pressed: { opacity: 0.8, transform: [{ scale: 0.98 }] },
  activityRow: { ...under, flexDirection: 'row', gap: 12, paddingVertical: 12 },
  activityDot: { width: 8, height: 8, borderRadius: 4, marginTop: 6, backgroundColor: palette.accent },
  moderationDot: { backgroundColor: palette.blue },
  activityText: { flex: 1, gap: 2 },
  activityTitle: { ...t(15, palette.text, '600'), textTransform: 'capitalize' },
  personHeader: between,
  personText: { flex: 1, minWidth: 0, gap: 2 },
  personAvatar: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.surfaceRaised },
  personAvatarText: t(17, palette.text, '700'),
  actionRow: wrap,
  formPair: { gap: 12 },
  memberGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  memberCell: { width: '48.8%' },
  catalogList: { gap: 4 },
  catalogRow: { ...under, ...between, minHeight: 60, paddingVertical: 8 },
  smallAction: { ...pill, alignSelf: 'flex-start' },
  smallActionDanger: { backgroundColor: palette.accentSoft },
  smallActionText: t(13, palette.text, '600'),
  smallActionTextDanger: { color: '#FFB3AE' },
  selectedRecipient: between,
  recipientRow: { minHeight: 52, justifyContent: 'center', padding: 12, borderRadius: 14, backgroundColor: palette.surfaceRaised, gap: 2 },
  moduleRow: { ...under, ...between, minHeight: 64, paddingVertical: 10 },
  statusRow: between,
  errorBox: { padding: 14, borderRadius: 14, backgroundColor: palette.accentSoft },
  errorText: { ...t(13, '#FFC7C3'), lineHeight: 18 },
  messageBox: { ...row, padding: 14, borderRadius: 14, backgroundColor: '#10291A' },
  messageText: { ...t(13, '#B9F2C9'), flex: 1, lineHeight: 18 },
  messageClose: t(20, '#B9F2C9'),
  busyRow: { ...row, justifyContent: 'center', paddingVertical: 8 },
});

const s = ownerStyles;
