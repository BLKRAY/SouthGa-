import type { Game } from '../types';

export const LIVE_SCORE_STALE_AFTER_MS = 4 * 60 * 60 * 1000;
const ALLOWED_CLOCK_SKEW_MS = 5 * 60 * 1000;

export function isCurrentLiveGame(game: Game, now = Date.now()): boolean {
  if (game.status !== 'live' || !game.published || !game.updated_at) return false;
  const updatedAt = Date.parse(game.updated_at);
  if (!Number.isFinite(updatedAt)) return false;
  const age = now - updatedAt;
  return age >= -ALLOWED_CLOCK_SKEW_MS && age <= LIVE_SCORE_STALE_AFTER_MS;
}

export function currentLiveGames(games: Game[], now = Date.now()): Game[] {
  return games
    .filter((game) => isCurrentLiveGame(game, now))
    .sort((left, right) => Date.parse(right.updated_at ?? '') - Date.parse(left.updated_at ?? ''));
}

export function liveUpdateLabel(updatedAt: string, now = Date.now()): string {
  const timestamp = Date.parse(updatedAt);
  if (!Number.isFinite(timestamp)) return 'Update time unavailable';
  const minutes = Math.max(0, Math.floor((now - timestamp) / 60_000));
  if (minutes < 1) return 'Updated just now';
  if (minutes < 60) return `Updated ${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return `Updated ${hours}h ${minutes % 60}m ago`;
}
