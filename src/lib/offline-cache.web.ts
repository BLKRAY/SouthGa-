export type CacheSource = 'network' | 'device';

export interface CachedSnapshot<T> {
  data: T;
  cachedAt: string;
}

export interface OfflineResult<T> extends CachedSnapshot<T> {
  source: CacheSource;
}

const keyFor = (key: string) => `southgaplus.public.${key}`;

export async function getOfflineCacheSummary(keys: string[]): Promise<Array<{ key: string; cachedAt: string | null }>> {
  return keys.map((key) => {
    try {
      if (typeof localStorage === 'undefined') return { key, cachedAt: null };
      const raw = localStorage.getItem(keyFor(key));
      if (!raw) return { key, cachedAt: null };
      const parsed = JSON.parse(raw) as { cachedAt?: unknown };
      return { key, cachedAt: typeof parsed.cachedAt === 'string' ? parsed.cachedAt : null };
    } catch {
      return { key, cachedAt: null };
    }
  });
}

export async function readOfflineSnapshot<T>(key: string): Promise<CachedSnapshot<T> | null> {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(keyFor(key));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedSnapshot<T>;
    if (!parsed || typeof parsed.cachedAt !== 'string' || !('data' in parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function writeOfflineSnapshot<T>(key: string, data: T, cachedAt: string): Promise<void> {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(keyFor(key), JSON.stringify({ data, cachedAt }));
}

export async function fetchWithOfflineCache<T>(
  key: string,
  fetchRemote: () => Promise<T>,
  publicSnapshot: (value: T) => T,
): Promise<OfflineResult<T>> {
  try {
    const data = await fetchRemote();
    const cachedAt = new Date().toISOString();
    try {
      await writeOfflineSnapshot(key, publicSnapshot(data), cachedAt);
    } catch {
      // Live data remains useful if browser storage is unavailable or full.
    }
    return { data, cachedAt, source: 'network' };
  } catch (networkError) {
    const saved = await readOfflineSnapshot<T>(key);
    if (saved) return { ...saved, source: 'device' };
    throw networkError;
  }
}
