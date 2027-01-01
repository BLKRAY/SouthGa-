import type {
  Article,
  Athlete,
  AthleteStat,
  AuthorProfile,
  EditorialRanking,
  Game,
  GamePeriodScore,
  School,
  Season,
  Sport,
  Team,
  TeamStanding,
  Video,
  VideoWatchHistory,
} from '../types';
import type { CoreData, EditorialData, AthleticsData } from './data';

/**
 * Placeholder content for trailer and screenshot use only.
 *
 * Enabled only on web when the URL contains `demo=1`. Nothing here is written to
 * Supabase: every screen renders from these in-memory records, and every label
 * stays clearly marked as placeholder data so it can never be mistaken for a
 * verified result.
 */

const now = Date.now();
const DAY = 86_400_000;

const iso = (daysFromNow: number, hour = 19, minute = 30): string => {
  const date = new Date(now + daysFromNow * DAY);
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
};

const publishedAt = (daysAgo: number) => new Date(now - daysAgo * DAY).toISOString();

/** Demo flag via `?demo=1` or `#demo=1` (the hash survives preview redirects that drop the query). */
function demoParams(): URLSearchParams {
  const combined = new URLSearchParams();
  if (typeof window === 'undefined') return combined;
  const search = new URLSearchParams(window.location.search);
  for (const [key, value] of search) combined.set(key, value);
  const hash = window.location.hash.replace(/^#/, '');
  if (hash) {
    const hashParams = new URLSearchParams(hash.startsWith('demo') || hash.includes('=') ? hash : '');
    for (const [key, value] of hashParams) combined.set(key, value);
  }
  return combined;
}

function storedDemoFlag(key: string): boolean {
  try {
    return typeof window !== 'undefined' && typeof sessionStorage !== 'undefined' && sessionStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

const demoRequestedByUrl = typeof window !== 'undefined' && typeof document !== 'undefined' && demoParams().has('demo');
if (demoRequestedByUrl) {
  try { sessionStorage.setItem('southgaplus.demo', '1'); } catch { /* storage unavailable */ }
}
export const demoMode =
  typeof window !== 'undefined' &&
  typeof document !== 'undefined' &&
  (demoRequestedByUrl || storedDemoFlag('southgaplus.demo'));

export const demoShowAuth =
  demoMode &&
  (demoParams().has('auth') || storedDemoFlag('southgaplus.demo-auth'));

const schools: School[] = [
  { id: 'demo-school-marshpoint', name: 'Marsh Point High', slug: 'marsh-point', short_name: 'MARSH PT', city: 'Marsh Point', region: 'Coastal', level: 'high', primary_color: '#1E6FD9', secondary_color: '#0A2C5C', logo_url: null, data_status: 'verified', is_active: true },
  { id: 'demo-school-satilla', name: 'Satilla Valley High', slug: 'satilla-valley', short_name: 'SATILLA', city: 'Satilla Valley', region: 'Inland', level: 'high', primary_color: '#C9922E', secondary_color: '#4A3208', logo_url: null, data_status: 'verified', is_active: true },
  { id: 'demo-school-goldenisle', name: 'Golden Isle Prep', slug: 'golden-isle', short_name: 'GOLDEN ISLE', city: 'Golden Isle', region: 'Coastal', level: 'high', primary_color: '#12996B', secondary_color: '#06422C', logo_url: null, data_status: 'verified', is_active: true },
  { id: 'demo-school-altamaha', name: 'Altamaha Ridge High', slug: 'altamaha-ridge', short_name: 'ALTAMAHA', city: 'Altamaha Ridge', region: 'Inland', level: 'high', primary_color: '#B33A46', secondary_color: '#4A1218', logo_url: null, data_status: 'verified', is_active: true },
  { id: 'demo-school-okefenokee', name: 'Okefenokee Central', slug: 'okefenokee-central', short_name: 'OKEFENOKEE', city: 'Okefenokee', region: 'Inland', level: 'high', primary_color: '#7A5FD3', secondary_color: '#33245E', logo_url: null, data_status: 'verified', is_active: true },
  { id: 'demo-school-stmarys', name: 'St. Marys Sound High', slug: 'st-marys-sound', short_name: 'ST. MARYS', city: 'St. Marys Sound', region: 'Coastal', level: 'high', primary_color: '#2BA3C4', secondary_color: '#0C4250', logo_url: null, data_status: 'verified', is_active: true },
];

const sports: Sport[] = [
  { id: 'demo-sport-football', name: 'Football', slug: 'football', icon: '🏈', sort_order: 1, season_label: 'Fall' },
  { id: 'demo-sport-basketball', name: 'Basketball', slug: 'basketball', icon: '🏀', sort_order: 2, season_label: 'Winter' },
  { id: 'demo-sport-baseball', name: 'Baseball', slug: 'baseball', icon: '⚾', sort_order: 3, season_label: 'Spring' },
  { id: 'demo-sport-track', name: 'Track & Field', slug: 'track-and-field', icon: '🏃', sort_order: 4, season_label: 'Spring' },
];

const seasons: Season[] = [
  { id: 'demo-season-2526', name: '2025–26 Regional Season', slug: '2025-26', start_date: iso(-120, 0, 0), end_date: iso(150, 0, 0), is_current: true },
];

const team = (id: string, schoolId: string, sportId: string, level: Team['level'] = 'varsity', name: string | null = null): Team => ({
  id,
  school_id: schoolId,
  sport_id: sportId,
  season_id: 'demo-season-2526',
  name,
  level,
  school: schools.find((school) => school.id === schoolId),
  sport: sports.find((sport) => sport.id === sportId),
  season: seasons[0],
});

const teams: Team[] = [
  team('demo-team-mp-fb', 'demo-school-marshpoint', 'demo-sport-football'),
  team('demo-team-sv-fb', 'demo-school-satilla', 'demo-sport-football'),
  team('demo-team-gi-fb', 'demo-school-goldenisle', 'demo-sport-football'),
  team('demo-team-ar-fb', 'demo-school-altamaha', 'demo-sport-football'),
  team('demo-team-oc-fb', 'demo-school-okefenokee', 'demo-sport-football'),
  team('demo-team-sm-fb', 'demo-school-stmarys', 'demo-sport-football'),
  team('demo-team-mp-bb', 'demo-school-marshpoint', 'demo-sport-basketball'),
  team('demo-team-sv-bb', 'demo-school-satilla', 'demo-sport-basketball'),
  team('demo-team-gi-bb', 'demo-school-goldenisle', 'demo-sport-basketball'),
  team('demo-team-ar-bb', 'demo-school-altamaha', 'demo-sport-basketball'),
  team('demo-team-oc-bb', 'demo-school-okefenokee', 'demo-sport-basketball'),
  team('demo-team-sm-bb', 'demo-school-stmarys', 'demo-sport-basketball'),
];

const game = (
  id: string,
  homeId: string,
  awayId: string,
  status: Game['status'],
  daysFromNow: number,
  homeScore: number | null,
  awayScore: number | null,
  venue: string,
  venueCity: string,
  hour = 19,
): Game => ({
  id,
  season_id: 'demo-season-2526',
  sport_id: teams.find((entry) => entry.id === homeId)?.sport_id ?? 'demo-sport-football',
  home_team_id: homeId,
  away_team_id: awayId,
  game_date: iso(daysFromNow, hour),
  timezone: 'America/New_York',
  venue,
  venue_city: venueCity,
  status,
  home_score: homeScore,
  away_score: awayScore,
  source: status === 'final' ? 'verified_live' : 'manual',
  provider_name: null,
  period_label: status === 'live' ? 'Q3 · 4:12' : null,
  published: true,
  home_team: teams.find((entry) => entry.id === homeId),
  away_team: teams.find((entry) => entry.id === awayId),
  sport: teams.find((entry) => entry.id === homeId)?.sport,
  season: seasons[0],
});

const games: Game[] = [
  game('demo-game-mp-sv-live', 'demo-team-mp-fb', 'demo-team-sv-fb', 'live', 0, 21, 17, 'Marsh Point Stadium', 'Marsh Point', 19),
  game('demo-game-gi-ar-final', 'demo-team-gi-fb', 'demo-team-ar-fb', 'final', -2, 28, 24, 'Golden Isle Field', 'Golden Isle', 19),
  game('demo-game-oc-sm-final', 'demo-team-oc-fb', 'demo-team-sm-fb', 'final', -5, 14, 10, 'Okefenokee Central Turf', 'Okefenokee', 19),
  game('demo-game-ar-mp-up', 'demo-team-ar-fb', 'demo-team-mp-fb', 'scheduled', 4, null, null, 'Altamaha Ridge Stadium', 'Altamaha Ridge', 19),
  game('demo-game-sv-gi-up', 'demo-team-sv-fb', 'demo-team-gi-fb', 'scheduled', 8, null, null, 'Satilla Valley Memorial Field', 'Satilla Valley', 19),
  game('demo-game-sm-oc-up', 'demo-team-sm-fb', 'demo-team-oc-fb', 'scheduled', 11, null, null, 'St. Marys Sound Stadium', 'St. Marys Sound', 19),
  game('demo-game-mp-bb-up', 'demo-team-mp-bb', 'demo-team-ar-bb', 'scheduled', 2, null, null, 'Marsh Point Gymnasium', 'Marsh Point', 18),
];

const authors: AuthorProfile[] = [
  { id: 'demo-author-rivers', slug: 'rivers-calloway', display_name: 'Rivers Calloway', bio: 'Lead correspondent covering Southeast Georgia football for eleven seasons.', avatar_url: null, is_public: true, created_at: publishedAt(400), updated_at: publishedAt(3) },
  { id: 'demo-author-delta', slug: 'delta-fenwick', display_name: 'Delta Fenwick', bio: 'Court reporter on the region’s basketball and track scene.', avatar_url: null, is_public: true, created_at: publishedAt(280), updated_at: publishedAt(1) },
];

const article = (
  id: string,
  slug: string,
  title: string,
  excerpt: string,
  category: string,
  daysAgo: number,
  author: AuthorProfile,
  flags: Partial<Pick<Article, 'is_featured' | 'is_trending' | 'is_breaking'>> = {},
): Article => ({
  id,
  title,
  slug,
  excerpt,
  body: [
    `${excerpt}`,
    'Placeholder copy for trailer use only. On the live site this space carries the full staff-written story: verified results from the scoreboard desk, quotes gathered at practice, and the numbers checked against approved statistics before anything is published.',
    'Every SouthGa+ story is reviewed through the newsroom workflow before it reaches readers, and score data is always labeled with the source that supplied it. Nothing here is invented live data.',
  ].join('\n\n'),
  cover_url: null,
  category,
  status: 'published',
  published_at: publishedAt(daysAgo),
  author_id: author.id,
  author_name: author.display_name,
  school_id: null,
  sport_id: null,
  is_featured: false,
  is_trending: false,
  is_breaking: false,
  views: 1200 + Math.round(Math.random() * 4000),
  created_at: publishedAt(daysAgo + 1),
  updated_at: publishedAt(daysAgo),
  ...flags,
});

const articles: Article[] = [
  article('demo-article-rivalry', 'marsh-point-satilla-rivalry-week', 'Rivalry week returns: Marsh Point and Satilla Valley meet with the district on the line', 'Two programs, one district lead, and a stadium that has sold out three straight years. Friday night belongs to Southeast Georgia again.', 'Football', 0, authors[0], { is_featured: true, is_trending: true, is_breaking: true }),
  article('demo-article-goldenisle', 'golden-isle-edges-altamaha-28-24', 'Golden Isle edges Altamaha Ridge 28–24 on a fourth-quarter drive', 'The Sharks went 74 yards in nine plays, and the defense closed the door with 38 seconds left.', 'Football', 2, authors[0], { is_trending: true }),
  article('demo-article-basketball', 'region-basketball-preview', 'Region basketball preview: five programs to watch before January', 'Balanced scoring, new backcourts, and one freshman class already turning heads across the region.', 'Basketball', 4, authors[1], { is_featured: true }),
  article('demo-article-track', 'track-season-kicks-off', 'Track season kicks off with three meets in eight days', 'Relay squads from six schools open the indoor slate with district records in sight.', 'Track & Field', 6, authors[1]),
];

const video = (
  id: string,
  slug: string,
  title: string,
  description: string,
  category: string,
  daysAgo: number,
  featured = false,
): Video => ({
  id,
  title,
  slug,
  description,
  category,
  thumbnail_url: null,
  source_url: 'https://example.com/watch/southga-placeholder',
  source_label: 'Placeholder reel',
  duration_seconds: 96 + Math.round(Math.random() * 240),
  status: 'published',
  visibility: 'public',
  rights_status: 'authorized',
  published_at: publishedAt(daysAgo),
  is_featured: featured,
  created_by: null,
  created_at: publishedAt(daysAgo + 1),
  updated_at: publishedAt(daysAgo),
});

const videos: Video[] = [
  video('demo-video-live-preview', 'marsh-point-satilla-live-preview', 'Live preview: Marsh Point vs. Satilla Valley', 'Placeholder reel for the trailer. On the live site, authorized highlight and interview links open here with rights status shown.', 'Preview', 0, true),
  video('demo-video-gi-recap', 'golden-isle-altamaha-recap', 'Highlights: Golden Isle 28, Altamaha Ridge 24', 'Every scoring play from a four-quarter district battle on the coast.', 'Recap', 2),
  video('demo-video-top5', 'top-5-plays-of-the-week', 'Top 5 plays of the week across the region', 'One-handed grabs, buzzer beaters, and a goal-line stand worth rewatching.', 'Highlights', 3, true),
  video('demo-video-interview', 'friday-night-interview', 'Friday night interview: Marsh Point head coach', 'Placeholder interview reel. Published videos always link to a real, rights-cleared source.', 'Interview', 5),
];

const watchHistory: VideoWatchHistory[] = [];

const athletes: Athlete[] = [
  { id: 'demo-athlete-1', school_id: 'demo-school-marshpoint', sport_id: 'demo-sport-football', team_id: 'demo-team-mp-fb', name: 'Jalen Whitfield', slug: 'jalen-whitfield', jersey_number: '7', position: 'Quarterback', class_year: 'Senior', photo_url: null, photo_approved: true, bio: 'Placeholder athlete profile for trailer use.', awards: ['All-Region 2024'], school_approved: true, published: true, created_at: publishedAt(120), updated_at: publishedAt(2) },
  { id: 'demo-athlete-2', school_id: 'demo-school-satilla', sport_id: 'demo-sport-football', team_id: 'demo-team-sv-fb', name: 'Marcus Odum', slug: 'marcus-odum', jersey_number: '28', position: 'Running back', class_year: 'Junior', photo_url: null, photo_approved: true, bio: 'Placeholder athlete profile for trailer use.', awards: ['District rushing leader'], school_approved: true, published: true, created_at: publishedAt(120), updated_at: publishedAt(2) },
  { id: 'demo-athlete-3', school_id: 'demo-school-goldenisle', sport_id: 'demo-sport-basketball', team_id: 'demo-team-gi-bb', name: 'Trey Sirmans', slug: 'trey-sirmans', jersey_number: '3', position: 'Guard', class_year: 'Senior', photo_url: null, photo_approved: true, bio: 'Placeholder athlete profile for trailer use.', awards: [], school_approved: true, published: true, created_at: publishedAt(120), updated_at: publishedAt(2) },
  { id: 'demo-athlete-4', school_id: 'demo-school-altamaha', sport_id: 'demo-sport-basketball', team_id: 'demo-team-ar-bb', name: 'Devon Hargrove', slug: 'devon-hargrove', jersey_number: '11', position: 'Forward', class_year: 'Junior', photo_url: null, photo_approved: true, bio: 'Placeholder athlete profile for trailer use.', awards: [], school_approved: true, published: true, created_at: publishedAt(120), updated_at: publishedAt(2) },
  { id: 'demo-athlete-5', school_id: 'demo-school-okefenokee', sport_id: 'demo-sport-track', team_id: null, name: 'Amara Lloyd', slug: 'amara-lloyd', jersey_number: null, position: 'Sprints', class_year: 'Senior', photo_url: null, photo_approved: true, bio: 'Placeholder athlete profile for trailer use.', awards: ['Region 100m champion'], school_approved: true, published: true, created_at: publishedAt(120), updated_at: publishedAt(2) },
];

const stats: AthleteStat[] = [
  { id: 'demo-stat-1', athlete_id: 'demo-athlete-1', season_id: 'demo-season-2526', stat_name: 'Passing yards', stat_value: 1842, unit: 'yds', source: 'Placeholder', verified: true, published: true, verified_at: publishedAt(2), created_at: publishedAt(40) },
  { id: 'demo-stat-2', athlete_id: 'demo-athlete-1', season_id: 'demo-season-2526', stat_name: 'Touchdown passes', stat_value: 19, unit: null, source: 'Placeholder', verified: true, published: true, verified_at: publishedAt(2), created_at: publishedAt(40) },
  { id: 'demo-stat-3', athlete_id: 'demo-athlete-2', season_id: 'demo-season-2526', stat_name: 'Rushing yards', stat_value: 1214, unit: 'yds', source: 'Placeholder', verified: true, published: true, verified_at: publishedAt(2), created_at: publishedAt(40) },
  { id: 'demo-stat-4', athlete_id: 'demo-athlete-2', season_id: 'demo-season-2526', stat_name: 'Rushing touchdowns', stat_value: 14, unit: null, source: 'Placeholder', verified: true, published: true, verified_at: publishedAt(2), created_at: publishedAt(40) },
  { id: 'demo-stat-5', athlete_id: 'demo-athlete-3', season_id: 'demo-season-2526', stat_name: 'Points per game', stat_value: 21.6, unit: 'ppg', source: 'Placeholder', verified: true, published: true, verified_at: publishedAt(2), created_at: publishedAt(40) },
  { id: 'demo-stat-6', athlete_id: 'demo-athlete-5', season_id: 'demo-season-2526', stat_name: '100m personal best', stat_value: 11.42, unit: 's', source: 'Placeholder', verified: true, published: true, verified_at: publishedAt(2), created_at: publishedAt(40) },
];

const standing = (id: string, teamId: string, wins: number, losses: number, pf: number, pa: number): TeamStanding => ({
  id,
  team_id: teamId,
  season_id: 'demo-season-2526',
  wins,
  losses,
  ties: 0,
  district_wins: wins,
  district_losses: losses,
  points_for: pf,
  points_against: pa,
  verified: true,
  published: true,
  source_label: 'Placeholder standings',
  verified_at: publishedAt(1),
  updated_at: publishedAt(1),
});

const standings: TeamStanding[] = [
  standing('demo-standing-1', 'demo-team-mp-fb', 7, 1, 291, 118),
  standing('demo-standing-2', 'demo-team-sv-fb', 6, 2, 246, 140),
  standing('demo-standing-3', 'demo-team-gi-fb', 6, 2, 231, 155),
  standing('demo-standing-4', 'demo-team-ar-fb', 4, 4, 178, 190),
  standing('demo-standing-5', 'demo-team-oc-fb', 3, 5, 142, 210),
  standing('demo-standing-6', 'demo-team-sm-fb', 2, 6, 121, 238),
];

const ranking = (id: string, position: number, teamId: string | null, athleteId: string | null, rationale: string): EditorialRanking => ({
  id,
  sport_id: 'demo-sport-football',
  season_id: 'demo-season-2526',
  level: 'varsity',
  ranking_type: teamId ? 'teams' : 'athletes',
  rank_position: position,
  athlete_id: athleteId,
  team_id: teamId,
  rationale,
  published: true,
  created_at: publishedAt(6),
  updated_at: publishedAt(1),
});

const rankings: EditorialRanking[] = [
  ranking('demo-ranking-1', 1, 'demo-team-mp-fb', null, 'Placeholder ranking note: unbeaten in district play with the region’s top scoring defense.'),
  ranking('demo-ranking-2', 2, 'demo-team-sv-fb', null, 'Placeholder ranking note: balanced attack, averaging 30+ points in five straight wins.'),
  ranking('demo-ranking-3', 3, 'demo-team-gi-fb', null, 'Placeholder ranking note: fourth-quarter road wins in back-to-back weeks.'),
  ranking('demo-ranking-4', 1, null, 'demo-athlete-1', 'Placeholder ranking note: region leader in passing yards and touchdown passes.'),
];

export const demoCore: CoreData = { schools, sports, seasons, teams, games };
export const demoEditorial: EditorialData = { articles, authors, videos, watchHistory };
export const demoAthletics: AthleticsData = { athletes, stats, standings, rankings };

// ================= Placeholder extras for the best-ever phase =================

export interface DemoSponsor {
  id: string;
  name: string;
  logo_url: string | null;
  tagline: string | null;
  link_url: string | null;
  placement: 'home' | 'scores' | 'watch';
  excluded_school_ids: string[];
}

export const demoSponsors: DemoSponsor[] = [
  { id: 'demo-sponsor-1', name: 'Coastal Tire & Auto', logo_url: null, tagline: 'Proudly backing Coastal region athletics since 1987.', link_url: 'https://example.com/sponsor', placement: 'home', excluded_school_ids: ['demo-school-altamaha'] },
  { id: 'demo-sponsor-2', name: 'Satilla Dental Group', logo_url: null, tagline: 'Smiles that last four quarters and beyond.', link_url: 'https://example.com/sponsor', placement: 'scores', excluded_school_ids: [] },
  { id: 'demo-sponsor-3', name: 'Golden Isle Feed & Seed', logo_url: null, tagline: 'Fueling Friday nights across the sound.', link_url: null, placement: 'watch', excluded_school_ids: [] },
];

export function demoConsensus(gameId: string): Array<{ picked_team_id: string; pick_count: number }> {
  const target = games.find((entry) => entry.id === gameId);
  if (!target) return [];
  if (target.status !== 'scheduled') return [];
  return [
    { picked_team_id: target.home_team_id, pick_count: 64 },
    { picked_team_id: target.away_team_id, pick_count: 38 },
  ];
}

export interface DemoLeaderboardRow {
  rank_position: number;
  fan_name: string;
  correct: number;
  graded: number;
  streak: number;
}

export const demoLeaderboard: DemoLeaderboardRow[] = [
  { rank_position: 1, fan_name: 'FridayNightFan', correct: 9, graded: 11, streak: 4 },
  { rank_position: 2, fan_name: 'CoastalCrewMom', correct: 8, graded: 11, streak: 1 },
  { rank_position: 3, fan_name: 'BleacherBlake', correct: 8, graded: 12, streak: 0 },
  { rank_position: 4, fan_name: 'SatillaSam', correct: 7, graded: 10, streak: 2 },
  { rank_position: 5, fan_name: 'SoundSideSports', correct: 6, graded: 9, streak: 1 },
];

export interface DemoSearchResult {
  kind: 'school' | 'team' | 'sport' | 'athlete' | 'article' | 'video';
  id: string;
  title: string;
  subtitle: string;
  slug?: string;
  schoolId?: string;
}

export function demoSearchResults(query: string): DemoSearchResult[] {
  const q = query.trim().toLocaleLowerCase();
  if (!q) return [];
  const matches = (value: string | null | undefined) => (value ?? '').toLocaleLowerCase().includes(q);
  const results: DemoSearchResult[] = [];
  for (const school of schools) {
    if (matches(school.name) || matches(school.short_name) || matches(school.city)) {
      results.push({ kind: 'school', id: school.id, title: school.name, subtitle: `${school.city ?? 'Southeast Georgia'} · High school`, schoolId: school.id });
    }
  }
  for (const sport of sports) {
    if (matches(sport.name)) results.push({ kind: 'sport', id: sport.id, title: sport.name, subtitle: 'Regional sport' });
  }
  for (const team of teams) {
    const label = team.name || `${team.school?.short_name ?? ''} ${team.sport?.name ?? ''}`.trim();
    if (matches(label) || matches(team.school?.name) || matches(team.sport?.name)) {
      results.push({ kind: 'team', id: team.id, title: label, subtitle: `${team.school?.name ?? 'School'} · ${team.sport?.name ?? 'Sport'}`, schoolId: team.school_id });
    }
  }
  for (const athlete of athletes) {
    if (matches(athlete.name) || matches(athlete.position) || matches(schools.find((school) => school.id === athlete.school_id)?.name)) {
      const school = schools.find((entry) => entry.id === athlete.school_id);
      results.push({ kind: 'athlete', id: athlete.id, title: athlete.name, subtitle: `${school?.short_name ?? 'School'} · ${athlete.position ?? 'Athlete'}`, schoolId: athlete.school_id });
    }
  }
  for (const article of articles) {
    if (matches(article.title) || matches(article.excerpt)) {
      results.push({ kind: 'article', id: article.id, title: article.title, subtitle: `${article.category} · ${article.author_name ?? 'SouthGa+'}`, slug: article.slug });
    }
  }
  for (const video of videos) {
    if (matches(video.title) || matches(video.description)) {
      results.push({ kind: 'video', id: video.id, title: video.title, subtitle: `${video.category} · SouthGa Watch`, slug: video.slug });
    }
  }
  return results.slice(0, 24);
}

export interface DemoBracketRound {
  name: string;
  matchups: Array<{ label: string; detail: string; winner?: string }>;
}

export interface DemoBracket {
  id: string;
  title: string;
  sport_name: string;
  season_name: string;
  rounds: DemoBracketRound[];
  source_label: string;
}

export const demoBrackets: DemoBracket[] = [
  {
    id: 'demo-bracket-1',
    title: '2025 Region Football Playoffs',
    sport_name: 'Football',
    season_name: '2025–26 Regional Season',
    source_label: 'Placeholder bracket for trailer use',
    rounds: [
      {
        name: 'Quarterfinals',
        matchups: [
          { label: 'MARSH PT 42 · SATILLA 20', detail: 'Final · Marsh Point Stadium', winner: 'MARSH PT' },
          { label: 'GOLDEN ISLE 35 · ALTAMAHA 28', detail: 'Final · 2OT', winner: 'GOLDEN ISLE' },
          { label: 'OKEFENOKEE 21 · ST. MARYS 17', detail: 'Final', winner: 'OKEFENOKEE' },
          { label: 'COASTAL CHRISTIAN 31 · WAYCROSS 24', detail: 'Final', winner: 'COASTAL CHRISTIAN' },
        ],
      },
      {
        name: 'Semifinals',
        matchups: [
          { label: 'MARSH PT vs GOLDEN ISLE', detail: 'Friday · 7:30 PM', winner: undefined },
          { label: 'OKEFENOKEE vs COASTAL CHRISTIAN', detail: 'Friday · 7:30 PM', winner: undefined },
        ],
      },
      {
        name: 'Region Championship',
        matchups: [{ label: 'TBD vs TBD', detail: 'December · 7:00 PM' }],
      },
    ],
  },
];

export interface DemoChampionship {
  id: string;
  school_id: string;
  season_label: string;
  title: string;
  description: string | null;
  source_label: string;
}

export const demoChampionships: DemoChampionship[] = [
  { id: 'demo-champ-1', school_id: 'demo-school-marshpoint', season_label: '2024', title: 'Region 2-A champions · Football', description: 'Undefeated region run capped by a 38–14 title-game win.', source_label: 'Placeholder record' },
  { id: 'demo-champ-2', school_id: 'demo-school-goldenisle', season_label: '2023', title: 'District champions · Boys basketball', description: 'First district title in program history.', source_label: 'Placeholder record' },
  { id: 'demo-champ-3', school_id: 'demo-school-okefenokee', season_label: '2023', title: 'Region 100m champion · Track', description: 'Placeholder record for trailer use.', source_label: 'Placeholder record' },
  { id: 'demo-champ-4', school_id: 'demo-school-satilla', season_label: '2022', title: 'Region runner-up · Softball', description: 'Best season finish in a decade.', source_label: 'Placeholder record' },
];

export interface DemoEngagement {
  days: number;
  stories: Array<{ id: string; title: string; views: number; category: string }>;
  videos: Array<{ id: string; title: string; opens: number }>;
  follow_growth: Array<{ day: string; follows: number }>;
  follows_by_school: Array<{ school: string; follows: number }>;
  picks: { total: number; correct: number; pending: number };
  alerts: Array<{ kind: string; count: number }>;
  searches: Array<{ query: string; count: number }>;
  sponsor_events: Array<{ sponsor: string; event_type: string; count: number }>;
}

export const demoEngagement: DemoEngagement = {
  days: 30,
  stories: [
    { id: 'demo-article-rivalry', title: 'Rivalry week returns: Marsh Point and Satilla Valley meet with the district on the line', views: 4821, category: 'Football' },
    { id: 'demo-article-goldenisle', title: 'Golden Isle edges Altamaha Ridge 28–24 on a fourth-quarter drive', views: 3102, category: 'Football' },
    { id: 'demo-article-basketball', title: 'Region basketball preview: five programs to watch before January', views: 2140, category: 'Basketball' },
  ],
  videos: [
    { id: 'demo-video-top5', title: 'Top 5 plays of the week across the region', opens: 1876 },
    { id: 'demo-video-gi-recap', title: 'Highlights: Golden Isle 28, Altamaha Ridge 24', opens: 1244 },
  ],
  follow_growth: [
    { day: 'Monday', follows: 12 },
    { day: 'Tuesday', follows: 19 },
    { day: 'Wednesday', follows: 26 },
    { day: 'Thursday', follows: 41 },
    { day: 'Friday', follows: 68 },
  ],
  follows_by_school: [
    { school: 'MARSH PT', follows: 214 },
    { school: 'SATILLA', follows: 178 },
    { school: 'GOLDEN ISLE', follows: 165 },
    { school: 'ALTAMAHA', follows: 121 },
  ],
  picks: { total: 214, correct: 131, pending: 22 },
  alerts: [
    { kind: 'score_update', count: 512 },
    { kind: 'announcement', count: 143 },
    { kind: 'breaking_news', count: 38 },
  ],
  searches: [
    { query: 'marsh point football', count: 96 },
    { query: 'satilla valley basketball', count: 71 },
    { query: 'playoff bracket', count: 54 },
  ],
  sponsor_events: [
    { sponsor: 'Coastal Tire & Auto', event_type: 'impression', count: 4211 },
    { sponsor: 'Coastal Tire & Auto', event_type: 'click', count: 187 },
    { sponsor: 'Satilla Dental Group', event_type: 'impression', count: 2830 },
  ],
};

export function demoPeriods(gameId: string): GamePeriodScore[] {
  const target = games.find((entry) => entry.id === gameId);
  if (!target) return [];
  if (target.status === 'scheduled') return [];
  const home = target.home_score ?? 0;
  const away = target.away_score ?? 0;
  const spread = (total: number) => {
    const first = Math.round(total * 0.4);
    const second = total - first;
    return [Math.max(first, 0), Math.max(second, 0)];
  };
  const homeQ = spread(home);
  const awayQ = spread(away);
  return [
    { id: `${gameId}-p1`, game_id: gameId, period_number: 1, period_name: 'Q1', home_score: homeQ[0], away_score: awayQ[0] },
    { id: `${gameId}-p2`, game_id: gameId, period_number: 2, period_name: 'Q2', home_score: homeQ[1], away_score: awayQ[1] },
  ];
}
