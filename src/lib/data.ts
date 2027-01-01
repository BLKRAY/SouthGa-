import type {
  Article,
  Athlete,
  AthleteStat,
  EditorialRanking,
  AuthorProfile,
  ChampionshipRecord,
  CommunityAnnouncement,
  CommunityBlock,
  CommunityComment,
  CommunityModerationQueueItem,
  CommunityPoll,
  CommunityPollOption,
  CommunityPost,
  CommunityReaction,
  CommunityReport,
  CommunityReportQueueItem,
  CommunityVote,
  EditorialStatus,
  Game,
  GamePeriodScore,
  PlayoffBracket,
  Profile,
  School,
  Season,
  Sport,
  Team,
  TeamStanding,
  Video,
  VideoVisibility,
  VideoWatchHistory,
} from '../types';
import type { supabase } from './supabase';

type Client = NonNullable<typeof supabase>;

interface Affinities {
  schools: Set<string>;
  teams: Set<string>;
  sports: Set<string>;
}

export interface CoreData {
  schools: School[];
  sports: Sport[];
  seasons: Season[];
  teams: Team[];
  games: Game[];
}

const GAME_COLUMNS =
  'id,season_id,sport_id,home_team_id,away_team_id,game_date,timezone,venue,venue_city,status,home_score,away_score,source,provider_name,period_label,published,updated_at';

export async function fetchCoreData(client: Client): Promise<CoreData> {
  const [schoolResult, sportResult, seasonResult, teamResult, gameResult] = await Promise.all([
    client
      .from('schools')
      .select('id,name,slug,short_name,city,region,level,primary_color,secondary_color,logo_url,data_status,is_active')
      .eq('is_active', true)
      .order('name'),
    client.from('sports').select('id,name,slug,icon,sort_order').order('sort_order').order('name'),
    client
      .from('seasons')
      .select('id,name,slug,start_date,end_date,is_current')
      .order('is_current', { ascending: false })
      .order('start_date', { ascending: false }),
    client
      .from('teams')
      .select('id,school_id,sport_id,season_id,name,level')
      .order('level')
      .limit(500),
    client
      .from('games')
      .select(GAME_COLUMNS)
      .order('game_date', { ascending: false })
      .limit(1000),
  ]);

  const firstError =
    schoolResult.error ?? sportResult.error ?? seasonResult.error ?? teamResult.error ?? gameResult.error;
  if (firstError) throw firstError;

  const schools = (schoolResult.data ?? []) as School[];
  const sports = (sportResult.data ?? []) as Sport[];
  const seasons = (seasonResult.data ?? []) as Season[];
  const schoolById = new Map(schools.map((school) => [school.id, school]));
  const sportById = new Map(sports.map((sport) => [sport.id, sport]));
  const seasonById = new Map(seasons.map((season) => [season.id, season]));

  const teams = ((teamResult.data ?? []) as Omit<Team, 'school' | 'sport' | 'season'>[]).map((team) => ({
    ...team,
    school: schoolById.get(team.school_id),
    sport: sportById.get(team.sport_id),
    season: seasonById.get(team.season_id),
  }));
  const teamById = new Map(teams.map((team) => [team.id, team]));
  const games = ((gameResult.data ?? []) as Omit<Game, 'home_team' | 'away_team' | 'sport' | 'season'>[]).map(
    (game) => ({
      ...game,
      home_team: teamById.get(game.home_team_id),
      away_team: teamById.get(game.away_team_id),
      sport: sportById.get(game.sport_id),
      season: seasonById.get(game.season_id),
    }),
  );

  return { schools, sports, seasons, teams, games };
}

export async function fetchProfile(client: Client, userId: string): Promise<Profile | null> {
  const { data, error } = await client
    .from('profiles')
    .select('id,email,display_name,role')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw error;
  return data as Profile | null;
}

export async function fetchAffinities(client: Client, userId: string): Promise<Affinities> {
  const [schoolResult, favoriteResult] = await Promise.all([
    client.from('follows').select('school_id').eq('user_id', userId),
    client.from('favorites').select('team_id,sport_id').eq('user_id', userId),
  ]);
  const error = schoolResult.error ?? favoriteResult.error;
  if (error) throw error;
  const schools = new Set((schoolResult.data ?? []).map((row) => row.school_id as string));
  const teams = new Set(
    (favoriteResult.data ?? []).flatMap((row) => (row.team_id ? [row.team_id as string] : [])),
  );
  const sports = new Set(
    (favoriteResult.data ?? []).flatMap((row) => (row.sport_id ? [row.sport_id as string] : [])),
  );
  return { schools, teams, sports };
}

export async function fetchGamePeriods(client: Client, gameId: string): Promise<GamePeriodScore[]> {
  const { data, error } = await client
    .from('game_period_scores')
    .select('id,game_id,period_number,period_name,home_score,away_score')
    .eq('game_id', gameId)
    .order('period_number');
  if (error) throw error;
  return (data ?? []) as GamePeriodScore[];
}

export async function toggleSchoolFollow(
  client: Client,
  userId: string,
  schoolId: string,
  currentlyFollowing: boolean,
): Promise<void> {
  if (currentlyFollowing) {
    const { error } = await client.from('follows').delete().eq('user_id', userId).eq('school_id', schoolId);
    if (error) throw error;
    return;
  }
  const { error } = await client.from('follows').insert({ user_id: userId, school_id: schoolId });
  if (error) throw error;
}

export async function toggleFavorite(
  client: Client,
  userId: string,
  kind: 'team' | 'sport',
  itemId: string,
  currentlyFollowing: boolean,
): Promise<void> {
  const column = kind === 'team' ? 'team_id' : 'sport_id';
  if (currentlyFollowing) {
    const { error } = await client
      .from('favorites')
      .delete()
      .eq('user_id', userId)
      .eq(column, itemId);
    if (error) throw error;
    return;
  }
  const { error } = await client.from('favorites').insert({
    user_id: userId,
    [column]: itemId,
  });
  if (error) throw error;
}

export async function saveManualScore(
  client: Client,
  input: {
    gameId: string;
    homeScore: number;
    awayScore: number;
    status: string;
    periodLabel: string;
    periods: Array<{
      period_number: number;
      period_name: string;
      home_score: number;
      away_score: number;
    }>;
  },
): Promise<void> {
  const { error } = await client.rpc('save_game_score', {
    p_game_id: input.gameId,
    p_home_score: input.homeScore,
    p_away_score: input.awayScore,
    p_status: input.status,
    p_period_label: input.periodLabel,
    p_period_scores: input.periods,
  });
  if (error) throw error;
}



export const ARTICLE_COLUMNS =
  'id,title,slug,excerpt,body,cover_url,category,status,published_at,author_id,author_name,school_id,sport_id,is_featured,is_trending,is_breaking,generated_ai_draft_id,views,created_at,updated_at';
export const VIDEO_COLUMNS =
  'id,title,slug,description,category,thumbnail_url,source_url,source_label,duration_seconds,status,visibility,rights_status,published_at,is_featured,created_by,created_at,updated_at';

export interface EditorialData {
  articles: Article[];
  authors: AuthorProfile[];
  videos: Video[];
  watchHistory: VideoWatchHistory[];
}

export async function fetchEditorialData(client: Client, userId?: string): Promise<EditorialData> {
  const [articleResult, authorResult, videoResult, historyResult] = await Promise.all([
    client.from('articles').select(ARTICLE_COLUMNS).order('published_at', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false }).limit(150),
    client.from('author_profiles').select('id,slug,display_name,bio,avatar_url,is_public,created_at,updated_at').order('display_name'),
    client.from('videos').select(VIDEO_COLUMNS).order('published_at', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false }).limit(150),
    userId
      ? client.from('video_watch_history').select('user_id,video_id,last_opened_at,open_count').eq('user_id', userId).order('last_opened_at', { ascending: false }).limit(100)
      : Promise.resolve({ data: [], error: null }),
  ]);
  const firstError = articleResult.error ?? authorResult.error ?? videoResult.error ?? historyResult.error;
  if (firstError) throw firstError;
  return {
    articles: (articleResult.data ?? []) as Article[],
    authors: (authorResult.data ?? []) as AuthorProfile[],
    videos: (videoResult.data ?? []) as Video[],
    watchHistory: (historyResult.data ?? []) as VideoWatchHistory[],
  };
}

async function fetchEditorialRows<T>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  const pageSize = 500;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await fetchPage(from, from + pageSize - 1);
    if (error) throw error;
    const page = data ?? [];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

export async function fetchOwnerEditorialData(client: Client, userId: string): Promise<EditorialData> {
  const [articles, videos, authorResult, historyResult] = await Promise.all([
    fetchEditorialRows<Article>((from, to) => client.from('articles').select(ARTICLE_COLUMNS)
      .order('published_at', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false }).order('id').range(from, to)),
    fetchEditorialRows<Video>((from, to) => client.from('videos').select(VIDEO_COLUMNS)
      .order('published_at', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false }).order('id').range(from, to)),
    client.from('author_profiles').select('id,slug,display_name,bio,avatar_url,is_public,created_at,updated_at').order('display_name'),
    client.from('video_watch_history').select('user_id,video_id,last_opened_at,open_count').eq('user_id', userId).order('last_opened_at', { ascending: false }).limit(100),
  ]);
  const firstError = authorResult.error ?? historyResult.error;
  if (firstError) throw firstError;
  return {
    articles,
    authors: (authorResult.data ?? []) as AuthorProfile[],
    videos,
    watchHistory: (historyResult.data ?? []) as VideoWatchHistory[],
  };
}

export function editorialSlug(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export async function saveArticle(
  client: Client,
  input: Pick<Article, 'title' | 'slug' | 'excerpt' | 'body' | 'cover_url' | 'category' | 'author_id' | 'author_name' | 'status' | 'is_featured' | 'is_breaking'>,
  articleId?: string,
): Promise<string> {
  // Status and published_at are changed only through setArticleStatus so the
  // editorial clock trigger can validate scheduled times atomically.
  const { status, ...content } = input;
  void status;
  const payload = { ...content, updated_at: new Date().toISOString() };
  const query = articleId
    ? client.from('articles').update(payload).eq('id', articleId).select('id').single()
    : client.from('articles').insert({ ...payload, status: 'draft' as EditorialStatus }).select('id').single();
  const { data, error } = await query;
  if (error) throw error;
  return data.id as string;
}

export async function setArticleStatus(
  client: Client,
  articleId: string,
  status: EditorialStatus,
  publishedAt: string | null,
): Promise<void> {
  const { error } = await client
    .from('articles')
    .update({ status, published_at: publishedAt, updated_at: new Date().toISOString() })
    .eq('id', articleId);
  if (error) throw error;
}

export async function saveAuthorProfile(
  client: Client,
  profile: Pick<AuthorProfile, 'id' | 'slug' | 'display_name' | 'bio' | 'avatar_url' | 'is_public'>,
): Promise<void> {
  const { error } = await client.from('author_profiles').upsert({ ...profile, updated_at: new Date().toISOString() });
  if (error) throw error;
}

export type VideoWrite = Pick<
  Video,
  | 'title'
  | 'slug'
  | 'description'
  | 'category'
  | 'thumbnail_url'
  | 'source_url'
  | 'source_label'
  | 'duration_seconds'
  | 'visibility'
  | 'rights_status'
  | 'is_featured'
>;

export async function saveVideo(client: Client, userId: string, input: VideoWrite, videoId?: string): Promise<void> {
  const payload = { ...input, updated_at: new Date().toISOString() };
  const query = videoId
    ? client.from('videos').update(payload).eq('id', videoId)
    : client.from('videos').insert({ ...payload, status: 'draft' as EditorialStatus, created_by: userId });
  const { error } = await query;
  if (error) throw error;
}

export async function setVideoStatus(
  client: Client,
  videoId: string,
  status: EditorialStatus,
  publishedAt: string | null,
): Promise<void> {
  const { error } = await client
    .from('videos')
    .update({ status, published_at: publishedAt, updated_at: new Date().toISOString() })
    .eq('id', videoId);
  if (error) throw error;
}

export async function setVideoVisibility(client: Client, videoId: string, visibility: VideoVisibility): Promise<void> {
  const { error } = await client
    .from('videos')
    .update({ visibility, updated_at: new Date().toISOString() })
    .eq('id', videoId);
  if (error) throw error;
}

export async function setVideoRightsStatus(
  client: Client,
  videoId: string,
  rightsStatus: Video['rights_status'],
): Promise<void> {
  const { error } = await client
    .from('videos')
    .update({ rights_status: rightsStatus, updated_at: new Date().toISOString() })
    .eq('id', videoId);
  if (error) throw error;
}

export async function recordVideoOpen(
  client: Client,
  userId: string,
  videoId: string,
  previousOpenCount: number,
): Promise<void> {
  const { error } = await client.from('video_watch_history').upsert({
    user_id: userId,
    video_id: videoId,
    last_opened_at: new Date().toISOString(),
    open_count: previousOpenCount + 1,
  });
  if (error) throw error;
}



export interface AthleticsData {
  athletes: Athlete[];
  stats: AthleteStat[];
  standings: TeamStanding[];
  rankings: EditorialRanking[];
}

export type AthleteWrite = Pick<
  Athlete,
  | 'school_id'
  | 'sport_id'
  | 'team_id'
  | 'name'
  | 'slug'
  | 'jersey_number'
  | 'position'
  | 'class_year'
  | 'photo_url'
  | 'photo_approved'
  | 'bio'
  | 'awards'
  | 'school_approved'
  | 'published'
>;

export type AthleteStatWrite = Pick<
  AthleteStat,
  | 'athlete_id'
  | 'season_id'
  | 'stat_name'
  | 'stat_value'
  | 'unit'
  | 'source'
  | 'verified'
  | 'published'
>;

export type TeamStandingWrite = Pick<
  TeamStanding,
  | 'team_id'
  | 'season_id'
  | 'wins'
  | 'losses'
  | 'ties'
  | 'district_wins'
  | 'district_losses'
  | 'points_for'
  | 'points_against'
  | 'verified'
  | 'published'
  | 'source_label'
>;

export type EditorialRankingWrite = Pick<
  EditorialRanking,
  | 'sport_id'
  | 'season_id'
  | 'level'
  | 'ranking_type'
  | 'rank_position'
  | 'athlete_id'
  | 'team_id'
  | 'rationale'
  | 'published'
>;

const ATHLETE_COLUMNS =
  'id,school_id,sport_id,team_id,name,slug,jersey_number,position,class_year,photo_url,photo_approved,bio,awards,school_approved,published,created_at,updated_at';
const ATHLETE_STAT_COLUMNS =
  'id,athlete_id,season_id,stat_name,stat_value,unit,source,verified,published,verified_at,created_at';
const STANDING_COLUMNS =
  'id,team_id,season_id,wins,losses,ties,district_wins,district_losses,points_for,points_against,verified,published,source_label,verified_at,updated_at';
const RANKING_COLUMNS =
  'id,sport_id,season_id,level,ranking_type,rank_position,athlete_id,team_id,rationale,published,created_at,updated_at';

export async function fetchAthleticsData(client: Client, staff: boolean): Promise<AthleticsData> {
  const athleteTable = staff ? 'athletes' : 'published_athletes';
  const statTable = staff ? 'athlete_stats' : 'published_athlete_stats';
  const standingTable = staff ? 'standings' : 'published_standings';
  const rankingTable = staff ? 'editorial_rankings' : 'published_editorial_rankings';
  const [athleteResult, statResult, standingResult, rankingResult] = await Promise.all([
    client.from(athleteTable).select(ATHLETE_COLUMNS).order('name').limit(1000),
    client.from(statTable).select(ATHLETE_STAT_COLUMNS).order('stat_name').limit(2000),
    client.from(standingTable).select(STANDING_COLUMNS).order('wins', { ascending: false }).limit(1000),
    client.from(rankingTable).select(RANKING_COLUMNS).order('rank_position').limit(1000),
  ]);
  const firstError = athleteResult.error ?? statResult.error ?? standingResult.error ?? rankingResult.error;
  if (firstError) throw firstError;
  return {
    athletes: (athleteResult.data ?? []) as Athlete[],
    stats: (statResult.data ?? []) as AthleteStat[],
    standings: (standingResult.data ?? []) as TeamStanding[],
    rankings: (rankingResult.data ?? []) as EditorialRanking[],
  };
}

export async function saveAthlete(
  client: Client,
  input: AthleteWrite,
  athleteId?: string,
): Promise<void> {
  const query = athleteId
    ? client.from('athletes').update(input).eq('id', athleteId)
    : client.from('athletes').insert(input);
  const { error } = await query;
  if (error) throw error;
}

export async function saveAthleteStat(
  client: Client,
  input: AthleteStatWrite,
  statId?: string,
): Promise<void> {
  const query = statId
    ? client.from('athlete_stats').update(input).eq('id', statId)
    : client.from('athlete_stats').insert(input);
  const { error } = await query;
  if (error) throw error;
}

export async function saveTeamStanding(
  client: Client,
  input: TeamStandingWrite,
  standingId?: string,
): Promise<void> {
  const query = standingId
    ? client.from('standings').update(input).eq('id', standingId)
    : client.from('standings').upsert(input, { onConflict: 'team_id,season_id' });
  const { error } = await query;
  if (error) throw error;
}

export async function saveEditorialRanking(
  client: Client,
  input: EditorialRankingWrite,
  userId: string,
  rankingId?: string,
): Promise<void> {
  const query = rankingId
    ? client.from('editorial_rankings').update(input).eq('id', rankingId)
    : client.from('editorial_rankings').insert({ ...input, created_by: userId });
  const { error } = await query;
  if (error) throw error;
}



export interface RegionalCommunityData {
  championships: ChampionshipRecord[];
  brackets: PlayoffBracket[];
  announcements: CommunityAnnouncement[];
  posts: CommunityPost[];
  comments: CommunityComment[];
  polls: CommunityPoll[];
  pollOptions: CommunityPollOption[];
  ownPosts: CommunityPost[];
  ownComments: CommunityComment[];
  ownPolls: CommunityPoll[];
  votes: CommunityVote[];
  reactions: CommunityReaction[];
  blocks: CommunityBlock[];
  reports: CommunityReport[];
  moderationQueue: CommunityModerationQueueItem[];
  reportsQueue: CommunityReportQueueItem[];
}

export async function fetchRegionalCommunityData(
  client: Client,
  schoolId: string,
  userId?: string,
  moderator = false,
  region?: string | null,
): Promise<RegionalCommunityData> {
  const [championshipResult, bracketResult, announcementResult, postResult, pollResult,
    ownPostResult, ownCommentResult, ownPollResult, voteResult, reactionResult,
    blockResult, reportResult, moderationResult, reportsQueueResult] = await Promise.all([
    client.from('published_championships')
      .select('id,school_id,sport_id,season_label,title,description,source_label,verified,published,verified_at,created_at,updated_at')
      .eq('school_id', schoolId).order('season_label', { ascending: false }).limit(250),
    client.from('published_brackets')
      .select('id,season_id,sport_id,title,rounds,source_label,verified,published,verified_at,created_at,updated_at')
      .order('created_at', { ascending: false }).limit(150),
    client.from('community_public_announcements')
      .select('id,school_id,sport_id,game_id,title,body,starts_at,ends_at,created_at,region')
      .or(`school_id.eq.${schoolId},school_id.is.null`)
      .order('starts_at', { ascending: false }).limit(100),
    client.from('community_public_posts')
      .select('id,school_id,game_id,title,body,created_at,reactions_count,comments_count')
      .eq('school_id', schoolId).order('created_at', { ascending: false }).limit(40),
    client.from('community_public_polls')
      .select('id,school_id,game_id,question,status,ends_at,created_at,vote_count')
      .eq('school_id', schoolId).order('created_at', { ascending: false }).limit(40),
    userId
      ? client.from('community_my_posts').select('id,school_id,game_id,title,body,status,created_at').eq('school_id', schoolId).order('created_at', { ascending: false }).limit(50)
      : Promise.resolve({ data: [], error: null }),
    userId
      ? client.from('community_my_comments').select('id,post_id,body,status,created_at').order('created_at', { ascending: false }).limit(100)
      : Promise.resolve({ data: [], error: null }),
    userId
      ? client.from('community_my_polls').select('id,school_id,game_id,question,status,ends_at,created_at').eq('school_id', schoolId).order('created_at', { ascending: false }).limit(50)
      : Promise.resolve({ data: [], error: null }),
    userId
      ? client.from('community_my_votes').select('poll_id,option_id,created_at').limit(500)
      : Promise.resolve({ data: [], error: null }),
    userId
      ? client.from('community_my_reactions').select('post_id,comment_id,reaction_type').limit(500)
      : Promise.resolve({ data: [], error: null }),
    userId
      ? client.from('community_my_blocks').select('id,blocked_id,created_at').order('created_at', { ascending: false }).limit(200)
      : Promise.resolve({ data: [], error: null }),
    userId
      ? client.from('community_my_reports').select('id,content_type,reason,status,created_at,reviewed_at').order('created_at', { ascending: false }).limit(100)
      : Promise.resolve({ data: [], error: null }),
    moderator
      ? client.from('community_moderation_queue').select('content_type,content_id,school_id,game_id,parent_id,title,body,created_at').order('created_at').limit(200)
      : Promise.resolve({ data: [], error: null }),
    moderator
      ? client.from('community_reports_queue').select('report_id,content_type,post_id,comment_id,reason,details,created_at,target_title,target_body').order('created_at').limit(200)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const firstError = championshipResult.error ?? bracketResult.error ?? announcementResult.error ?? postResult.error
    ?? pollResult.error ?? ownPostResult.error ?? ownCommentResult.error ?? ownPollResult.error ?? voteResult.error
    ?? reactionResult.error ?? blockResult.error ?? reportResult.error ?? moderationResult.error ?? reportsQueueResult.error;
  if (firstError) throw firstError;

  const posts = (postResult.data ?? []) as CommunityPost[];
  const polls = (pollResult.data ?? []) as CommunityPoll[];
  const [commentResult, pollOptionResult] = await Promise.all([
    posts.length
      ? client.from('community_public_comments')
          .select('id,post_id,body,created_at,reactions_count')
          .in('post_id', posts.map((post) => post.id)).order('created_at').limit(500)
      : Promise.resolve({ data: [], error: null }),
    polls.length
      ? client.from('community_public_poll_options')
          .select('id,poll_id,label,sort_order,vote_count')
          .in('poll_id', polls.map((poll) => poll.id)).order('sort_order').limit(240)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (commentResult.error ?? pollOptionResult.error) throw commentResult.error ?? pollOptionResult.error;

  const toOwnPost = (row: Record<string, unknown>): CommunityPost => ({
    ...(row as unknown as CommunityPost), reactions_count: 0, comments_count: 0,
  });
  const toOwnComment = (row: Record<string, unknown>): CommunityComment => ({
    ...(row as unknown as CommunityComment), reactions_count: 0,
  });
  const toOwnPoll = (row: Record<string, unknown>): CommunityPoll => ({
    ...(row as unknown as CommunityPoll), vote_count: 0,
  });

  return {
    championships: (championshipResult.data ?? []) as ChampionshipRecord[],
    brackets: (bracketResult.data ?? []) as PlayoffBracket[],
    announcements: ((announcementResult.data ?? []) as CommunityAnnouncement[]).filter((announcement) =>
      announcement.school_id === schoolId || announcement.school_id === null
        && (!announcement.region || announcement.region === region),
    ),
    posts,
    comments: (commentResult.data ?? []) as CommunityComment[],
    polls,
    pollOptions: (pollOptionResult.data ?? []) as CommunityPollOption[],
    ownPosts: ((ownPostResult.data ?? []) as Record<string, unknown>[]).map(toOwnPost),
    ownComments: ((ownCommentResult.data ?? []) as Record<string, unknown>[]).map(toOwnComment),
    ownPolls: ((ownPollResult.data ?? []) as Record<string, unknown>[]).map(toOwnPoll),
    votes: (voteResult.data ?? []) as CommunityVote[],
    reactions: (reactionResult.data ?? []) as CommunityReaction[],
    blocks: (blockResult.data ?? []) as CommunityBlock[],
    reports: (reportResult.data ?? []) as CommunityReport[],
    moderationQueue: (moderationResult.data ?? []) as CommunityModerationQueueItem[],
    reportsQueue: (reportsQueueResult.data ?? []) as CommunityReportQueueItem[],
  };
}

export async function submitCommunityPost(
  client: Client,
  userId: string,
  schoolId: string,
  title: string,
  body: string,
): Promise<void> {
  const { error } = await client.from('community_posts').insert({
    author_id: userId, school_id: schoolId, title: title.trim(), body: body.trim(), status: 'pending',
  });
  if (error) throw error;
}

export async function submitCommunityComment(
  client: Client,
  userId: string,
  postId: string,
  body: string,
): Promise<void> {
  const { error } = await client.from('community_comments').insert({
    author_id: userId, post_id: postId, body: body.trim(), status: 'pending',
  });
  if (error) throw error;
}

export async function createCommunityPoll(
  client: Client,
  schoolId: string,
  question: string,
  options: string[],
): Promise<void> {
  const { error } = await client.rpc('create_community_poll', {
    p_school_id: schoolId, p_game_id: null, p_question: question.trim(), p_options: options.map((option) => option.trim()), p_ends_at: null,
  });
  if (error) throw error;
}

export async function castCommunityVote(
  client: Client,
  userId: string,
  pollId: string,
  optionId: string,
): Promise<void> {
  const { error } = await client.from('community_poll_votes').insert({ poll_id: pollId, option_id: optionId, user_id: userId });
  if (error) throw error;
}

export async function toggleCommunityCheer(
  client: Client,
  userId: string,
  targetType: 'post' | 'comment',
  targetId: string,
  currentlyCheering: boolean,
): Promise<void> {
  const targetColumn = targetType === 'post' ? 'post_id' : 'comment_id';
  if (currentlyCheering) {
    const { error } = await client.from('community_reactions').delete()
      .eq('user_id', userId).eq(targetColumn, targetId).eq('reaction_type', 'cheer');
    if (error) throw error;
    return;
  }
  const { error } = await client.from('community_reactions').insert({
    user_id: userId, [targetColumn]: targetId, reaction_type: 'cheer',
  });
  if (error) throw error;
}

export async function reportCommunityContent(
  client: Client,
  targetType: 'post' | 'comment',
  targetId: string,
  reason: string,
  details: string,
): Promise<void> {
  const { error } = await client.rpc('report_community_content', {
    p_content_type: targetType, p_content_id: targetId, p_reason: reason, p_details: details.trim() || null,
  });
  if (error) throw error;
}

export async function blockCommunityAuthor(client: Client, targetType: 'post' | 'comment', targetId: string): Promise<void> {
  const { error } = await client.rpc('block_community_author', { p_content_type: targetType, p_content_id: targetId });
  if (error) throw error;
}

export async function unblockCommunityAuthor(client: Client, blockId: string): Promise<void> {
  const { error } = await client.rpc('unblock_community_author', { p_block_id: blockId });
  if (error) throw error;
}

export async function moderateCommunityItem(
  client: Client,
  contentType: 'post' | 'comment' | 'poll',
  contentId: string,
  action: 'approve' | 'reject' | 'hide' | 'restore' | 'close',
): Promise<void> {
  const { error } = await client.rpc('moderate_community_item', {
    p_content_type: contentType, p_content_id: contentId, p_action: action, p_note: null,
  });
  if (error) throw error;
}

export async function resolveCommunityReport(
  client: Client,
  reportId: string,
  action: 'review' | 'dismiss' | 'hide_reported_content',
): Promise<void> {
  const { error } = await client.rpc('resolve_community_report', {
    p_report_id: reportId, p_action: action, p_note: null,
  });
  if (error) throw error;
}

export async function publishCommunityAnnouncement(
  client: Client,
  userId: string,
  schoolId: string,
  title: string,
  body: string,
): Promise<void> {
  const { error } = await client.from('community_announcements').insert({
    created_by: userId, school_id: schoolId, title: title.trim(), body: body.trim(), published: true,
  });
  if (error) throw error;
}
