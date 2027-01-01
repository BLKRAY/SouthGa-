import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { TextStyle, ViewStyle } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import type { User } from '@supabase/supabase-js';
import { ActionButton, EmptyState, Field, LoadingState, ScrollPage, SectionTitle, Tag, formatDate, palette, styles as ui } from './components';
import { Alert } from './lib/confirm';
import {
  cancelAlertCampaign,
  createAlertCampaign,
  defaultNotificationPreferences,
  fetchAlertCampaigns,
  fetchNotificationPreferences,
  registerPushDevice,
  saveNotificationPreferences,
  unregisterPushDevices,
} from './lib/alerts';
import type { AlertCampaign, AlertTarget, NotificationPreferences } from './lib/alerts';
import {
  browserAlertPermission,
  browserAlertSupport,
  markAllInAppNotificationsRead,
  markInAppNotificationRead,
  registerBrowserAlertDevice,
  requestBrowserAlertPermission,
  unregisterBrowserAlertDevice,
} from './lib/browser-alerts';
import type { BrowserPermissionState, InAppNotification } from './lib/browser-alerts';
import { getOfflineCacheSummary } from './lib/offline-cache';
import { supabase } from './lib/supabase';
import type { Profile, School, Sport } from './types';

const projectId = (process.env.EXPO_PUBLIC_EAS_PROJECT_ID || '').trim();
const tokenStorageKey = 'southgaplus.expo-push-token';
const staffCanSchedule = (role?: string | null) => role === 'owner' || role === 'editor';
const roleLabel = (role: string) => role.replaceAll('_', ' ');

function ToggleRow({ label, detail, value, onPress, disabled = false }: {
  label: string; detail: string; value: boolean; onPress: () => void; disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={detail}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[s.toggleRow, disabled && s.disabled]}
    >
      <View style={s.toggleCopy}><Text style={s.title}>{label}</Text><Text style={s.copy}>{detail}</Text></View>
      <View style={[s.switch, value && s.switchOn]}><View style={[s.switchKnob, value && s.switchKnobOn]} /></View>
    </Pressable>
  );
}

function Choice({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress} style={[s.choice, selected && s.choiceSelected]}>
      <Text style={[s.choiceText, selected && s.choiceTextSelected]}>{label}</Text>
    </Pressable>
  );
}

export function AlertCenter({
  user, profile, schools, sports, notifications, onRefreshNotifications, onOpenAlertLink, onRefreshOffline, onBack,
}: {
  user: User; profile: Profile | null; schools: School[]; sports: Sport[];
  notifications: InAppNotification[];
  onRefreshNotifications: () => void;
  onOpenAlertLink: (url: unknown) => void;
  onRefreshOffline?: () => void;
  onBack: () => void;
}) {
  const [preferences, setPreferences] = useState<NotificationPreferences>(defaultNotificationPreferences);
  const [campaigns, setCampaigns] = useState<AlertCampaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [browserPermission, setBrowserPermission] = useState<BrowserPermissionState>(() => browserAlertPermission());
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' || navigator.onLine !== false));
  const [cacheSummary, setCacheSummary] = useState<Array<{ key: string; cachedAt: string | null }>>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [category, setCategory] = useState<'announcement' | 'breaking_news'>('announcement');
  const [target, setTarget] = useState<AlertTarget>('all');
  const [selectedSchool, setSelectedSchool] = useState('');
  const [selectedSport, setSelectedSport] = useState('');
  const [selectedRegion, setSelectedRegion] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [scheduledAt, setScheduledAt] = useState(() => new Date(Date.now() + 60 * 60 * 1000).toISOString());
  const staff = staffCanSchedule(profile?.role);
  const regions = useMemo(() => [...new Set(schools.map((school) => school.region).filter((region): region is string => Boolean(region)))].sort(), [schools]);
  const unreadCount = notifications.filter((item) => !item.read_at).length;

  const load = useCallback(async (showSpinner = true) => {
    if (!supabase) {
      setError('Connect to SouthGa+ to load notification preferences.');
      setLoadFailed(true);
      setLoading(false);
      return;
    }
    if (showSpinner) setLoading(true);
    try {
      const [nextPreferences, nextCampaigns] = await Promise.all([
        fetchNotificationPreferences(supabase),
        staff ? fetchAlertCampaigns(supabase) : Promise.resolve([]),
      ]);
      setPreferences(nextPreferences);
      setCampaigns(nextCampaigns);
      setError('');
      setLoadFailed(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Alert settings could not be loaded.');
      setLoadFailed(true);
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, [staff]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const refreshSummary = () => {
      void getOfflineCacheSummary(['core-v1', 'editorial-v1']).then(setCacheSummary).catch(() => undefined);
    };
    refreshSummary();
    setOnline(typeof navigator === 'undefined' || navigator.onLine !== false);
    setBrowserPermission(browserAlertPermission());
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    const refreshPermission = () => setBrowserPermission(browserAlertPermission());
    if (typeof window !== 'undefined') {
      window.addEventListener('online', goOnline);
      window.addEventListener('offline', goOffline);
    }
    if (Platform.OS === 'web' && typeof document !== 'undefined') document.addEventListener('visibilitychange', refreshPermission);
    const timer = setInterval(refreshSummary, 15_000);
    return () => {
      clearInterval(timer);
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', goOnline);
        window.removeEventListener('offline', goOffline);
      }
      if (Platform.OS === 'web' && typeof document !== 'undefined') document.removeEventListener('visibilitychange', refreshPermission);
    };
  }, []);

  useEffect(() => {
    if (!supabase || !preferences.push_enabled || !projectId || (Platform.OS !== 'ios' && Platform.OS !== 'android')) return;
    let active = true;
    void (async () => {
      try {
        const permission = await Notifications.getPermissionsAsync();
        const granted = permission.granted || permission.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
        if (!granted) { if (active) setPermissionDenied(true); return; }
        const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
        if (!active) return;
        await registerPushDevice(supabase, token, Platform.OS);
        await SecureStore.setItemAsync(tokenStorageKey, token);
        setPermissionDenied(false);
      } catch {
        if (active) setError('Push alerts could not be synchronized. Keep this screen open when online and try again.');
      }
    })();
    return () => { active = false; };
  }, [preferences.push_enabled, user.id]);

  const savePreferences = async (next: NotificationPreferences, success: string) => {
    if (!supabase) return;
    setBusy(true); setError(''); setMessage('');
    try {
      await saveNotificationPreferences(supabase, next);
      setPreferences(next);
      if (!next.push_enabled) {
        if (Platform.OS === 'web') await unregisterBrowserAlertDevice(supabase);
        else {
          await unregisterPushDevices(supabase);
          await SecureStore.deleteItemAsync(tokenStorageKey);
        }
      }
      setMessage(success);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Notification preferences could not be saved.');
    } finally { setBusy(false); }
  };

  const requestPushPermission = async () => {
    if (!supabase) return;
    if (Platform.OS === 'web') {
      setBusy(true); setError(''); setMessage('');
      try {
        const permission = await requestBrowserAlertPermission();
        setBrowserPermission(permission);
        if (permission === 'unsupported') {
          setError('This browser does not support notification permission prompts. In-app alerts remain available below.');
          return;
        }
        if (permission === 'denied') {
          setPermissionDenied(true);
          setError('Browser notifications are blocked. Allow notifications for this site in browser settings; in-app alerts still work.');
          return;
        }
        if (permission !== 'granted') {
          setPermissionDenied(false);
          setError('Notification permission was not granted yet. Try again when ready.');
          return;
        }
        await registerBrowserAlertDevice(supabase);
        await saveNotificationPreferences(supabase, { ...preferences, push_enabled: true });
        setPreferences((current) => ({ ...current, push_enabled: true }));
        setPermissionDenied(false);
        setMessage('Browser alerts are enabled. Matching alerts also appear in your in-app inbox.');
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : 'Browser alert registration failed.');
      } finally { setBusy(false); }
      return;
    }
    if (!projectId) {
      setError('Push registration is not configured yet. Add EXPO_PUBLIC_EAS_PROJECT_ID and push credentials to enable device alerts.');
      return;
    }
    if (Platform.OS !== 'ios' && Platform.OS !== 'android') {
      setError('Push alerts are available on iOS, Android, and web.');
      return;
    }
    setBusy(true); setError(''); setMessage('');
    try {
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('southga-alerts', {
          name: 'SouthGa+ alerts', importance: Notifications.AndroidImportance.DEFAULT, vibrationPattern: [0, 180, 120, 180],
        });
      }
      let permission = await Notifications.getPermissionsAsync();
      let granted = permission.granted || permission.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
      if (!granted && permission.status !== 'denied') {
        permission = await Notifications.requestPermissionsAsync();
        granted = permission.granted || permission.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
      }
      if (!granted) {
        setPermissionDenied(true);
        setError('Notifications are not permitted on this device. You can allow them in device Settings; in-app alert preferences remain available.');
        return;
      }
      const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
      await registerPushDevice(supabase, token, Platform.OS);
      await SecureStore.setItemAsync(tokenStorageKey, token);
      await saveNotificationPreferences(supabase, { ...preferences, push_enabled: true });
      setPreferences((current) => ({ ...current, push_enabled: true }));
      setPermissionDenied(false);
      setMessage('Push alerts are enabled for this device.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Push registration failed.');
    } finally { setBusy(false); }
  };

  const updateToggle = (key: keyof Omit<NotificationPreferences, 'push_enabled'>, value: boolean) => {
    void savePreferences({ ...preferences, [key]: value }, 'Notification preferences saved.');
  };

  const openInboxItem = (notification: InAppNotification) => {
    if (!supabase) return;
    if (notification.link_url) onOpenAlertLink(notification.link_url);
    if (!notification.read_at) {
      void markInAppNotificationRead(supabase, notification.id)
        .then(onRefreshNotifications)
        .catch((caught) => setError(caught instanceof Error ? caught.message : 'The alert could not be marked as read.'));
    }
  };

  const markInboxItemRead = (notification: InAppNotification) => {
    if (!supabase) return;
    void markInAppNotificationRead(supabase, notification.id)
      .then(onRefreshNotifications)
      .catch((caught) => setError(caught instanceof Error ? caught.message : 'The alert could not be marked as read.'));
  };

  const markAllRead = () => {
    if (!supabase) return;
    void markAllInAppNotificationsRead(supabase, user.id)
      .then(() => { onRefreshNotifications(); setMessage('All in-app alerts marked as read.'); })
      .catch((caught) => setError(caught instanceof Error ? caught.message : 'Alerts could not be marked as read.'));
  };

  const createCampaign = async () => {
    if (!supabase) return;
    const parsedSchedule = new Date(scheduledAt);
    if (!title.trim() || title.trim().length < 3 || body.trim().length < 8) {
      setError('Add a headline and a message of at least 8 characters.');
      return;
    }
    if (!scheduledAt.trim() || Number.isNaN(parsedSchedule.getTime()) || parsedSchedule.getTime() < Date.now() - 30_000) {
      setError('Set a valid future publication time in ISO 8601 format, including Z or a UTC offset.');
      return;
    }
    if ((target === 'school' && !selectedSchool) || (target === 'sport' && !selectedSport) || (target === 'region' && !selectedRegion)) {
      setError('Choose the school, sport, or region for this audience.');
      return;
    }
    if (linkUrl.trim() && !/^https:\/\//i.test(linkUrl.trim()) && !/^southgaplus:\/\/(article|game)\//i.test(linkUrl.trim())) {
      setError('Links must use HTTPS or a SouthGa+ article/game link.');
      return;
    }
    setBusy(true); setError(''); setMessage('');
    try {
      await createAlertCampaign(supabase, {
        category, target, title, body, linkUrl,
        schoolId: target === 'school' ? selectedSchool : null,
        sportId: target === 'sport' ? selectedSport : null,
        region: target === 'region' ? selectedRegion : null,
        scheduledAt: parsedSchedule.toISOString(),
      });
      setMessage('Alert scheduled. Matching members get an in-app notification; opted-in devices receive a push attempt.');
      setTitle(''); setBody(''); setLinkUrl('');
      await load(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The alert could not be scheduled.');
    } finally { setBusy(false); }
  };

  const confirmCancel = (campaign: AlertCampaign) => {
    Alert.alert('Cancel this alert?', `“${campaign.title}” will not be sent.`, [
      { text: 'Keep alert', style: 'cancel' },
      { text: 'Cancel alert', style: 'destructive', onPress: () => {
        if (!supabase) return;
        setBusy(true);
        void cancelAlertCampaign(supabase, campaign.id)
          .then(() => load(false))
          .then(() => setMessage('Scheduled alert cancelled.'))
          .catch((caught) => setError(caught instanceof Error ? caught.message : 'The alert could not be cancelled.'))
          .finally(() => setBusy(false));
      } },
    ]);
  };

  if (loading) return <ScrollPage><ActionButton label="‹  Back" variant="quiet" compact onPress={onBack} /><LoadingState label="Loading your alert preferences…" /></ScrollPage>;

  return (
    <ScrollPage>
      <ActionButton label="‹  Back to profile" variant="quiet" compact onPress={onBack} />
      <View style={s.heading}>
        <Text style={ui.eyebrow}>YOUR SOUTHGA+ ACCOUNT</Text>
        <Text style={ui.screenTitle}>Alerts & offline</Text>
        <Text style={ui.screenSubtitle}>Choose the updates you want. Public schedules, scores, and published stories are saved on this device after they load online.</Text>
      </View>
      {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
      {loadFailed ? <ActionButton label="Retry loading alert settings" variant="secondary" compact onPress={() => void load()} disabled={busy} /> : null}
      {message ? <Text accessibilityRole="alert" style={s.success}>{message}</Text> : null}
      <View style={s.card}>
        <SectionTitle title="In-app alert preferences" />
        <ToggleRow label="Announcements" detail="Targeted regional and school announcements." value={preferences.announcements_enabled} disabled={busy || loadFailed} onPress={() => updateToggle('announcements_enabled', !preferences.announcements_enabled)} />
        <ToggleRow label="Breaking news" detail="Editor- or owner-published breaking coverage." value={preferences.breaking_news_enabled} disabled={busy || loadFailed} onPress={() => updateToggle('breaking_news_enabled', !preferences.breaking_news_enabled)} />
        <ToggleRow label="Favorite-school score updates" detail="Score changes for schools you follow or teams you favorite." value={preferences.favorite_scores_enabled} disabled={busy || loadFailed} onPress={() => updateToggle('favorite_scores_enabled', !preferences.favorite_scores_enabled)} />
      </View>
      <View style={s.card}>
        <SectionTitle title={`In-app alerts${unreadCount ? ` · ${unreadCount} unread` : ''}`} action={unreadCount ? 'MARK ALL READ' : undefined} onAction={unreadCount ? markAllRead : undefined} />
        <Text style={s.copy}>Announcements, breaking-news alerts, and favorite-school score updates are kept here with your account.</Text>
        {notifications.length ? notifications.slice(0, 12).map((notification) => (
          <View key={notification.id} style={[s.notificationItem, !notification.read_at && s.notificationUnread]}>
            <View style={s.notificationTop}>
              {!notification.read_at ? <View style={s.unreadDot} /> : null}
              <Text style={s.notificationTitle}>{notification.title}</Text>
              {!notification.read_at ? <Tag tone="live">NEW</Tag> : null}
            </View>
            {notification.body ? <Text style={s.copy}>{notification.body}</Text> : null}
            <Text style={s.notificationMeta}>{formatDate(notification.created_at)} · {roleLabel(notification.kind)}</Text>
            <View style={s.notificationActions}>
              {notification.link_url ? <ActionButton label="Open alert" compact variant="secondary" onPress={() => openInboxItem(notification)} /> : null}
              {!notification.read_at ? <ActionButton label="Mark read" compact variant="quiet" onPress={() => markInboxItemRead(notification)} /> : null}
            </View>
          </View>
        )) : <Text style={s.copy}>No in-app alerts yet. Follow schools and enable the categories above to receive matching updates.</Text>}
      </View>
      <View style={s.card}>
        <SectionTitle title={Platform.OS === 'web' ? 'Browser notifications' : 'Push notifications'} />
        {Platform.OS === 'web' ? (
          <>
            <Text style={s.copy}>
              {!browserAlertSupport() || browserPermission === 'unsupported'
                ? 'This browser does not support notification permission prompts. Matching alerts still appear in the in-app inbox above.'
                : browserPermission === 'granted'
                  ? 'Browser notifications are allowed for this site. You can change this permission in browser settings.'
                  : browserPermission === 'denied'
                    ? 'Browser notifications are blocked for this site. In-app alerts above still work.'
                    : 'Allow browser notifications to get alerts while SouthGa+ is open in this browser.'}
            </Text>
            {permissionDenied ? <Text accessibilityRole="alert" style={s.permissionNote}>Notification permission is blocked. Allow notifications for this site in browser settings; in-app alerts remain available.</Text> : null}
            <ActionButton
              label={busy ? 'Updating…' : preferences.push_enabled ? 'Turn off browser alerts' : 'Enable browser alerts'}
              variant={preferences.push_enabled ? 'secondary' : 'primary'}
              onPress={() => preferences.push_enabled
                ? void savePreferences({ ...preferences, push_enabled: false }, 'Browser alerts turned off for this account.')
                : void requestPushPermission()}
              disabled={busy || loadFailed || ((!browserAlertSupport() || browserPermission === 'unsupported') && !preferences.push_enabled)}
            />
          </>
        ) : (
          <>
            {!projectId ? <Text style={s.copy}>Push setup is pending. Add EXPO_PUBLIC_EAS_PROJECT_ID and push credentials; no token is requested until configured.</Text> : null}
            {permissionDenied ? <Text accessibilityRole="alert" style={s.permissionNote}>Device notification permission is denied. In-app alerts remain available.</Text> : null}
            {permissionDenied ? <ActionButton label="Open device settings" variant="secondary" compact onPress={() => { void Linking.openSettings().catch(() => setError('Device settings could not be opened.')); }} /> : null}
            <ActionButton label={busy ? 'Updating…' : preferences.push_enabled ? 'Turn off push on this account' : 'Enable push on this device'} variant={preferences.push_enabled ? 'secondary' : 'primary'} onPress={() => preferences.push_enabled
              ? void savePreferences({ ...preferences, push_enabled: false }, 'Push alerts turned off for this account.')
              : void requestPushPermission()} disabled={busy || loadFailed || (!projectId && !preferences.push_enabled)} />
          </>
        )}
        {busy ? <ActivityIndicator color={palette.accent} accessibilityLabel="Saving alert settings" /> : null}
      </View>
      <View style={s.card}>
        <SectionTitle title="Offline reading" />
        <View style={s.offlineRow}>
          <Tag tone={online ? 'success' : 'warning'}>{online ? 'ONLINE' : 'OFFLINE'}</Tag>
          <Text style={s.offlineCopy}>{online ? 'Public data refreshes and saves automatically for offline reading.' : 'You are offline. The last saved public data remains available with its saved age.'}</Text>
        </View>
        {cacheSummary.map((item) => (
          <View key={item.key} style={s.cacheRow}>
            <Text style={s.title}>{item.key === 'core-v1' ? 'Schedules & scores' : 'Published stories'}</Text>
            <Text style={s.copy}>{item.cachedAt ? `Saved ${formatDate(item.cachedAt)}` : 'Not saved yet. Open SouthGa+ while online to store a copy.'}</Text>
          </View>
        ))}
        <ActionButton
          label="Refresh saved offline copy"
          variant="secondary"
          compact
          onPress={() => {
            onRefreshOffline?.();
            void getOfflineCacheSummary(['core-v1', 'editorial-v1']).then(setCacheSummary).catch(() => undefined);
            setTimeout(() => { void getOfflineCacheSummary(['core-v1', 'editorial-v1']).then(setCacheSummary).catch(() => undefined); }, 1500);
          }}
        />
        <Text style={s.copy}>When offline, SouthGa+ keeps showing the last successful public schedules, scores, and published stories with their saved age and source labels.</Text>
      </View>
      {staff ? (
        <View style={s.card}>
          <SectionTitle title="Schedule an alert" />
          <Text style={s.copy}>Owners and editors can schedule announcements and breaking-news alerts for a school, sport, region, or all members.</Text>
          <Text style={s.label}>ALERT TYPE</Text>
          <View style={s.choices}>
            <Choice label="Announcement" selected={category === 'announcement'} onPress={() => setCategory('announcement')} />
            <Choice label="Breaking news" selected={category === 'breaking_news'} onPress={() => setCategory('breaking_news')} />
          </View>
          <Text style={s.label}>AUDIENCE</Text>
          <View style={s.choices}>
            {(['all', 'region', 'school', 'sport'] as const).map((item) => <Choice key={item} label={item === 'all' ? 'All members' : item === 'region' ? 'Region' : item === 'school' ? 'School' : 'Sport'} selected={target === item} onPress={() => setTarget(item)} />)}
          </View>
          {target === 'region' ? <>
            <Text style={s.label}>REGION</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.choices}>{regions.map((region) => <Choice key={region} label={region} selected={selectedRegion === region} onPress={() => setSelectedRegion(region)} />)}</ScrollView>
          </> : null}
          {target === 'school' ? <>
            <Text style={s.label}>SCHOOL</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.choices}>{schools.filter((school) => school.is_active).map((school) => <Choice key={school.id} label={school.short_name || school.name} selected={selectedSchool === school.id} onPress={() => setSelectedSchool(school.id)} />)}</ScrollView>
          </> : null}
          {target === 'sport' ? <>
            <Text style={s.label}>SPORT</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.choices}>{sports.map((sport) => <Choice key={sport.id} label={sport.name} selected={selectedSport === sport.id} onPress={() => setSelectedSport(sport.id)} />)}</ScrollView>
          </> : null}
          <Field label="HEADLINE" value={title} onChangeText={setTitle} placeholder="A concise alert headline" maxLength={120} />
          <Field label="MESSAGE" value={body} onChangeText={setBody} placeholder="Use verified details for this audience" multiline maxLength={1000} />
          <Field label="LINK · OPTIONAL" value={linkUrl} onChangeText={setLinkUrl} placeholder="https://… or southgaplus://article/slug" autoCapitalize="none" />
          <Field label="SEND AT · ISO 8601 WITH UTC OFFSET" value={scheduledAt} onChangeText={setScheduledAt} placeholder="2026-10-15T18:30:00-04:00" autoCapitalize="none" maxLength={40} />
          <ActionButton label={busy ? 'Scheduling…' : 'Schedule alert'} onPress={() => void createCampaign()} disabled={busy || loadFailed} />
        </View>
      ) : null}
      {staff ? (
        <View>
          <SectionTitle title="Recent scheduled alerts" />
          {campaigns.filter((campaign) => campaign.status === 'scheduled').length ? campaigns.filter((campaign) => campaign.status === 'scheduled').map((campaign) => (
            <View key={campaign.id} style={s.campaign}>
              <View style={s.campaignTop}>
                <View style={s.campaignText}>
                  <Text style={s.title}>{campaign.title}</Text>
                  <Text style={s.copy}>{roleLabel(campaign.category)} · {campaign.target_scope.replaceAll('_', ' ')} · {formatDate(campaign.scheduled_at)}</Text>
                </View>
                <Tag tone="warning">SCHEDULED</Tag>
              </View>
              <Text style={s.copy} numberOfLines={3}>{campaign.body}</Text>
              <ActionButton label="Cancel scheduled alert" variant="quiet" compact onPress={() => confirmCancel(campaign)} disabled={busy || loadFailed} />
            </View>
          )) : <EmptyState title="No alerts are scheduled" detail="Your future announcements and breaking-news alerts will appear here." />}
        </View>
      ) : null}
    </ScrollPage>
  );
}

const t = (fontSize: number, color: string = palette.text, fontWeight: TextStyle['fontWeight'] = '400'): TextStyle => ({ fontSize, color, fontWeight });
const card: ViewStyle = { backgroundColor: palette.surface, borderRadius: 20, padding: 16, gap: 12 };
const row: ViewStyle = { flexDirection: 'row', alignItems: 'center', gap: 10 };
const wrap: ViewStyle = { flexDirection: 'row', flexWrap: 'wrap', gap: 8 };
const line: ViewStyle = { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#48484A' };
const banner = (color: string, backgroundColor: string): TextStyle => ({ color, backgroundColor, fontSize: 13, lineHeight: 18, padding: 14, borderRadius: 14 });

export const alertStyles = StyleSheet.create({
  heading: { gap: 2 },
  card,
  title: t(17, palette.text, '600'),
  copy: { ...t(13, palette.muted), lineHeight: 18 },
  label: t(12, palette.muted, '600'),
  toggleRow: { ...line, ...row, gap: 12, minHeight: 64, paddingVertical: 10 },
  toggleCopy: { flex: 1, gap: 2 },
  switch: { width: 51, height: 31, padding: 2, borderRadius: 16, backgroundColor: '#39393D', justifyContent: 'center' },
  switchOn: { backgroundColor: palette.green },
  switchKnob: { width: 27, height: 27, borderRadius: 14, backgroundColor: '#FFFFFF' },
  switchKnobOn: { alignSelf: 'flex-end' },
  disabled: { opacity: 0.45 },
  choices: wrap,
  choice: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 22, backgroundColor: palette.surfaceRaised },
  choiceSelected: { backgroundColor: palette.text },
  choiceText: t(15, palette.silver, '600'),
  choiceTextSelected: { color: '#000000' },
  error: banner('#FFC7C3', palette.accentSoft),
  success: banner('#B9F2C9', '#10291A'),
  permissionNote: banner(palette.gold, '#2B2608'),
  notificationItem: { gap: 8, padding: 14, borderRadius: 14, backgroundColor: palette.surfaceRaised, borderWidth: 1, borderColor: 'transparent' },
  notificationUnread: { borderColor: palette.accentBorder },
  notificationTop: row,
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: palette.accent },
  notificationTitle: { ...t(15, palette.text, '600'), flex: 1 },
  notificationMeta: { ...t(12, palette.muted), textTransform: 'capitalize' },
  notificationActions: wrap,
  offlineRow: row,
  offlineCopy: { ...t(13, palette.muted), flex: 1, lineHeight: 18 },
  cacheRow: { ...line, gap: 2, paddingTop: 10 },
  campaign: { ...card, gap: 8, marginBottom: 12 },
  campaignTop: { ...row, alignItems: 'flex-start' },
  campaignText: { flex: 1, gap: 2 },
});

const s = alertStyles;
