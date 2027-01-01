begin;

-- The designated owner is a single trusted identity provisioned only in the SQL Editor.
create table if not exists public.owner_control_settings (
  id integer primary key default 1 check (id = 1),
  owner_user_id uuid references auth.users(id) on delete restrict,
  updated_at timestamptz not null default now()
);
insert into public.owner_control_settings (id, owner_user_id)
values (1, null)
on conflict (id) do nothing;
alter table public.owner_control_settings enable row level security;
revoke all on public.owner_control_settings from public, anon, authenticated;

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.owner_control_settings o
    join public.profiles p on p.id = o.owner_user_id
    where o.id = 1 and o.owner_user_id = auth.uid() and p.role = 'owner'
  );
$$;

create or replace function public.guard_profile_role()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if current_user in ('postgres', 'service_role') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.role is distinct from 'reader' then
      raise exception 'Only trusted server-side setup can assign privileged roles' using errcode = '42501';
    end if;
    return new;
  end if;

  if new.role is distinct from old.role then
    if not public.is_owner() then
      raise exception 'Only the designated owner can change account roles' using errcode = '42501';
    end if;
    if new.role = 'owner' then
      raise exception 'The owner role can only be assigned in trusted SQL setup' using errcode = '42501';
    end if;
    if old.role = 'owner' and new.role <> 'owner' then
      raise exception 'The designated owner role cannot be removed from the app' using errcode = '42501';
    end if;
    if new.role in ('school_admin', 'contributor') and not exists (
      select 1 from public.school_staff_assignments a where a.user_id = new.id and a.access_role = new.role
    ) then
      raise exception 'Scoped staff roles require an owner-approved school assignment' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create table if not exists public.staff_access_requests (
  id uuid primary key default gen_random_uuid(),
  applicant_id uuid not null references public.profiles(id) on delete cascade,
  requested_role text not null check (requested_role in ('school_admin', 'contributor')),
  school_id uuid not null references public.schools(id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 10 and 1000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists staff_access_requests_one_pending_per_school
  on public.staff_access_requests(applicant_id, school_id) where status = 'pending';
create index if not exists staff_access_requests_pending_created_idx
  on public.staff_access_requests(status, created_at desc);
alter table public.staff_access_requests enable row level security;
revoke all on public.staff_access_requests from public, anon, authenticated;
grant select on public.staff_access_requests to authenticated;
create policy staff_access_requests_applicant_or_owner_read
  on public.staff_access_requests for select to authenticated
  using (applicant_id = auth.uid() or public.is_owner());

create table if not exists public.school_staff_assignments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  access_role text not null check (access_role in ('school_admin', 'contributor')),
  approved_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (user_id, school_id)
);
create index if not exists school_staff_assignments_school_idx on public.school_staff_assignments(school_id, access_role);
alter table public.school_staff_assignments enable row level security;
revoke all on public.school_staff_assignments from public, anon, authenticated;
grant select on public.school_staff_assignments to authenticated;
create policy school_staff_assignments_self_or_owner_read
  on public.school_staff_assignments for select to authenticated
  using (user_id = auth.uid() or public.is_owner());

create or replace function public.has_school_access(p_school_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select auth.uid() is not null and exists (
    select 1 from public.school_staff_assignments a
    where a.user_id = auth.uid() and a.school_id = p_school_id
  );
$$;
revoke all on function public.has_school_access(uuid) from public;
grant execute on function public.has_school_access(uuid) to anon, authenticated;

create or replace function public.school_admin_for_game(p_game_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.games g
    join public.teams t on t.id = g.home_team_id or t.id = g.away_team_id
    join public.school_staff_assignments a on a.school_id = t.school_id and a.user_id = auth.uid()
    where g.id = p_game_id and a.access_role = 'school_admin'
  );
$$;
revoke all on function public.school_admin_for_game(uuid) from public;
grant execute on function public.school_admin_for_game(uuid) to authenticated;

create or replace function public.school_admin_for_athlete(p_athlete_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select auth.uid() is not null and exists (
    select 1 from public.athletes a
    join public.school_staff_assignments s on s.school_id = a.school_id and s.user_id = auth.uid()
    where a.id = p_athlete_id and s.access_role = 'school_admin'
  );
$$;
revoke all on function public.school_admin_for_athlete(uuid) from public;
grant execute on function public.school_admin_for_athlete(uuid) to authenticated;

create or replace function public.school_admin_for_team(p_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select auth.uid() is not null and exists (
    select 1 from public.teams t
    join public.school_staff_assignments s on s.school_id = t.school_id and s.user_id = auth.uid()
    where t.id = p_team_id and s.access_role = 'school_admin'
  );
$$;
revoke all on function public.school_admin_for_team(uuid) from public;
grant execute on function public.school_admin_for_team(uuid) to authenticated;

create table if not exists public.platform_modules (
  module_key text primary key check (module_key in ('scores', 'newsroom', 'watch', 'athletics', 'community')),
  label text not null,
  enabled boolean not null default true,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.platform_modules (module_key, label, enabled) values
  ('scores', 'Scores & schedules', true),
  ('newsroom', 'Newsroom', true),
  ('watch', 'SouthGa Watch', true),
  ('athletics', 'Athletics & records', true),
  ('community', 'Regional history & community', true)
on conflict (module_key) do nothing;
alter table public.platform_modules enable row level security;
revoke all on public.platform_modules from public, anon, authenticated;
grant select on public.platform_modules to anon, authenticated;
create policy platform_modules_public_read on public.platform_modules for select to anon, authenticated using (true);

alter table public.community_announcements add column if not exists region text;
create or replace view public.community_public_announcements with (security_invoker = true) as
select a.id, a.school_id, a.sport_id, a.game_id, a.title, a.body, a.starts_at, a.ends_at, a.created_at, a.region
from public.community_announcements a
where a.published and a.starts_at <= pg_catalog.now()
  and (a.ends_at is null or a.ends_at > pg_catalog.now());
grant select (region) on public.community_announcements to anon, authenticated;

-- Only the designated owner can change platform-wide configuration and branding.
drop policy if exists announcements_admin_write on public.announcements;
create policy announcements_owner_write on public.announcements for all to authenticated
  using (public.is_owner()) with check (public.is_owner());
drop policy if exists branding_admin_write on public.branding;
create policy branding_owner_write on public.branding for all to authenticated
  using (public.is_owner()) with check (public.is_owner());
drop policy if exists schools_admin_write on public.schools;
create policy schools_owner_insert on public.schools for insert to authenticated with check (public.is_owner());
create policy schools_owner_delete on public.schools for delete to authenticated using (public.is_owner());
create policy schools_owner_or_assigned_update on public.schools for update to authenticated
  using (public.is_owner() or (public.my_role() = 'school_admin' and public.has_school_access(id)))
  with check (public.is_owner() or (public.my_role() = 'school_admin' and public.has_school_access(id)));
drop policy if exists schools_public_read on public.schools;
create policy schools_public_read on public.schools for select to anon, authenticated
  using (is_active or public.is_admin() or public.has_school_access(id));

drop policy if exists sports_admin_write on public.sports;
create policy sports_owner_write on public.sports for all to authenticated using (public.is_owner()) with check (public.is_owner());
drop policy if exists seasons_admin_write on public.seasons;
create policy seasons_owner_write on public.seasons for all to authenticated using (public.is_owner()) with check (public.is_owner());

-- Keep staff content workflows, but make deletion owner-only and school-admin writes school-scoped.
drop policy if exists teams_staff_write on public.teams;
create policy teams_staff_insert on public.teams for insert to authenticated
  with check (public.is_staff() or (public.my_role() = 'school_admin' and public.has_school_access(school_id)));
create policy teams_staff_update on public.teams for update to authenticated
  using (public.is_staff() or (public.my_role() = 'school_admin' and public.has_school_access(school_id)))
  with check (public.is_staff() or (public.my_role() = 'school_admin' and public.has_school_access(school_id)));
create policy teams_owner_delete on public.teams for delete to authenticated using (public.is_owner());

drop policy if exists games_staff_write on public.games;
create policy games_staff_insert on public.games for insert to authenticated
  with check (public.is_staff() or (public.my_role() = 'school_admin' and (public.school_admin_for_team(home_team_id) or public.school_admin_for_team(away_team_id))));
create policy games_staff_update on public.games for update to authenticated
  using (public.is_staff() or (public.my_role() = 'school_admin' and public.school_admin_for_game(id)))
  with check (public.is_staff() or (public.my_role() = 'school_admin' and (public.school_admin_for_team(home_team_id) or public.school_admin_for_team(away_team_id))));
create policy games_owner_delete on public.games for delete to authenticated using (public.is_owner());

-- Period scores follow the game scope and may only be removed by the owner.
drop policy if exists game_period_scores_staff_delete on public.game_period_scores;
create policy game_period_scores_owner_delete on public.game_period_scores for delete to authenticated using (public.is_owner());
drop policy if exists game_period_scores_staff_insert on public.game_period_scores;
create policy game_period_scores_staff_insert on public.game_period_scores for insert to authenticated
  with check ((public.is_staff() or (public.my_role() = 'school_admin' and public.school_admin_for_game(game_id))) and entered_by = auth.uid());
drop policy if exists game_period_scores_staff_update on public.game_period_scores;
create policy game_period_scores_staff_update on public.game_period_scores for update to authenticated
  using (public.is_staff() or (public.my_role() = 'school_admin' and public.school_admin_for_game(game_id)))
  with check ((public.is_staff() or (public.my_role() = 'school_admin' and public.school_admin_for_game(game_id))) and entered_by = auth.uid());

-- School-scoped staff can edit their own school's athletic records; global deletion is owner-only.
drop policy if exists athletes_staff_manage on public.athletes;
create policy athletes_staff_insert on public.athletes for insert to authenticated
  with check (public.is_staff() or (public.my_role() = 'school_admin' and public.has_school_access(school_id)));
create policy athletes_staff_update on public.athletes for update to authenticated
  using (public.is_staff() or (public.my_role() = 'school_admin' and public.has_school_access(school_id)))
  with check (public.is_staff() or (public.my_role() = 'school_admin' and public.has_school_access(school_id)));
create policy athletes_owner_delete on public.athletes for delete to authenticated using (public.is_owner());

drop policy if exists athlete_stats_staff_manage on public.athlete_stats;
create policy athlete_stats_staff_insert on public.athlete_stats for insert to authenticated
  with check (public.is_staff() or (public.my_role() = 'school_admin' and public.school_admin_for_athlete(athlete_id)));
create policy athlete_stats_staff_update on public.athlete_stats for update to authenticated
  using (public.is_staff() or (public.my_role() = 'school_admin' and public.school_admin_for_athlete(athlete_id)))
  with check (public.is_staff() or (public.my_role() = 'school_admin' and public.school_admin_for_athlete(athlete_id)));
create policy athlete_stats_owner_delete on public.athlete_stats for delete to authenticated using (public.is_owner());

drop policy if exists standings_staff_manage on public.standings;
create policy standings_staff_insert on public.standings for insert to authenticated
  with check (public.is_staff() or (public.my_role() = 'school_admin' and public.school_admin_for_team(team_id)));
create policy standings_staff_update on public.standings for update to authenticated
  using (public.is_staff() or (public.my_role() = 'school_admin' and public.school_admin_for_team(team_id)))
  with check (public.is_staff() or (public.my_role() = 'school_admin' and public.school_admin_for_team(team_id)));
create policy standings_owner_delete on public.standings for delete to authenticated using (public.is_owner());

drop policy if exists editorial_rankings_staff_manage on public.editorial_rankings;
create policy editorial_rankings_staff_insert on public.editorial_rankings for insert to authenticated with check (public.is_staff());
create policy editorial_rankings_staff_update on public.editorial_rankings for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy editorial_rankings_owner_delete on public.editorial_rankings for delete to authenticated using (public.is_owner());

drop policy if exists championships_staff_manage on public.championships;
create policy championships_staff_insert on public.championships for insert to authenticated
  with check (public.is_staff() or (public.my_role() = 'school_admin' and public.has_school_access(school_id)));
create policy championships_staff_update on public.championships for update to authenticated
  using (public.is_staff() or (public.my_role() = 'school_admin' and public.has_school_access(school_id)))
  with check (public.is_staff() or (public.my_role() = 'school_admin' and public.has_school_access(school_id)));
create policy championships_owner_delete on public.championships for delete to authenticated using (public.is_owner());

drop policy if exists brackets_staff_manage on public.brackets;
create policy brackets_staff_insert on public.brackets for insert to authenticated with check (public.is_staff());
create policy brackets_staff_update on public.brackets for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy brackets_owner_delete on public.brackets for delete to authenticated using (public.is_owner());

-- Contributors must have an owner-approved school assignment; editors keep their existing workflow.
drop policy if exists articles_contributor_insert on public.articles;
create policy articles_contributor_insert on public.articles for insert to authenticated
  with check (
    public.is_staff()
    or (public.my_role() = 'contributor' and author_id = auth.uid() and status = 'draft'
      and school_id is not null and public.has_school_access(school_id))
  );
drop policy if exists articles_contributor_update on public.articles;
create policy articles_contributor_update on public.articles for update to authenticated
  using (
    public.is_staff()
    or (author_id = auth.uid() and status in ('draft', 'review') and public.my_role() = 'contributor'
      and school_id is not null and public.has_school_access(school_id))
  )
  with check (
    public.is_staff()
    or (author_id = auth.uid() and status in ('draft', 'review') and public.my_role() = 'contributor'
      and school_id is not null and public.has_school_access(school_id))
  );
drop policy if exists articles_contributor_delete on public.articles;
create policy articles_owner_or_own_draft_delete on public.articles for delete to authenticated
  using (public.is_owner() or (author_id = auth.uid() and status = 'draft' and public.my_role() = 'contributor' and school_id is not null and public.has_school_access(school_id)));

-- Staff can publish and curate; only the owner can hard-delete records.
drop policy if exists videos_staff_delete on public.videos;
create policy videos_owner_delete on public.videos for delete to authenticated using (public.is_owner());
drop policy if exists author_profiles_staff_delete on public.author_profiles;
create policy author_profiles_owner_delete on public.author_profiles for delete to authenticated using (public.is_owner());
drop policy if exists submissions_staff_delete on public.submissions;
create policy submissions_owner_delete on public.submissions for delete to authenticated using (public.is_owner());
drop policy if exists graphics_staff_write on public.graphics;
create policy graphics_staff_insert on public.graphics for insert to authenticated with check (public.is_staff());
create policy graphics_staff_update on public.graphics for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy graphics_owner_delete on public.graphics for delete to authenticated using (public.is_owner());

-- Announcements may be created by staff for a school; region-wide and global notices are owner-only.
drop policy if exists community_announcements_staff_manage on public.community_announcements;
create policy community_announcements_staff_insert on public.community_announcements for insert to authenticated
  with check (public.is_owner() or (public.is_staff() and school_id is not null));
create policy community_announcements_staff_update on public.community_announcements for update to authenticated
  using (public.is_owner() or (public.is_staff() and school_id is not null))
  with check (public.is_owner() or (public.is_staff() and school_id is not null));
create policy community_announcements_owner_delete on public.community_announcements for delete to authenticated using (public.is_owner());

create policy notifications_owner_read on public.notifications for select to authenticated using (public.is_owner());

create or replace function public.owner_record_action(p_action text, p_entity text, p_entity_id text, p_details jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  actor_email text;
begin
  if not public.is_owner() then
    raise exception 'Owner access is required' using errcode = '42501';
  end if;
  select email into actor_email from public.profiles where id = auth.uid();
  insert into public.admin_audit_log (actor_id, actor_email, action, entity, entity_id, details)
  values (auth.uid(), actor_email, p_action, p_entity, p_entity_id, coalesce(p_details, '{}'::jsonb));
end;
$$;

create or replace function public.owner_dashboard_snapshot()
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.is_owner() then
    raise exception 'Owner access is required' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'profiles', (select count(*) from public.profiles),
    'schools', (select count(*) from public.schools),
    'active_schools', (select count(*) from public.schools where is_active),
    'games', (select count(*) from public.games),
    'published_games', (select count(*) from public.games where published),
    'stories_in_review', (select count(*) from public.articles where status = 'review'),
    'pending_submissions', (select count(*) from public.submissions where status = 'pending'),
    'pending_access_requests', (select count(*) from public.staff_access_requests where status = 'pending'),
    'pending_community_items',
      (select (select count(*) from public.community_posts where status = 'pending')
        + (select count(*) from public.community_comments where status = 'pending')
        + (select count(*) from public.community_polls where status = 'pending')),
    'open_community_reports', (select count(*) from public.community_reports where status = 'open'),
    'published_stories', (select count(*) from public.articles where status = 'published'),
    'published_videos', (select count(*) from public.videos where status = 'published' and visibility = 'public' and rights_status = 'authorized')
  );
end;
$$;

create or replace function public.owner_search_entities(p_query text)
returns table(entity_type text, entity_id text, title text, detail text, status text)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  search_term text := btrim(coalesce(p_query, ''));
begin
  if not public.is_owner() then
    raise exception 'Owner access is required' using errcode = '42501';
  end if;
  if char_length(search_term) < 2 or char_length(search_term) > 100 then
    return;
  end if;
  return query
  with entities as (
    select 'school'::text as kind, s.id::text as id, s.name as label,
      concat_ws(' · ', nullif(s.city, ''), s.region, s.level) as info,
      case when s.is_active then s.data_status else 'inactive' end as state
    from public.schools s
    union all
    select 'team', t.id::text, coalesce(nullif(t.name, ''), s.short_name, s.name || ' ' || sp.name),
      concat_ws(' · ', s.name, sp.name, se.name), t.level
    from public.teams t join public.schools s on s.id = t.school_id
      join public.sports sp on sp.id = t.sport_id join public.seasons se on se.id = t.season_id
    union all
    select 'game', g.id::text,
      coalesce(nullif(away_side.name, ''), sa.short_name, sa.name) || ' at ' || coalesce(nullif(home_side.name, ''), sh.short_name, sh.name),
      concat_ws(' · ', sp.name, se.name, g.game_date::text), g.status
    from public.games g join public.teams home_side on home_side.id = g.home_team_id
      join public.teams away_side on away_side.id = g.away_team_id
      join public.schools sh on sh.id = home_side.school_id join public.schools sa on sa.id = away_side.school_id
      join public.sports sp on sp.id = g.sport_id join public.seasons se on se.id = g.season_id
    union all
    select 'story', a.id::text, a.title, coalesce(a.author_name, 'SouthGa+ newsroom'), a.status
    from public.articles a
    union all
    select 'video', v.id::text, v.title, coalesce(v.source_label, v.category), v.status
    from public.videos v
    union all
    select 'athlete', a.id::text, a.name, s.name || ' · ' || coalesce(sp.name, 'Athletics'), case when a.published then 'published' else 'draft' end
    from public.athletes a join public.schools s on s.id = a.school_id left join public.sports sp on sp.id = a.sport_id
  )
  select e.kind, e.id, e.label, e.info, e.state
  from entities e
  where concat_ws(' ', e.label, e.info, e.state) ilike '%' || search_term || '%'
  order by e.label
  limit 100;
end;
$$;

create or replace function public.request_staff_access(p_requested_role text, p_school_id uuid, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  request_id uuid;
  existing_role text;
begin
  if auth.uid() is null then raise exception 'Sign in to request staff access' using errcode = '42501'; end if;
  if p_requested_role not in ('school_admin', 'contributor') then raise exception 'Choose school administrator or contributor access'; end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 10 and 1000 then raise exception 'Explain the request in 10 to 1000 characters'; end if;
  if not exists (select 1 from public.schools where id = p_school_id and is_active) then raise exception 'Choose an active school'; end if;
  select role into existing_role from public.profiles where id = auth.uid();
  if existing_role is null or existing_role in ('owner', 'admin', 'editor') then raise exception 'This account does not need this staff request'; end if;
  select id into request_id from public.staff_access_requests
    where applicant_id = auth.uid() and school_id = p_school_id and status = 'pending';
  if request_id is not null then return request_id; end if;
  insert into public.staff_access_requests (applicant_id, requested_role, school_id, reason)
  values (auth.uid(), p_requested_role, p_school_id, btrim(p_reason)) returning id into request_id;
  return request_id;
end;
$$;

create or replace function public.owner_review_staff_access_request(p_request_id uuid, p_decision text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  access_request public.staff_access_requests%rowtype;
  current_role text;
begin
  if not public.is_owner() then raise exception 'Owner access is required' using errcode = '42501'; end if;
  if p_decision not in ('approve', 'reject') then raise exception 'Choose approve or reject'; end if;
  select * into access_request from public.staff_access_requests where id = p_request_id for update;
  if not found or access_request.status <> 'pending' then raise exception 'This request is no longer pending'; end if;
  if p_decision = 'approve' then
    select role into current_role from public.profiles where id = access_request.applicant_id for update;
    if current_role is null or current_role in ('owner', 'admin', 'editor') then raise exception 'This account cannot receive this requested role'; end if;
    insert into public.school_staff_assignments (user_id, school_id, access_role, approved_by)
    values (access_request.applicant_id, access_request.school_id, access_request.requested_role, auth.uid())
    on conflict (user_id, school_id) do update
      set access_role = excluded.access_role, approved_by = excluded.approved_by, created_at = now();
    update public.profiles set role = access_request.requested_role, updated_at = now()
    where id = access_request.applicant_id;
  end if;
  update public.staff_access_requests
    set status = case when p_decision = 'approve' then 'approved' else 'rejected' end,
        reviewed_by = auth.uid(), reviewed_at = now()
    where id = p_request_id;
  perform public.owner_record_action('staff_access_' || p_decision, 'staff_access_requests', p_request_id::text,
    jsonb_build_object('requested_role', access_request.requested_role, 'school_id', access_request.school_id));
end;
$$;

create or replace function public.owner_set_member_role(p_user_id uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  designated_owner uuid;
begin
  if not public.is_owner() then raise exception 'Owner access is required' using errcode = '42501'; end if;
  if p_role not in ('reader', 'admin', 'editor', 'school_admin', 'contributor', 'moderator') then
    raise exception 'The owner role is provisioned only in trusted SQL setup';
  end if;
  select owner_user_id into designated_owner from public.owner_control_settings where id = 1;
  if p_user_id is null or p_user_id = designated_owner then raise exception 'The designated owner cannot be changed here'; end if;
  if p_role in ('school_admin', 'contributor') and not exists (
    select 1 from public.school_staff_assignments where user_id = p_user_id and access_role = p_role
  ) then raise exception 'Approve a school access request before assigning this scoped role'; end if;
  update public.profiles set role = p_role, updated_at = now() where id = p_user_id;
  if not found then raise exception 'Member not found'; end if;
  perform public.owner_record_action('role_changed', 'profiles', p_user_id::text, jsonb_build_object('role', p_role));
end;
$$;

create or replace function public.owner_review_submission(p_submission_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.is_owner() then raise exception 'Owner access is required' using errcode = '42501'; end if;
  if p_status not in ('approved', 'rejected') then raise exception 'Choose approve or reject'; end if;
  update public.submissions set status = p_status, reviewer_id = auth.uid(), reviewed_at = now()
  where id = p_submission_id and status = 'pending';
  if not found then raise exception 'Submission is no longer pending'; end if;
end;
$$;

create or replace function public.owner_update_school(
  p_school_id uuid, p_name text, p_short_name text, p_city text, p_region text,
  p_level text, p_data_status text, p_is_active boolean
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.is_owner() then raise exception 'Owner access is required' using errcode = '42501'; end if;
  if p_name is null or char_length(btrim(p_name)) not between 2 and 120 then raise exception 'School name must be 2 to 120 characters'; end if;
  if p_level not in ('high', 'middle', 'other') then raise exception 'Choose a valid school level'; end if;
  if p_data_status not in ('pending', 'verified') then raise exception 'Choose a valid verification status'; end if;
  if p_is_active is null then raise exception 'Choose whether this school is active'; end if;
  update public.schools set name = btrim(p_name), short_name = nullif(btrim(p_short_name), ''),
    city = nullif(btrim(p_city), ''), region = nullif(btrim(p_region), ''), level = p_level,
    data_status = p_data_status, is_active = p_is_active, updated_at = now()
  where id = p_school_id;
  if not found then raise exception 'School not found'; end if;
end;
$$;

create or replace function public.owner_publish_announcement(
  p_title text, p_body text, p_school_id uuid default null, p_sport_id uuid default null,
  p_region text default null, p_starts_at timestamptz default now(), p_ends_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  announcement_id uuid;
begin
  if not public.is_owner() then raise exception 'Owner access is required' using errcode = '42501'; end if;
  if p_title is null or char_length(btrim(p_title)) not between 3 and 140 then raise exception 'Announcement titles must be 3 to 140 characters'; end if;
  if p_body is null or char_length(btrim(p_body)) not between 8 and 3000 then raise exception 'Announcement messages must be 8 to 3000 characters'; end if;
  if p_school_id is not null and nullif(btrim(p_region), '') is not null then raise exception 'Choose a school or region target, not both'; end if;
  if p_school_id is not null and not exists (select 1 from public.schools where id = p_school_id and is_active) then raise exception 'Choose an active school'; end if;
  if nullif(btrim(p_region), '') is not null and not exists (select 1 from public.schools where region = btrim(p_region) and is_active) then raise exception 'Choose a region used by an active school'; end if;
  if p_starts_at is null or (p_ends_at is not null and p_ends_at <= p_starts_at) then raise exception 'Set a valid announcement window'; end if;
  insert into public.community_announcements (school_id, sport_id, title, body, published, starts_at, ends_at, created_by, region)
  values (p_school_id, p_sport_id, btrim(p_title), btrim(p_body), true, p_starts_at, p_ends_at, auth.uid(), nullif(btrim(p_region), ''))
  returning id into announcement_id;
  return announcement_id;
end;
$$;

create or replace function public.owner_send_notification(p_title text, p_body text, p_link_url text default null, p_user_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  recipient_count integer;
begin
  if not public.is_owner() then raise exception 'Owner access is required' using errcode = '42501'; end if;
  if p_title is null or char_length(btrim(p_title)) not between 3 and 120 then raise exception 'Notification titles must be 3 to 120 characters'; end if;
  if p_body is not null and char_length(p_body) > 1000 then raise exception 'Notification messages must be 1000 characters or fewer'; end if;
  if p_link_url is not null and p_link_url !~* '^https://' then raise exception 'Notification links must use HTTPS'; end if;
  if p_user_id is null then
    insert into public.notifications (user_id, title, body, link_url, kind)
      select p.id, btrim(p_title), nullif(btrim(coalesce(p_body, '')), ''), p_link_url, 'general'
      from public.profiles p;
  else
    if not exists (select 1 from public.profiles where id = p_user_id) then raise exception 'Choose an existing member'; end if;
    insert into public.notifications (user_id, title, body, link_url, kind)
    values (p_user_id, btrim(p_title), nullif(btrim(coalesce(p_body, '')), ''), p_link_url, 'general');
  end if;
  get diagnostics recipient_count = row_count;
  perform public.owner_record_action('notification_sent', 'notifications', coalesce(p_user_id::text, 'all'),
    jsonb_build_object('recipient_count', recipient_count, 'title', btrim(p_title)));
  return recipient_count;
end;
$$;

create or replace function public.owner_update_branding(
  p_site_name text, p_tagline text, p_primary_color text, p_accent_color text,
  p_logo_url text default null, p_breaking_enabled boolean default false,
  p_breaking_text text default null, p_breaking_link text default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.is_owner() then raise exception 'Owner access is required' using errcode = '42501'; end if;
  if p_site_name is null or char_length(btrim(p_site_name)) not between 2 and 80 then raise exception 'Site name must be 2 to 80 characters'; end if;
  if p_tagline is null or char_length(btrim(p_tagline)) > 180 then raise exception 'Tagline must be 180 characters or fewer'; end if;
  if p_primary_color !~ '^#[0-9A-Fa-f]{6}$' or p_accent_color !~ '^#[0-9A-Fa-f]{6}$' then raise exception 'Colors must be six-digit hex values'; end if;
  if p_logo_url is not null and p_logo_url !~* '^https://' then raise exception 'Logo URL must use HTTPS'; end if;
  if p_breaking_link is not null and p_breaking_link !~* '^https://' then raise exception 'Breaking link must use HTTPS'; end if;
  insert into public.branding (id, site_name, tagline, primary_color, accent_color, logo_url, breaking_enabled, breaking_text, breaking_link, updated_at)
  values (1, btrim(p_site_name), btrim(p_tagline), p_primary_color, p_accent_color, nullif(btrim(p_logo_url), ''), coalesce(p_breaking_enabled, false), nullif(btrim(p_breaking_text), ''), nullif(btrim(p_breaking_link), ''), now())
  on conflict (id) do update set site_name = excluded.site_name, tagline = excluded.tagline,
    primary_color = excluded.primary_color, accent_color = excluded.accent_color, logo_url = excluded.logo_url,
    breaking_enabled = excluded.breaking_enabled, breaking_text = excluded.breaking_text,
    breaking_link = excluded.breaking_link, updated_at = now();
end;
$$;

create or replace function public.owner_set_module(p_module_key text, p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.is_owner() then raise exception 'Owner access is required' using errcode = '42501'; end if;
  if p_module_key not in ('scores', 'newsroom', 'watch', 'athletics', 'community') or p_enabled is null then raise exception 'Choose an available module and state'; end if;
  update public.platform_modules set enabled = p_enabled, updated_by = auth.uid(), updated_at = now()
  where module_key = p_module_key;
  if not found then raise exception 'Module not found'; end if;
  perform public.owner_record_action('module_toggled', 'platform_modules', p_module_key, jsonb_build_object('enabled', p_enabled));
end;
$$;

-- Complete the audit trail for workflows that previously lacked row-level audit triggers.
revoke all on function public.log_admin_change() from public, anon, authenticated;
do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'audit_videos' and tgrelid = 'public.videos'::regclass and not tgisinternal) then
    create trigger audit_videos after insert or update or delete on public.videos for each row execute function public.log_admin_change();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'audit_editorial_rankings' and tgrelid = 'public.editorial_rankings'::regclass and not tgisinternal) then
    create trigger audit_editorial_rankings after insert or update or delete on public.editorial_rankings for each row execute function public.log_admin_change();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'audit_game_period_scores' and tgrelid = 'public.game_period_scores'::regclass and not tgisinternal) then
    create trigger audit_game_period_scores after insert or update or delete on public.game_period_scores for each row execute function public.log_admin_change();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'audit_community_announcements' and tgrelid = 'public.community_announcements'::regclass and not tgisinternal) then
    create trigger audit_community_announcements after insert or update or delete on public.community_announcements for each row execute function public.log_admin_change();
  end if;
end;
$$;

revoke all on function public.owner_record_action(text, text, text, jsonb) from public, anon;
revoke all on function public.owner_dashboard_snapshot() from public, anon;
revoke all on function public.owner_search_entities(text) from public, anon;
revoke all on function public.request_staff_access(text, uuid, text) from public, anon;
revoke all on function public.owner_review_staff_access_request(uuid, text) from public, anon;
revoke all on function public.owner_set_member_role(uuid, text) from public, anon;
revoke all on function public.owner_review_submission(uuid, text) from public, anon;
revoke all on function public.owner_update_school(uuid, text, text, text, text, text, text, boolean) from public, anon;
revoke all on function public.owner_publish_announcement(text, text, uuid, uuid, text, timestamptz, timestamptz) from public, anon;
revoke all on function public.owner_send_notification(text, text, text, uuid) from public, anon;
revoke all on function public.owner_update_branding(text, text, text, text, text, boolean, text, text) from public, anon;
revoke all on function public.owner_set_module(text, boolean) from public, anon;
grant execute on function public.owner_dashboard_snapshot() to authenticated;
grant execute on function public.owner_search_entities(text) to authenticated;
grant execute on function public.request_staff_access(text, uuid, text) to authenticated;
grant execute on function public.owner_review_staff_access_request(uuid, text) to authenticated;
grant execute on function public.owner_set_member_role(uuid, text) to authenticated;
grant execute on function public.owner_review_submission(uuid, text) to authenticated;
grant execute on function public.owner_update_school(uuid, text, text, text, text, text, text, boolean) to authenticated;
grant execute on function public.owner_publish_announcement(text, text, uuid, uuid, text, timestamptz, timestamptz) to authenticated;
grant execute on function public.owner_send_notification(text, text, text, uuid) to authenticated;
grant execute on function public.owner_update_branding(text, text, text, text, text, boolean, text, text) to authenticated;
grant execute on function public.owner_set_module(text, boolean) to authenticated;

-- Read-only owner views/data remain subject to RLS; app mutations go through checked RPCs.
grant select on public.admin_audit_log, public.notifications, public.platform_modules, public.staff_access_requests, public.school_staff_assignments to authenticated;
grant update on public.submissions to authenticated;
grant select on public.community_public_announcements to anon, authenticated;

commit;
