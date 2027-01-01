export type Role =
  | 'reader'
  | 'owner'
  | 'admin'
  | 'editor'
  | 'school_admin'
  | 'contributor'
  | 'moderator';

export type GameStatus = 'scheduled' | 'live' | 'final' | 'postponed' | 'cancelled';

export interface School {
  id: string;
  name: string;
  slug: string;
  short_name: string | null;
  city: string | null;
  region?: string | null;
  level: 'high' | 'middle' | 'other';
  primary_color: string | null;
  secondary_color: string | null;
  logo_url: string | null;
  data_status: 'verified' | 'pending';
  is_active: boolean;
}

export interface Sport {
  id: string;
  name: string;
  slug: string;
  icon: string | null;
  sort_order: number;
  season_label?: string | null;
}

export interface Season {
  id: string;
  name: string;
  slug: string;
  start_date: string | null;
  end_date: string | null;
  is_current: boolean;
}

export interface Team {
  id: string;
  school_id: string;
  sport_id: string;
  season_id: string;
  name: string | null;
  level: 'varsity' | 'junior_varsity' | 'middle_school' | 'other';
  school?: School;
  sport?: Sport;
  season?: Season;
}

export interface Game {
  id: string;
  season_id: string;
  sport_id: string;
  home_team_id: string;
  away_team_id: string;
  game_date: string;
  timezone: string;
  venue: string | null;
  venue_city: string | null;
  status: GameStatus;
  home_score: number | null;
  away_score: number | null;
  source: 'manual' | 'verified_live' | 'provider';
  provider_name: string | null;
  period_label: string | null;
  published: boolean;
  updated_at?: string | null;
  home_team?: Team;
  away_team?: Team;
  sport?: Sport;
  season?: Season;
}

export interface GamePeriodScore {
  id: string;
  game_id: string;
  period_number: number;
  period_name: string;
  home_score: number;
  away_score: number;
}

export interface Profile {
  id: string;
  email: string | null;
  display_name: string | null;
  role: Role;
}

export type EditorialStatus = 'draft' | 'review' | 'approved' | 'scheduled' | 'published' | 'archived';
export type VideoVisibility = 'public' | 'private';
export type VideoRightsStatus = 'pending' | 'authorized' | 'denied';

export interface AuthorProfile {
  id: string;
  slug: string;
  display_name: string;
  bio: string | null;
  avatar_url: string | null;
  is_public: boolean;
  created_at: string;
  updated_at: string;
}

export interface Article {
  id: string;
  title: string;
  slug: string;
  excerpt: string | null;
  body: string;
  cover_url: string | null;
  category: string;
  status: EditorialStatus;
  published_at: string | null;
  author_id: string | null;
  author_name: string | null;
  school_id: string | null;
  sport_id: string | null;
  is_featured: boolean;
  is_trending: boolean;
  is_breaking: boolean;
  generated_ai_draft_id?: string | null;
  views: number;
  created_at: string;
  updated_at: string;
}

export interface Video {
  id: string;
  title: string;
  slug: string;
  description: string;
  category: string;
  thumbnail_url: string | null;
  source_url: string;
  source_label: string;
  duration_seconds: number | null;
  status: EditorialStatus;
  visibility: VideoVisibility;
  rights_status: VideoRightsStatus;
  published_at: string | null;
  is_featured: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface VideoWatchHistory {
  user_id: string;
  video_id: string;
  last_opened_at: string;
  open_count: number;
}



export type AthleteLevel = 'varsity' | 'junior_varsity' | 'middle_school' | 'other';

export interface Athlete {
  id: string;
  school_id: string;
  sport_id: string | null;
  team_id: string | null;
  name: string;
  slug: string;
  jersey_number: string | null;
  position: string | null;
  class_year: string | null;
  photo_url: string | null;
  photo_approved: boolean;
  bio: string | null;
  awards: string[];
  school_approved: boolean;
  published: boolean;
  created_at: string;
  updated_at: string;
}

export interface AthleteStat {
  id: string;
  athlete_id: string;
  season_id: string | null;
  stat_name: string;
  stat_value: number;
  unit: string | null;
  source: string;
  verified: boolean;
  published: boolean;
  verified_at: string | null;
  created_at: string;
}

export interface TeamStanding {
  id: string;
  team_id: string;
  season_id: string;
  wins: number;
  losses: number;
  ties: number;
  district_wins: number;
  district_losses: number;
  points_for: number;
  points_against: number;
  verified: boolean;
  published: boolean;
  source_label: string;
  verified_at: string | null;
  updated_at: string;
}

export interface EditorialRanking {
  id: string;
  sport_id: string;
  season_id: string;
  level: AthleteLevel;
  ranking_type: 'athletes' | 'teams';
  rank_position: number;
  athlete_id: string | null;
  team_id: string | null;
  rationale: string | null;
  published: boolean;
  created_at: string;
  updated_at: string;
}



export interface ChampionshipRecord {
  id: string;
  school_id: string;
  sport_id: string | null;
  season_label: string;
  title: string;
  description: string | null;
  source_label: string;
  verified: boolean;
  published: boolean;
  verified_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PlayoffBracket {
  id: string;
  season_id: string;
  sport_id: string;
  title: string;
  rounds: unknown;
  source_label: string;
  verified: boolean;
  published: boolean;
  verified_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CommunityPost {
  id: string;
  school_id: string;
  game_id: string | null;
  title: string;
  body: string;
  created_at: string;
  reactions_count: number;
  comments_count: number;
  status?: 'pending' | 'published' | 'hidden' | 'rejected';
}

export interface CommunityComment {
  id: string;
  post_id: string;
  body: string;
  created_at: string;
  reactions_count: number;
  status?: 'pending' | 'published' | 'hidden' | 'rejected';
}

export interface CommunityPoll {
  id: string;
  school_id: string;
  game_id: string | null;
  question: string;
  status: 'pending' | 'published' | 'closed' | 'hidden' | 'rejected';
  ends_at: string | null;
  created_at: string;
  vote_count: number;
}

export interface CommunityPollOption {
  id: string;
  poll_id: string;
  label: string;
  sort_order: number;
  vote_count: number;
}

export interface CommunityAnnouncement {
  id: string;
  school_id: string | null;
  sport_id: string | null;
  game_id: string | null;
  title: string;
  body: string;
  starts_at: string;
  ends_at: string | null;
  created_at: string;
  region?: string | null;
}

export interface CommunityModerationQueueItem {
  content_type: 'post' | 'comment' | 'poll';
  content_id: string;
  school_id: string;
  game_id: string | null;
  parent_id: string | null;
  title: string;
  body: string;
  created_at: string;
}

export interface CommunityReportQueueItem {
  report_id: string;
  content_type: 'post' | 'comment';
  post_id: string | null;
  comment_id: string | null;
  reason: 'bullying' | 'harassment' | 'personal_information' | 'inappropriate' | 'spam' | 'other';
  details: string | null;
  created_at: string;
  target_title: string;
  target_body: string;
}

export interface CommunityVote {
  poll_id: string;
  option_id: string;
  created_at: string;
}

export interface CommunityReaction {
  post_id: string | null;
  comment_id: string | null;
  reaction_type: 'cheer' | 'heart' | 'clap';
}

export interface CommunityBlock {
  id: string;
  blocked_id: string;
  created_at: string;
}

export interface CommunityReport {
  id: string;
  content_type: 'post' | 'comment';
  reason: 'bullying' | 'harassment' | 'personal_information' | 'inappropriate' | 'spam' | 'other';
  status: 'open' | 'reviewed' | 'dismissed';
  created_at: string;
  reviewed_at: string | null;
}
