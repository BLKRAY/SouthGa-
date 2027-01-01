import { Platform } from 'react-native';
import type { supabase } from './supabase';

type Client = NonNullable<typeof supabase>;

export interface InAppNotification {
  id: string;
  user_id: string;
  title: string;
  body: string | null;
  link_url: string | null;
  kind: string;
  read_at: string | null;
  created_at: string;
}

export type BrowserPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

const DEVICE_KEY_STORAGE = 'southgaplus.alert-device-key';
let memoryDeviceKey = '';

function newDeviceKey(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return `web-${crypto.randomUUID()}`;
  } catch {
    // Fall back to a generated key below.
  }
  return `web-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
}

export function browserAlertDeviceKey(): string {
  try {
    if (typeof localStorage !== 'undefined') {
      const existing = localStorage.getItem(DEVICE_KEY_STORAGE);
      if (existing && /^[A-Za-z0-9._:-]{16,128}$/.test(existing)) return existing;
      const created = newDeviceKey();
      localStorage.setItem(DEVICE_KEY_STORAGE, created);
      return created;
    }
  } catch {
    // Private browsing or blocked storage can prevent localStorage.
  }
  if (!memoryDeviceKey) memoryDeviceKey = newDeviceKey();
  return memoryDeviceKey;
}

export function browserAlertSupport(): boolean {
  return Platform.OS === 'web' && typeof window !== 'undefined' && 'Notification' in window;
}

export function browserAlertPermission(): BrowserPermissionState {
  if (!browserAlertSupport()) return 'unsupported';
  try {
    return window.Notification.permission as BrowserPermissionState;
  } catch {
    return 'unsupported';
  }
}

export async function requestBrowserAlertPermission(): Promise<BrowserPermissionState> {
  if (!browserAlertSupport()) return 'unsupported';
  try {
    if (window.Notification.permission !== 'default') return window.Notification.permission as BrowserPermissionState;
    const permission = await window.Notification.requestPermission();
    return permission as BrowserPermissionState;
  } catch {
    return browserAlertPermission();
  }
}

export async function registerBrowserAlertDevice(client: Client): Promise<void> {
  const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 500) : null;
  const { error } = await client.rpc('register_browser_alert_device', {
    p_device_key: browserAlertDeviceKey(),
    p_user_agent: userAgent,
  });
  if (error) throw new Error(error.message);
}

export async function unregisterBrowserAlertDevice(client: Client): Promise<void> {
  const { error } = await client.rpc('unregister_browser_alert_device', {
    p_device_key: browserAlertDeviceKey(),
  });
  if (error) throw new Error(error.message);
}

export async function unregisterBrowserAlertDevices(client: Client): Promise<void> {
  const { error } = await client.rpc('unregister_browser_alert_devices');
  if (error) throw new Error(error.message);
}

export function showBrowserAlert(notification: InAppNotification, onClick?: () => void): boolean {
  if (!browserAlertSupport() || browserAlertPermission() !== 'granted') return false;
  try {
    const shown = new window.Notification(notification.title, {
      body: notification.body || undefined,
      tag: `southgaplus-${notification.id}`,
    });
    shown.onclick = () => {
      try { window.focus(); } catch { /* Focusing may be blocked by the browser. */ }
      shown.close();
      onClick?.();
    };
    return true;
  } catch {
    // Some mobile browsers only allow notifications through a service worker.
    return false;
  }
}

export async function fetchInAppNotifications(client: Client, userId: string, limit = 30): Promise<InAppNotification[]> {
  const { data, error } = await client
    .from('notifications')
    .select('id,user_id,title,body,link_url,kind,read_at,created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []) as InAppNotification[];
}

export async function markInAppNotificationRead(client: Client, notificationId: string): Promise<void> {
  const { error } = await client
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('id', notificationId)
    .is('read_at', null);
  if (error) throw new Error(error.message);
}

export async function markAllInAppNotificationsRead(client: Client, userId: string): Promise<void> {
  const { error } = await client
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('user_id', userId)
    .is('read_at', null);
  if (error) throw new Error(error.message);
}
