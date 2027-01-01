import type { Profile, Role, School, Sport } from '../types';
import type { supabase } from './supabase';

type Client = NonNullable<typeof supabase>;

export interface OwnerSnapshot {
  profiles: number;
  schools: number;
  active_schools: number;
  games: number;
  published_games: number;
  stories_in_review: number;
  pending_submissions: number;
  pending_access_requests: number;
  pending_community_items: number;
  open_community_reports: number;
  published_stories: number;
  published_videos: number;
}

export interface StaffAccessRequest {
  id: string;
  applicant_id: string;
  requested_role: 'school_admin' | 'contributor';
  school_id: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
  reviewed_at: string | null;
}

export interface StaffAssignment {
  user_id: string;
  school_id: string;
  access_role: 'school_admin' | 'contributor';
  created_at: string;
}

export interface PublicSubmission {
  id: string;
  submitter_name: string | null;
  submitter_email: string | null;
  school_id: string | null;
  sport_id: string | null;
  title: string;
  body: string;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
  reviewed_at: string | null;
}

export interface OwnerAnnouncement {
  id: string;
  school_id: string | null;
  sport_id: string | null;
  region: string | null;
  title: string;
  body: string;
  published: boolean;
  starts_at: string;
  ends_at: string | null;
  created_at: string;
}

export interface OwnerBranding {
  id: number;
  site_name: string;
  tagline: string;
  primary_color: string;
  accent_color: string;
  logo_url: string | null;
  breaking_enabled: boolean;
  breaking_text: string | null;
  breaking_link: string | null;
  updated_at: string;
}

export interface PlatformModule {
  module_key: 'scores' | 'newsroom' | 'watch' | 'athletics' | 'community';
  label: string;
  enabled: boolean;
  updated_at: string;
}

export interface OwnerAuditEntry {
  id: number;
  actor_id: string | null;
  actor_email: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
}

export interface OwnerNotification {
  id: string;
  user_id: string;
  title: string;
  body: string | null;
  kind: string;
  created_at: string;
  read_at: string | null;
}

export interface CommunityAuditEntry {
  id: string;
  moderator_id: string;
  content_type: string;
  content_id: string;
  action: string;
  note: string | null;
  created_at: string;
}

export interface OwnerSearchResult {
  entity_type: 'school' | 'team' | 'sport' | 'season' | 'game' | 'story' | 'video' | 'athlete' | 'standing' | 'ranking' | 'record';
  entity_id: string;
  title: string;
  detail: string;
  status: string;
}

export interface OwnerSeason {
  id: string;
  name: string;
  slug: string;
  start_date: string | null;
  end_date: string | null;
  is_current: boolean;
}

export interface OwnerTeam {
  id: string;
  school_id: string;
  sport_id: string;
  season_id: string;
  name: string | null;
  level: 'varsity' | 'junior_varsity' | 'middle_school' | 'other';
  gender: 'boys' | 'girls' | 'coed' | 'mixed';
  classification: string | null;
}

export interface OwnerGame {
  id: string;
  season_id: string;
  sport_id: string;
  home_team_id: string;
  away_team_id: string;
  game_date: string;
  timezone: string;
  venue: string | null;
  venue_city: string | null;
  status: string;
  published: boolean;
  is_neutral_site: boolean;
}

export interface OwnerCatalogData {
  sports: Sport[];
  seasons: OwnerSeason[];
  teams: OwnerTeam[];
  games: OwnerGame[];
}

export interface OwnerSportWrite {
  id: string | null;
  name: string;
  slug: string;
  icon: string | null;
  sort_order: number;
  season_label: string | null;
}

export interface OwnerSeasonWrite {
  id: string | null;
  name: string;
  slug: string;
  start_date: string | null;
  end_date: string | null;
  is_current: boolean;
}

export interface OwnerTeamWrite {
  id: string | null;
  school_id: string;
  sport_id: string;
  season_id: string;
  name: string | null;
  level: OwnerTeam['level'];
  gender: OwnerTeam['gender'];
  classification: string | null;
}

export interface OwnerSchoolWrite {
  id: string | null;
  name: string;
  slug: string;
  short_name: string | null;
  city: string | null;
  region: string | null;
  level: School['level'];
  data_status: School['data_status'];
  is_active: boolean;
  primary_color: string | null;
  secondary_color: string | null;
  logo_url: string | null;
}

export interface OwnerGameWrite {
  id: string | null;
  season_id: string;
  sport_id: string;
  home_team_id: string;
  away_team_id: string;
  game_date: string;
  timezone: string;
  venue: string | null;
  venue_city: string | null;
  is_neutral_site: boolean;
  published: boolean;
}

export interface OwnerCenterData {
  snapshot: OwnerSnapshot;
  profiles: Profile[];
  requests: StaffAccessRequest[];
  assignments: StaffAssignment[];
  submissions: PublicSubmission[];
  announcements: OwnerAnnouncement[];
  branding: OwnerBranding | null;
  modules: PlatformModule[];
  audit: OwnerAuditEntry[];
  communityAudit: CommunityAuditEntry[];
  notifications: OwnerNotification[];
}

async function checked<T>(query: PromiseLike<unknown>): Promise<T> {
  const { data, error } = await query as { data: unknown; error: { message: string } | null };
  if (error) throw new Error(error.message);
  return data as T;
}

export async function fetchOwnerCenterData(client: Client): Promise<OwnerCenterData> {
  const [snapshot, profiles, requests, assignments, submissions, announcements, brandingRows, modules, audit, communityAudit, notifications] = await Promise.all([
    checked<Record<string, unknown>>(client.rpc('owner_dashboard_snapshot')),
    checked<Profile[]>(client.from('profiles').select('id,email,display_name,role,created_at').order('created_at', { ascending: false }).limit(300)),
    checked<StaffAccessRequest[]>(client.from('staff_access_requests').select('id,applicant_id,requested_role,school_id,reason,status,created_at,reviewed_at').order('created_at', { ascending: false }).limit(200)),
    checked<StaffAssignment[]>(client.from('school_staff_assignments').select('user_id,school_id,access_role,created_at').order('created_at', { ascending: false }).limit(500)),
    checked<PublicSubmission[]>(client.from('submissions').select('id,submitter_name,submitter_email,school_id,sport_id,title,body,status,created_at,reviewed_at').order('created_at', { ascending: false }).limit(200)),
    checked<OwnerAnnouncement[]>(client.from('community_announcements').select('id,school_id,sport_id,region,title,body,published,starts_at,ends_at,created_at').order('created_at', { ascending: false }).limit(100)),
    checked<OwnerBranding[]>(client.from('branding').select('id,site_name,tagline,primary_color,accent_color,logo_url,breaking_enabled,breaking_text,breaking_link,updated_at').eq('id', 1).limit(1)),
    checked<PlatformModule[]>(client.from('platform_modules').select('module_key,label,enabled,updated_at').order('module_key')),
    checked<OwnerAuditEntry[]>(client.from('admin_audit_log').select('id,actor_id,actor_email,action,entity,entity_id,details,created_at').order('created_at', { ascending: false }).limit(80)),
    checked<CommunityAuditEntry[]>(client.from('community_moderation_actions').select('id,moderator_id,content_type,content_id,action,note,created_at').order('created_at', { ascending: false }).limit(80)),
    checked<OwnerNotification[]>(client.from('notifications').select('id,user_id,title,body,kind,created_at,read_at').order('created_at', { ascending: false }).limit(100)),
  ]);
  return {
    snapshot: snapshot as unknown as OwnerSnapshot,
    profiles,
    requests,
    assignments,
    submissions,
    announcements,
    branding: brandingRows[0] ?? null,
    modules,
    audit,
    communityAudit,
    notifications,
  };
}

export async function searchOwnerEntities(client: Client, query: string): Promise<OwnerSearchResult[]> {
  if (query.trim().length < 2) return [];
  const { data, error } = await client.rpc('owner_search_entities', { p_query: query.trim() });
  if (error) throw new Error(error.message);
  return (data ?? []) as OwnerSearchResult[];
}

export async function fetchOwnStaffRequests(client: Client, userId: string): Promise<StaffAccessRequest[]> {
  const { data, error } = await client.from('staff_access_requests')
    .select('id,applicant_id,requested_role,school_id,reason,status,created_at,reviewed_at')
    .eq('applicant_id', userId).order('created_at', { ascending: false }).limit(20);
  if (error) throw new Error(error.message);
  return (data ?? []) as StaffAccessRequest[];
}

export async function requestStaffAccess(client: Client, role: 'school_admin' | 'contributor', schoolId: string, reason: string): Promise<void> {
  const { error } = await client.rpc('request_staff_access', {
    p_requested_role: role,
    p_school_id: schoolId,
    p_reason: reason.trim(),
  });
  if (error) throw new Error(error.message);
}

export async function reviewStaffAccessRequest(client: Client, requestId: string, decision: 'approve' | 'reject'): Promise<void> {
  const { error } = await client.rpc('owner_review_staff_access_request', { p_request_id: requestId, p_decision: decision });
  if (error) throw new Error(error.message);
}

export async function setMemberRole(client: Client, userId: string, role: Role): Promise<void> {
  const { error } = await client.rpc('owner_set_member_role', { p_user_id: userId, p_role: role });
  if (error) throw new Error(error.message);
}

export async function reviewSubmission(client: Client, submissionId: string, status: 'approved' | 'rejected'): Promise<void> {
  const { error } = await client.rpc('owner_review_submission', { p_submission_id: submissionId, p_status: status });
  if (error) throw new Error(error.message);
}

export async function publishOwnerAnnouncement(client: Client, input: {
  title: string;
  body: string;
  schoolId: string | null;
  sportId: string | null;
  region: string | null;
}): Promise<void> {
  const { error } = await client.rpc('owner_publish_announcement', {
    p_title: input.title.trim(),
    p_body: input.body.trim(),
    p_school_id: input.schoolId,
    p_sport_id: input.sportId,
    p_region: input.region,
    p_starts_at: new Date().toISOString(),
    p_ends_at: null,
  });
  if (error) throw new Error(error.message);
}

export async function sendOwnerNotification(client: Client, input: {
  title: string;
  body: string;
  linkUrl: string;
  userId: string | null;
}): Promise<number> {
  const { data, error } = await client.rpc('owner_send_notification', {
    p_title: input.title.trim(),
    p_body: input.body.trim() || null,
    p_link_url: input.linkUrl.trim() || null,
    p_user_id: input.userId,
  });
  if (error) throw new Error(error.message);
  return Number(data ?? 0);
}

export async function updateOwnerBranding(client: Client, input: {
  siteName: string;
  tagline: string;
  primaryColor: string;
  accentColor: string;
  logoUrl: string;
  breakingEnabled: boolean;
  breakingText: string;
  breakingLink: string;
}): Promise<void> {
  const { error } = await client.rpc('owner_update_branding', {
    p_site_name: input.siteName.trim(),
    p_tagline: input.tagline.trim(),
    p_primary_color: input.primaryColor.trim(),
    p_accent_color: input.accentColor.trim(),
    p_logo_url: input.logoUrl.trim() || null,
    p_breaking_enabled: input.breakingEnabled,
    p_breaking_text: input.breakingText.trim() || null,
    p_breaking_link: input.breakingLink.trim() || null,
  });
  if (error) throw new Error(error.message);
}

export async function setPlatformModule(client: Client, moduleKey: PlatformModule['module_key'], enabled: boolean): Promise<void> {
  const { error } = await client.rpc('owner_set_module', { p_module_key: moduleKey, p_enabled: enabled });
  if (error) throw new Error(error.message);
}

export async function fetchPlatformModules(client: Client): Promise<Record<string, boolean>> {
  const { data, error } = await client.from('platform_modules').select('module_key,enabled');
  if (error) throw new Error(error.message);
  return Object.fromEntries((data ?? []).map((row: { module_key: string; enabled: boolean }) => [row.module_key, row.enabled]));
}

export async function fetchOwnerSchools(client: Client): Promise<School[]> {
  const { data, error } = await client.from('schools').select('id,name,slug,short_name,city,region,level,primary_color,secondary_color,logo_url,data_status,is_active').order('name');
  if (error) throw new Error(error.message);
  return (data ?? []) as School[];
}

export async function fetchOwnerCatalogData(client: Client): Promise<OwnerCatalogData> {
  const [sports, seasons, teams, games] = await Promise.all([
    client.from('sports').select('id,name,slug,icon,sort_order,season_label').order('sort_order').order('name'),
    client.from('seasons').select('id,name,slug,start_date,end_date,is_current').order('is_current', { ascending: false }).order('start_date', { ascending: false }),
    client.from('teams').select('id,school_id,sport_id,season_id,name,level,gender,classification').order('school_id').limit(1000),
    client.from('games').select('id,season_id,sport_id,home_team_id,away_team_id,game_date,timezone,venue,venue_city,status,published,is_neutral_site').order('game_date', { ascending: false }).limit(1000),
  ]);
  const error = sports.error ?? seasons.error ?? teams.error ?? games.error;
  if (error) throw new Error(error.message);
  return {
    sports: (sports.data ?? []) as Sport[],
    seasons: (seasons.data ?? []) as OwnerSeason[],
    teams: (teams.data ?? []) as OwnerTeam[],
    games: (games.data ?? []) as OwnerGame[],
  };
}

export async function upsertOwnerSport(client: Client, input: OwnerSportWrite): Promise<void> {
  const { error } = await client.rpc('owner_upsert_sport', {
    p_sport_id: input.id,
    p_name: input.name.trim(),
    p_slug: input.slug.trim(),
    p_icon: input.icon?.trim() || null,
    p_sort_order: input.sort_order,
    p_season_label: input.season_label?.trim() || null,
  });
  if (error) throw new Error(error.message);
}

export async function upsertOwnerSeason(client: Client, input: OwnerSeasonWrite): Promise<void> {
  const { error } = await client.rpc('owner_upsert_season', {
    p_season_id: input.id,
    p_name: input.name.trim(),
    p_slug: input.slug.trim(),
    p_start_date: input.start_date,
    p_end_date: input.end_date,
    p_is_current: input.is_current,
  });
  if (error) throw new Error(error.message);
}

export async function upsertOwnerTeam(client: Client, input: OwnerTeamWrite): Promise<void> {
  const { error } = await client.rpc('owner_upsert_team', {
    p_team_id: input.id,
    p_school_id: input.school_id,
    p_sport_id: input.sport_id,
    p_season_id: input.season_id,
    p_name: input.name?.trim() || null,
    p_level: input.level,
    p_gender: input.gender,
    p_classification: input.classification?.trim() || null,
  });
  if (error) throw new Error(error.message);
}

export async function upsertOwnerSchool(client: Client, input: OwnerSchoolWrite): Promise<void> {
  const { error } = await client.rpc('owner_upsert_school', {
    p_school_id: input.id,
    p_name: input.name.trim(),
    p_slug: input.slug.trim(),
    p_short_name: input.short_name?.trim() || null,
    p_city: input.city?.trim() || null,
    p_region: input.region?.trim() || null,
    p_level: input.level,
    p_data_status: input.data_status,
    p_is_active: input.is_active,
    p_primary_color: input.primary_color,
    p_secondary_color: input.secondary_color,
    p_logo_url: input.logo_url?.trim() || null,
  });
  if (error) throw new Error(error.message);
}

export async function upsertOwnerGame(client: Client, input: OwnerGameWrite): Promise<void> {
  const { error } = await client.rpc('owner_upsert_game', {
    p_game_id: input.id,
    p_season_id: input.season_id,
    p_sport_id: input.sport_id,
    p_home_team_id: input.home_team_id,
    p_away_team_id: input.away_team_id,
    p_game_date: input.game_date,
    p_timezone: input.timezone.trim(),
    p_venue: input.venue?.trim() || null,
    p_venue_city: input.venue_city?.trim() || null,
    p_is_neutral_site: input.is_neutral_site,
    p_published: input.published,
  });
  if (error) throw new Error(error.message);
}
