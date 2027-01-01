import 'react-native-url-polyfill/auto';
import { AppState, Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { createClient } from '@supabase/supabase-js';
import { publicSupabasePublishableKey, publicSupabaseUrl } from './public-config';

export const supabaseUrl = (process.env.EXPO_PUBLIC_SUPABASE_URL || publicSupabaseUrl).trim();
const supabasePublishableKey = (process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || publicSupabasePublishableKey).trim();

export const authRedirectUrl = Platform.OS === 'web' && typeof window !== 'undefined'
  ? `${window.location.origin}/`
  : 'southgaplus://auth/callback';

export const supabaseConfigured = Boolean(
  supabaseUrl.startsWith('https://') &&
    supabasePublishableKey &&
    !supabasePublishableKey.toLowerCase().includes('replace-with'),
);

const CHUNK_SIZE = 1500;

const browserSessionStorage = {
  async getItem(key: string): Promise<string | null> {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
  },
  async setItem(key: string, value: string): Promise<void> {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
  },
  async removeItem(key: string): Promise<void> {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
  },
};

const secureSessionStorage = {
  async getItem(key: string): Promise<string | null> {
    const countValue = await SecureStore.getItemAsync(`${key}.parts`);
    if (countValue === null) {
      return SecureStore.getItemAsync(key);
    }

    const count = Number(countValue);
    if (!Number.isInteger(count) || count < 1 || count > 100) {
      await this.removeItem(key);
      return null;
    }

    const chunks = await Promise.all(
      Array.from({ length: count }, (_, index) => SecureStore.getItemAsync(`${key}.part.${index}`)),
    );
    if (chunks.some((chunk) => chunk === null)) {
      await this.removeItem(key);
      return null;
    }
    return chunks.join('');
  },

  async setItem(key: string, value: string): Promise<void> {
    const previousCount = Number((await SecureStore.getItemAsync(`${key}.parts`)) ?? '0');
    if (value.length <= CHUNK_SIZE) {
      await SecureStore.setItemAsync(key, value);
      await SecureStore.deleteItemAsync(`${key}.parts`);
      for (let index = 0; index < previousCount; index += 1) {
        await SecureStore.deleteItemAsync(`${key}.part.${index}`);
      }
      return;
    }

    const chunks: string[] = [];
    for (let index = 0; index < value.length; index += CHUNK_SIZE) {
      chunks.push(value.slice(index, index + CHUNK_SIZE));
    }
    await Promise.all(
      chunks.map((chunk, index) => SecureStore.setItemAsync(`${key}.part.${index}`, chunk)),
    );
    for (let index = chunks.length; index < previousCount; index += 1) {
      await SecureStore.deleteItemAsync(`${key}.part.${index}`);
    }
    await SecureStore.setItemAsync(`${key}.parts`, String(chunks.length));
    await SecureStore.deleteItemAsync(key);
  },

  async removeItem(key: string): Promise<void> {
    const count = Number((await SecureStore.getItemAsync(`${key}.parts`)) ?? '0');
    await SecureStore.deleteItemAsync(key);
    await SecureStore.deleteItemAsync(`${key}.parts`);
    for (let index = 0; index < count; index += 1) {
      await SecureStore.deleteItemAsync(`${key}.part.${index}`);
    }
  },
};

export const supabase = supabaseConfigured
  ? createClient(supabaseUrl, supabasePublishableKey, {
      auth: {
        storage: Platform.OS === 'web' ? browserSessionStorage : secureSessionStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
        flowType: 'pkce',
      },
    })
  : null;

export function setAuthRefreshActive(active: boolean): void {
  if (!supabase || Platform.OS === 'web') return;
  if (active) supabase.auth.startAutoRefresh();
  else supabase.auth.stopAutoRefresh();
}

export function subscribeToAppState(): { remove: () => void } | null {
  if (!supabase || Platform.OS === 'web') return null;
  return AppState.addEventListener('change', (state) => {
    setAuthRefreshActive(state === 'active');
  });
}
