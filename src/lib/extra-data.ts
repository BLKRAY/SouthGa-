import type { supabase } from './supabase';
import { demoMode } from './demo-data';
import {
  demoBrackets,
  demoChampionships,
  demoConsensus,
  demoEngagement,
  demoLeaderboard,
  demoSearchResults,
  demoSponsors,
} from './demo-data';

type Client = NonNullable<typeof supabase>;

// ================= Fan pick'em =================

export interface FanPick {
  id: string;
  game_id: string;
  picked_team_id: string;
  result: 'pending' | 'correct' | 'missed';
}

export interface PickConsensusRow {
  picked_team_id: string;
  pick_count: number;
}

export interface LeaderboardRow {
  rank_position: number;
  fan_name: string;
  correct: number;
  graded: number;
  streak: number;
}

export function demoLeaderboardMode(): boolean {
  return demoMode;
}

export async function fetchMyPick(client: Client, gameId: string, userId: string): Promise<FanPick | null> {
  const { data, error } = await client
    .from('fan_picks')
    .select('id,game_id,picked_team_id,result')
    .eq('game_id', gameId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return data ? (data as FanPick) : null;
}

export async function fetchConsensus(client: Client, gameId: string): Promise<PickConsensusRow[]> {
  if (demoMode) return demoConsensus(gameId);
  const { data, error } = await client.rpc('fan_pick_consensus_for_game', { p_game_id: gameId });
  if (error) throw error;
  return (data ?? []) as PickConsensusRow[];
}

export async function saveFanPick(client: Client, gameId: string, teamId: string): Promise<void> {
  const { error } = await client.rpc('save_fan_pick', { p_game_id: gameId, p_picked_team_id: teamId });
  if (error) throw error;
}

export async function fetchPickLeaderboard(client: Client): Promise<LeaderboardRow[]> {
  if (demoMode) return demoLeaderboard;
  const { data, error } = await client.rpc('fan_pick_leaderboard_rows');
  if (error) throw error;
  return (data ?? []) as LeaderboardRow[];
}

// ================= Sponsors =================

export interface SponsorRecord {
  id: string;
  name: string;
  logo_url: string | null;
  tagline: string | null;
  link_url: string | null;
  placement: 'home' | 'scores' | 'watch';
  excluded_school_ids: string[];
}

export async function fetchSponsorSlot(
  client: Client,
  placement: SponsorRecord['placement'],
  excludeSchoolIds: Iterable<string>,
): Promise<SponsorRecord | null> {
  if (demoMode) {
    const excluded = new Set(excludeSchoolIds);
    return demoSponsors.find((sponsor) => sponsor.placement === placement
      && !sponsor.excluded_school_ids.some((schoolId) => excluded.has(schoolId))) ?? null;
  }
  const nowIso = new Date().toISOString();
  const { data, error } = await client
    .from('sponsors')
    .select('id,name,logo_url,tagline,link_url,placement,excluded_school_ids')
    .eq('placement', placement)
    .eq('active', true)
    .or(`starts_at.is.null,starts_at.lte.${nowIso}`)
    .or(`ends_at.is.null,ends_at.gte.${nowIso}`)
    .limit(10);
  if (error) throw error;
  const excluded = new Set(excludeSchoolIds);
  const eligible = ((data ?? []) as SponsorRecord[])
    .filter((sponsor) => !(sponsor.excluded_school_ids ?? []).some((schoolId) => excluded.has(schoolId)));
  if (!eligible.length) return null;
  return eligible[Math.floor(Math.random() * eligible.length)];
}

export async function logSponsorEvent(
  client: Client,
  sponsorId: string,
  eventType: 'impression' | 'click',
  schoolContext: string | null,
): Promise<void> {
  try {
    await client.rpc('log_sponsor_event', { p_sponsor_id: sponsorId, p_event_type: eventType, p_school_context: schoolContext });
  } catch {
    // Impression logging must never break the page.
  }
}

// ================= Universal search =================

export interface UniversalResult {
  kind: 'school' | 'team' | 'sport' | 'athlete' | 'article' | 'video';
  id: string;
  title: string;
  subtitle: string;
  slug?: string;
  schoolId?: string;
}

export async function universalSearch(client: Client, query: string): Promise<UniversalResult[]> {
  const term = query.trim();
  if (term.length < 2) return [];
  if (demoMode) return demoSearchResults(term);
  const like = `%${term.replace(/[%_]/g, '')}%`;
  const [schools, teams, sports, athletes, articles, videos] = await Promise.all([
    client.from('schools').select('id,name,short_name,city').or(`name.ilike.${like},short_name.ilike.${like},city.ilike.${like}`).limit(5),
    client.from('teams').select('id,name,school_id,sport_id,school:schools(name,short_name),sport:sports(name)').or(`name.ilike.${like}`).limit(5),
    client.from('sports').select('id,name').ilike('name', like).limit(3),
    client.from('athletes').select('id,name,slug,position,school_id,school:schools(name,short_name)').eq('published', true).eq('school_approved', true).or(`name.ilike.${like},position.ilike.${like}`).limit(5),
    client.from('articles').select('id,title,slug,category,author_name').eq('status', 'published').or(`title.ilike.${like},excerpt.ilike.${like}`).limit(5),
    client.from('videos').select('id,title,slug,category').eq('status', 'published').eq('visibility', 'public').ilike('title', like).limit(5),
  ]);
  for (const result of [schools, teams, sports, athletes, articles, videos]) {
    if (result.error) throw result.error;
  }
  const results: UniversalResult[] = [];
  for (const row of (schools.data ?? []) as Array<{ id: string; name: string; short_name: string | null; city: string | null }>) {
    results.push({ kind: 'school', id: row.id, title: row.name, subtitle: `${row.city ?? 'Southeast Georgia'} · High school`, schoolId: row.id });
  }
  for (const row of (sports.data ?? []) as Array<{ id: string; name: string }>) {
    results.push({ kind: 'sport', id: row.id, title: row.name, subtitle: 'Regional sport' });
  }
  for (const row of (teams.data ?? []) as unknown as Array<{ id: string; name: string | null; school_id: string; school?: { name: string | null; short_name: string | null } | null; sport?: { name: string | null } | null }>) {
    const label = row.name?.trim() || `${row.school?.short_name || row.school?.name || 'Team'} ${row.sport?.name ?? ''}`.trim();
    results.push({ kind: 'team', id: row.id, title: label, subtitle: `${row.school?.name ?? 'School'} · ${row.sport?.name ?? 'Sport'}`, schoolId: row.school_id });
  }
  for (const row of (athletes.data ?? []) as unknown as Array<{ id: string; name: string; slug: string; position: string | null; school_id: string | null; school?: { name: string | null; short_name: string | null } | null }>) {
    results.push({ kind: 'athlete', id: row.id, title: row.name, subtitle: `${row.school?.short_name ?? row.school?.name ?? 'School'} · ${row.position ?? 'Athlete'}`, slug: row.slug, schoolId: row.school_id ?? undefined });
  }
  for (const row of (articles.data ?? []) as Array<{ id: string; title: string; slug: string; category: string; author_name: string | null }>) {
    results.push({ kind: 'article', id: row.id, title: row.title, subtitle: `${row.category} · ${row.author_name ?? 'SouthGa+'}`, slug: row.slug });
  }
  for (const row of (videos.data ?? []) as Array<{ id: string; title: string; slug: string; category: string }>) {
    results.push({ kind: 'video', id: row.id, title: row.title, subtitle: `${row.category} · SouthGa Watch`, slug: row.slug });
  }
  return results;
}

export async function logSearch(client: Client, query: string): Promise<void> {
  if (demoMode) return;
  try {
    await client.rpc('log_search_query', { p_query: query.trim() });
  } catch {
    // Analytics logging must never break search.
  }
}

// ================= Season visuals =================

export interface BracketRoundMatchup {
  label: string;
  detail: string;
  winner?: string;
}

export interface BracketRound {
  name: string;
  matchups: BracketRoundMatchup[];
}

export interface BracketRecord {
  id: string;
  title: string;
  sport_name: string;
  season_name: string;
  rounds: BracketRound[];
  source_label: string;
}

export interface ChampionshipEntry {
  id: string;
  school_id: string;
  season_label: string;
  title: string;
  description: string | null;
  source_label: string;
}

export async function fetchPublishedBrackets(client: Client): Promise<BracketRecord[]> {
  if (demoMode) return demoBrackets;
  const { data, error } = await client
    .from('published_brackets')
    .select('id,title,rounds,source_label,sport:sports(name),season:seasons(name)')
    .order('created_at', { ascending: false })
    .limit(10);
  if (error) throw error;
  return ((data ?? []) as unknown as Array<{ id: string; title: string; rounds: unknown; source_label: string; sport?: { name: string | null } | null; season?: { name: string | null } | null }>).map((row) => ({
    id: row.id,
    title: row.title,
    sport_name: row.sport?.name ?? 'Regional playoffs',
    season_name: row.season?.name ?? 'Current season',
    rounds: Array.isArray(row.rounds) ? (row.rounds as BracketRecord['rounds']) : [],
    source_label: row.source_label,
  }));
}

export async function fetchPublishedChampionships(client: Client): Promise<ChampionshipEntry[]> {
  if (demoMode) return demoChampionships;
  const { data, error } = await client
    .from('published_championships')
    .select('id,school_id,season_label,title,description,source_label')
    .order('season_label', { ascending: false })
    .limit(60);
  if (error) throw error;
  return (data ?? []) as ChampionshipEntry[];
}

// ================= Owner engagement report =================

export interface EngagementReport {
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

export async function fetchEngagementReport(client: Client, days: number): Promise<EngagementReport> {
  if (demoMode) return { ...demoEngagement, days };
  const { data, error } = await client.rpc('owner_engagement_report', { p_days: days });
  if (error) throw error;
  return data as EngagementReport;
}
