begin;

create extension if not exists pg_net with schema extensions;

create table if not exists public.notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  announcements_enabled boolean not null default true,
  breaking_news_enabled boolean not null default true,
  favorite_scores_enabled boolean not null default true,
  push_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.notification_preferences enable row level security;
revoke all on public.notification_preferences from public, anon, authenticated;
grant select on public.notification_preferences to authenticated;
drop policy if exists notification_preferences_own_read on public.notification_preferences;
create policy notification_preferences_own_read on public.notification_preferences
  for select to authenticated using (user_id = auth.uid());

create table if not exists public.push_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  expo_push_token text not null unique,
  platform text not null check (platform in ('ios', 'android')),
  enabled boolean not null default true,
  registered_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index if not exists push_devices_user_enabled_idx on public.push_devices(user_id) where enabled;
alter table public.push_devices enable row level security;
revoke all on public.push_devices from public, anon, authenticated;

create table if not exists public.alert_campaigns (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('announcement', 'breaking_news')),
  target_scope text not null check (target_scope in ('all', 'region', 'school', 'sport')),
  school_id uuid references public.schools(id) on delete set null,
  sport_id uuid references public.sports(id) on delete set null,
  region text,
  title text not null check (char_length(btrim(title)) between 3 and 120),
  body text not null check (char_length(btrim(body)) between 8 and 1000),
  link_url text,
  scheduled_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled', 'sent', 'cancelled')),
  sent_at timestamptz,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  check (
    (target_scope = 'all' and school_id is null and sport_id is null and region is null)
    or (target_scope = 'region' and school_id is null and sport_id is null and nullif(btrim(region), '') is not null)
    or (target_scope = 'school' and school_id is not null and sport_id is null and region is null)
    or (target_scope = 'sport' and school_id is null and sport_id is not null and region is null)
  )
);
create index if not exists alert_campaigns_due_idx on public.alert_campaigns(scheduled_at) where status = 'scheduled';
alter table public.alert_campaigns enable row level security;
revoke all on public.alert_campaigns from public, anon, authenticated;
grant select on public.alert_campaigns to authenticated;
drop policy if exists alert_campaigns_staff_read on public.alert_campaigns;
create policy alert_campaigns_staff_read on public.alert_campaigns
  for select to authenticated using (public.my_role() in ('owner', 'editor'));

create or replace function public.save_notification_preferences(
  p_announcements_enabled boolean,
  p_breaking_news_enabled boolean,
  p_favorite_scores_enabled boolean,
  p_push_enabled boolean
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if auth.uid() is null then raise exception 'Sign in to update notification preferences' using errcode = '42501'; end if;
  insert into public.notification_preferences (
    user_id, announcements_enabled, breaking_news_enabled, favorite_scores_enabled, push_enabled, updated_at
  ) values (
    auth.uid(), p_announcements_enabled, p_breaking_news_enabled, p_favorite_scores_enabled, p_push_enabled, now()
  )
  on conflict (user_id) do update set
    announcements_enabled = excluded.announcements_enabled,
    breaking_news_enabled = excluded.breaking_news_enabled,
    favorite_scores_enabled = excluded.favorite_scores_enabled,
    push_enabled = excluded.push_enabled,
    updated_at = now();
end;
$$;

create or replace function public.register_push_device(p_expo_push_token text, p_platform text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if auth.uid() is null then raise exception 'Sign in to register push notifications' using errcode = '42501'; end if;
  if p_platform not in ('ios', 'android') then raise exception 'Unsupported push device platform'; end if;
  if p_expo_push_token is null or char_length(p_expo_push_token) not between 20 and 255
    or position(' ' in p_expo_push_token) > 0
    or not (
      (left(p_expo_push_token, 14) = 'ExpoPushToken[' or left(p_expo_push_token, 18) = 'ExponentPushToken[')
      and right(p_expo_push_token, 1) = ']'
    ) then
    raise exception 'The Expo push token is invalid';
  end if;
  insert into public.push_devices (user_id, expo_push_token, platform, enabled, registered_at, last_seen_at)
  values (auth.uid(), p_expo_push_token, p_platform, true, now(), now())
  on conflict (expo_push_token) do update set
    user_id = excluded.user_id, platform = excluded.platform, enabled = true, last_seen_at = now();
  insert into public.notification_preferences (user_id, push_enabled)
  values (auth.uid(), true)
  on conflict (user_id) do update set push_enabled = true, updated_at = now();
end;
$$;

create or replace function public.unregister_push_device(p_expo_push_token text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if auth.uid() is null then raise exception 'Sign in to unregister this push device' using errcode = '42501'; end if;
  update public.push_devices set enabled = false, last_seen_at = now()
  where user_id = auth.uid() and expo_push_token = p_expo_push_token;
end;
$$;

create or replace function public.unregister_push_devices()
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if auth.uid() is null then raise exception 'Sign in to unregister push devices' using errcode = '42501'; end if;
  update public.push_devices set enabled = false, last_seen_at = now() where user_id = auth.uid();
end;
$$;

create or replace function public.create_alert_campaign(
  p_category text,
  p_target_scope text,
  p_title text,
  p_body text,
  p_link_url text,
  p_school_id uuid,
  p_sport_id uuid,
  p_region text,
  p_scheduled_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  campaign_id uuid;
begin
  if auth.uid() is null or public.my_role() not in ('owner', 'editor') then
    raise exception 'Only the owner and editors can schedule alerts' using errcode = '42501';
  end if;
  if p_category not in ('announcement', 'breaking_news') then raise exception 'Choose an announcement or breaking-news alert'; end if;
  if p_target_scope not in ('all', 'region', 'school', 'sport') then raise exception 'Choose a valid alert audience'; end if;
  if p_title is null or char_length(btrim(p_title)) not between 3 and 120 then raise exception 'Alert titles must be 3 to 120 characters'; end if;
  if p_body is null or char_length(btrim(p_body)) not between 8 and 1000 then raise exception 'Alert messages must be 8 to 1000 characters'; end if;
  if p_scheduled_at is null or p_scheduled_at < now() then raise exception 'Choose a future alert time'; end if;
  if p_link_url is not null and p_link_url !~* '^(https://[^[:space:]]+|southgaplus://(article|game)/[A-Za-z0-9%._~-]+)$' then
    raise exception 'Alert links must use HTTPS or a supported SouthGa+ article/game link';
  end if;
  if p_target_scope = 'school' and (p_school_id is null or not exists (select 1 from public.schools where id = p_school_id and is_active)) then
    raise exception 'Choose an active school';
  end if;
  if p_target_scope = 'sport' and (p_sport_id is null or not exists (select 1 from public.sports where id = p_sport_id)) then
    raise exception 'Choose an existing sport';
  end if;
  if p_target_scope = 'region' and (nullif(btrim(p_region), '') is null or not exists (
    select 1 from public.schools where region = btrim(p_region) and is_active
  )) then raise exception 'Choose a region used by an active school'; end if;
  if (p_target_scope <> 'school' and p_school_id is not null)
    or (p_target_scope <> 'sport' and p_sport_id is not null)
    or (p_target_scope <> 'region' and p_region is not null) then
    raise exception 'Only the selected audience target may be supplied';
  end if;
  insert into public.alert_campaigns (
    category, target_scope, school_id, sport_id, region, title, body, link_url, scheduled_at, created_by
  ) values (
    p_category, p_target_scope, p_school_id, p_sport_id, nullif(btrim(p_region), ''),
    btrim(p_title), btrim(p_body), nullif(btrim(p_link_url), ''), p_scheduled_at, auth.uid()
  ) returning id into campaign_id;
  return campaign_id;
end;
$$;

create or replace function public.cancel_alert_campaign(p_campaign_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if auth.uid() is null or public.my_role() not in ('owner', 'editor') then
    raise exception 'Only the owner and editors can cancel scheduled alerts' using errcode = '42501';
  end if;
  update public.alert_campaigns set status = 'cancelled'
  where id = p_campaign_id and status = 'scheduled';
  if not found then raise exception 'This alert is no longer scheduled'; end if;
end;
$$;

create or replace function public.dispatch_user_alert(
  p_user_id uuid,
  p_category text,
  p_title text,
  p_body text,
  p_link_url text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  category_enabled boolean;
  push_enabled boolean;
  device record;
begin
  select
    case p_category
      when 'announcement' then coalesce(pref.announcements_enabled, true)
      when 'breaking_news' then coalesce(pref.breaking_news_enabled, true)
      when 'score_update' then coalesce(pref.favorite_scores_enabled, true)
      else false
    end,
    coalesce(pref.push_enabled, false)
  into category_enabled, push_enabled
  from public.profiles p
  left join public.notification_preferences pref on pref.user_id = p.id
  where p.id = p_user_id;
  if not found or not category_enabled then return; end if;

  insert into public.notifications (user_id, title, body, link_url, kind)
  values (p_user_id, left(btrim(p_title), 120), left(btrim(p_body), 1000), p_link_url, p_category);

  if not push_enabled then return; end if;
  for device in
    select expo_push_token from public.push_devices where user_id = p_user_id and enabled
  loop
    begin
      perform net.http_post(
        url := 'https://exp.host/--/api/v2/push/send',
        body := jsonb_build_object(
          'to', device.expo_push_token,
          'title', left(btrim(p_title), 120),
          'body', left(btrim(p_body), 1000),
          'sound', 'default',
          'channelId', 'southga-alerts',
          'data', jsonb_build_object('link_url', p_link_url)
        ),
        headers := '{"Content-Type":"application/json"}'::jsonb,
        timeout_milliseconds := 10000
      );
    exception when others then
      raise warning 'SouthGa+ push request could not be queued for user %: %', p_user_id, sqlerrm;
    end;
  end loop;
end;
$$;

create or replace function public.deliver_due_alert_campaigns()
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  campaign record;
  recipient record;
begin
  for campaign in
    select * from public.alert_campaigns
    where status = 'scheduled' and scheduled_at <= now()
    order by scheduled_at
    for update skip locked
    limit 50
  loop
    for recipient in
      select p.id
      from public.profiles p
      left join public.notification_preferences pref on pref.user_id = p.id
      where case campaign.category
        when 'announcement' then coalesce(pref.announcements_enabled, true)
        when 'breaking_news' then coalesce(pref.breaking_news_enabled, true)
        else false
      end
      and case campaign.target_scope
        when 'all' then true
        when 'school' then
          exists (select 1 from public.follows f where f.user_id = p.id and f.school_id = campaign.school_id)
          or exists (
            select 1 from public.favorites fav left join public.teams t on t.id = fav.team_id
            where fav.user_id = p.id and (fav.school_id = campaign.school_id or t.school_id = campaign.school_id)
          )
        when 'sport' then exists (
          select 1 from public.favorites fav left join public.teams t on t.id = fav.team_id
          where fav.user_id = p.id and (fav.sport_id = campaign.sport_id or t.sport_id = campaign.sport_id)
        )
        when 'region' then
          exists (
            select 1 from public.follows f join public.schools s on s.id = f.school_id
            where f.user_id = p.id and s.region = campaign.region
          )
          or exists (
            select 1 from public.favorites fav
            left join public.schools fs on fs.id = fav.school_id
            left join public.teams t on t.id = fav.team_id
            left join public.schools ts on ts.id = t.school_id
            where fav.user_id = p.id and (fs.region = campaign.region or ts.region = campaign.region)
          )
        else false
      end
    loop
      begin
        perform public.dispatch_user_alert(
          recipient.id, campaign.category, campaign.title, campaign.body, campaign.link_url
        );
      exception when others then
        raise warning 'SouthGa+ campaign % could not alert user %: %', campaign.id, recipient.id, sqlerrm;
      end;
    end loop;
    update public.alert_campaigns set status = 'sent', sent_at = now() where id = campaign.id;
  end loop;
end;
$$;

create or replace function public.notify_favorite_school_score_change()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  recipient record;
  home_name text;
  away_name text;
  sport_name text;
  alert_body text;
begin
  if tg_op = 'UPDATE'
    and new.home_score is not distinct from old.home_score
    and new.away_score is not distinct from old.away_score
    and new.status is not distinct from old.status
    and new.published is not distinct from old.published then
    return new;
  end if;
  if not new.published or new.status not in ('live', 'final')
    or new.home_score is null or new.away_score is null then
    return new;
  end if;

  select coalesce(nullif(ht.name, ''), hs.short_name, hs.name || ' ' || sp.name),
         coalesce(nullif(at.name, ''), aschool.short_name, aschool.name || ' ' || sp.name), sp.name
  into home_name, away_name, sport_name
  from public.games g
  join public.teams ht on ht.id = g.home_team_id
  join public.schools hs on hs.id = ht.school_id
  join public.teams at on at.id = g.away_team_id
  join public.schools aschool on aschool.id = at.school_id
  join public.sports sp on sp.id = g.sport_id
  where g.id = new.id;

  alert_body := format('%s %s, %s %s · %s', away_name, new.away_score, home_name, new.home_score, upper(new.status));
  for recipient in
    select distinct p.id
    from public.profiles p
    left join public.notification_preferences pref on pref.user_id = p.id
    where coalesce(pref.favorite_scores_enabled, true)
      and (
        exists (select 1 from public.follows f where f.user_id = p.id and f.school_id in (
          select school_id from public.teams where id in (new.home_team_id, new.away_team_id)
        ))
        or exists (
          select 1 from public.favorites fav left join public.teams t on t.id = fav.team_id
          where fav.user_id = p.id and (
            fav.school_id in (select school_id from public.teams where id in (new.home_team_id, new.away_team_id))
            or fav.team_id in (new.home_team_id, new.away_team_id)
          )
        )
      )
  loop
    begin
      perform public.dispatch_user_alert(
        recipient.id,
        'score_update',
        format('%s score update', coalesce(sport_name, 'SouthGa+')),
        alert_body,
        'southgaplus://game/' || new.id::text
      );
    exception when others then
      raise warning 'SouthGa+ score alert could not be created for user %: %', recipient.id, sqlerrm;
    end;
  end loop;
  return new;
end;
$$;

create trigger games_score_alert_after_insert
  after insert on public.games
  for each row execute function public.notify_favorite_school_score_change();
create trigger games_score_alert_after_score_update
  after update of home_score, away_score, status, published on public.games
  for each row execute function public.notify_favorite_school_score_change();

revoke all on function public.dispatch_user_alert(uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function public.deliver_due_alert_campaigns() from public, anon, authenticated;
revoke all on function public.notify_favorite_school_score_change() from public, anon, authenticated;
revoke all on function public.save_notification_preferences(boolean, boolean, boolean, boolean) from public, anon;
revoke all on function public.register_push_device(text, text) from public, anon;
revoke all on function public.unregister_push_device(text) from public, anon;
revoke all on function public.unregister_push_devices() from public, anon;
revoke all on function public.create_alert_campaign(text, text, text, text, text, uuid, uuid, text, timestamptz) from public, anon;
revoke all on function public.cancel_alert_campaign(uuid) from public, anon;
grant execute on function public.save_notification_preferences(boolean, boolean, boolean, boolean) to authenticated;
grant execute on function public.register_push_device(text, text) to authenticated;
grant execute on function public.unregister_push_device(text) to authenticated;
grant execute on function public.unregister_push_devices() to authenticated;
grant execute on function public.create_alert_campaign(text, text, text, text, text, uuid, uuid, text, timestamptz) to authenticated;
grant execute on function public.cancel_alert_campaign(uuid) to authenticated;

do $$
declare
  existing_job bigint;
begin
  for existing_job in select jobid from cron.job where jobname = 'southgaplus-alert-campaign-delivery' loop
    perform cron.unschedule(existing_job);
  end loop;
  perform cron.schedule(
    'southgaplus-alert-campaign-delivery',
    '* * * * *',
    'select public.deliver_due_alert_campaigns()'
  );
end;
$$;

commit;
