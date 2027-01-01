import type { Article, Game } from '../types';
import type { supabase } from './supabase';
import { fetchCoreData, fetchEditorialData, fetchGamePeriods } from './data';
import { fetchWithOfflineCache } from './offline-cache';
import type { CoreData, EditorialData } from './data';

type Client = NonNullable<typeof supabase>;

export function fetchCoreDataWithOfflineFallback(client: Client) {
  return fetchWithOfflineCache<CoreData>(
    'core-v1',
    () => fetchCoreData(client),
    (snapshot) => ({
      ...snapshot,
      games: snapshot.games.filter((game) => game.published),
    }),
  );
}

export async function fetchGamePeriodsWithOfflineFallback(client: Client, game: Game) {
  if (!game.published) {
    const data = await fetchGamePeriods(client, game.id);
    return { data, cachedAt: new Date().toISOString(), source: 'network' as const };
  }
  return fetchWithOfflineCache(
    `game-periods-v1-${game.id}`,
    () => fetchGamePeriods(client, game.id),
    (periods) => periods.filter((period) => period.game_id === game.id),
  );
}

function publicEditorialSnapshot(snapshot: EditorialData): EditorialData {
  const authors = snapshot.authors.filter((author) => author.is_public);
  const articles = snapshot.articles.filter((article: Article) => article.status === 'published');
  return { articles, authors, videos: [], watchHistory: [] };
}

export function fetchEditorialDataWithOfflineFallback(client: Client, userId?: string) {
  return fetchWithOfflineCache<EditorialData>(
    'editorial-v1',
    () => fetchEditorialData(client, userId),
    publicEditorialSnapshot,
  );
}
