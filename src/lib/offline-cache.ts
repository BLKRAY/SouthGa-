import Storage from 'expo-sqlite/kv-store';

export type CacheSource = 'network' | 'device';

export interface CachedSnapshot<T> {
  data: T;
  cachedAt: string;
}

export interface OfflineResult<T> extends CachedSnapshot<T> {
  source: CacheSource;
}

export async function getOfflineCacheSummary(keys: string[]): Promise<Array<{ key: string; cachedAt: string | null }>> {
  return Promise.all(keys.map(async (key) => {
    const saved = await readOfflineSnapshot<unknown>(key);
    return { key, cachedAt: saved?.cachedAt ?? null };
  }));
}

export async function readOfflineSnapshot<T>(key: string): Promise<CachedSnapshot<T> | null> {
  try {
    const raw = await Storage.getItem(`southgaplus.public.${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedSnapshot<T>;
    if (!parsed || typeof parsed.cachedAt !== 'string' || !('data' in parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function writeOfflineSnapshot<T>(key: string, data: T, cachedAt: string): Promise<void> {
  await Storage.setItem(`southgaplus.public.${key}`, JSON.stringify({ data, cachedAt }));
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
      // Live data remains useful even if this device cannot persist its offline copy.
    }
    return { data, cachedAt, source: 'network' };
  } catch (networkError) {
    const saved = await readOfflineSnapshot<T>(key);
    if (saved) return { ...saved, source: 'device' };
    throw networkError;
  }
}
