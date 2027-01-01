import type { supabase } from './supabase';

type Client = NonNullable<typeof supabase>;

export interface NotificationPreferences {
  announcements_enabled: boolean;
  breaking_news_enabled: boolean;
  favorite_scores_enabled: boolean;
  push_enabled: boolean;
}

export const defaultNotificationPreferences: NotificationPreferences = {
  announcements_enabled: true,
  breaking_news_enabled: true,
  favorite_scores_enabled: true,
  push_enabled: false,
};

export type AlertCategory = 'announcement' | 'breaking_news' | 'score_update';
export type AlertTarget = 'all' | 'region' | 'school' | 'sport' | 'favorites';
export type AlertCampaignStatus = 'scheduled' | 'sent' | 'cancelled';

export interface AlertCampaign {
  id: string;
  category: AlertCategory;
  target_scope: AlertTarget;
  school_id: string | null;
  sport_id: string | null;
  region: string | null;
  title: string;
  body: string;
  link_url: string | null;
  scheduled_at: string;
  status: AlertCampaignStatus;
  sent_at: string | null;
  created_at: string;
}

export async function fetchNotificationPreferences(client: Client): Promise<NotificationPreferences> {
  const { data, error } = await client
    .from('notification_preferences')
    .select('announcements_enabled,breaking_news_enabled,favorite_scores_enabled,push_enabled')
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? data as NotificationPreferences : defaultNotificationPreferences;
}

export async function saveNotificationPreferences(client: Client, preferences: NotificationPreferences): Promise<void> {
  const { error } = await client.rpc('save_notification_preferences', {
    p_announcements_enabled: preferences.announcements_enabled,
    p_breaking_news_enabled: preferences.breaking_news_enabled,
    p_favorite_scores_enabled: preferences.favorite_scores_enabled,
    p_push_enabled: preferences.push_enabled,
  });
  if (error) throw new Error(error.message);
}

export async function registerPushDevice(client: Client, token: string, platform: 'ios' | 'android'): Promise<void> {
  const { error } = await client.rpc('register_push_device', { p_expo_push_token: token, p_platform: platform });
  if (error) throw new Error(error.message);
}

export async function unregisterPushDevice(client: Client, token: string): Promise<void> {
  const { error } = await client.rpc('unregister_push_device', { p_expo_push_token: token });
  if (error) throw new Error(error.message);
}

export async function unregisterPushDevices(client: Client): Promise<void> {
  const { error } = await client.rpc('unregister_push_devices');
  if (error) throw new Error(error.message);
}

export async function fetchAlertCampaigns(client: Client): Promise<AlertCampaign[]> {
  const { data, error } = await client
    .from('alert_campaigns')
    .select('id,category,target_scope,school_id,sport_id,region,title,body,link_url,scheduled_at,status,sent_at,created_at')
    .order('created_at', { ascending: false })
    .limit(30);
  if (error) throw new Error(error.message);
  return (data ?? []) as AlertCampaign[];
}

export async function createAlertCampaign(client: Client, input: {
  category: 'announcement' | 'breaking_news';
  target: AlertTarget;
  title: string;
  body: string;
  linkUrl: string;
  schoolId: string | null;
  sportId: string | null;
  region: string | null;
  scheduledAt: string;
}): Promise<void> {
  const { error } = await client.rpc('create_alert_campaign', {
    p_category: input.category,
    p_target_scope: input.target,
    p_title: input.title.trim(),
    p_body: input.body.trim(),
    p_link_url: input.linkUrl.trim() || null,
    p_school_id: input.schoolId,
    p_sport_id: input.sportId,
    p_region: input.region,
    p_scheduled_at: input.scheduledAt,
  });
  if (error) throw new Error(error.message);
}

export async function cancelAlertCampaign(client: Client, campaignId: string): Promise<void> {
  const { error } = await client.rpc('cancel_alert_campaign', { p_campaign_id: campaignId });
  if (error) throw new Error(error.message);
}
