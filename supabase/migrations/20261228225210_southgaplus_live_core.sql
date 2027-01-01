begin;

-- The application uses this lookup for role labels. Authorization is enforced by RLS/functions below,
-- not by client-side role names or this public lookup table.
create table if not exists public.roles (
  role_key text primary key,
  label text not null,
  description text not null,
  created_at timestamptz not null default now()
);

insert into public.roles (role_key, label, description) values
  ('reader', 'Public user', 'A registered public account.'),
  ('owner', 'Owner', 'Full platform authority.'),
  ('admin', 'Administrator', 'Legacy platform administrator role.'),
  ('editor', 'Editor', 'Editorial and score-entry access.'),
  ('school_admin', 'School administrator', 'School-scoped administrative role foundation.'),
  ('contributor', 'Approved contributor', 'Approved content contributor.'),
  ('moderator', 'Moderator', 'Community moderation role foundation.')
on conflict (role_key) do nothing;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text,
  role text not null default 'reader',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles add column if not exists email text;
alter table public.profiles add column if not exists display_name text;
alter table public.profiles add column if not exists role text not null default 'reader';
alter table public.profiles add column if not exists created_at timestamptz not null default now();
alter table public.profiles add column if not exists updated_at timestamptz not null default now();
alter table public.profiles alter column role set default 'reader';

do $$
declare
  constraint_row record;
begin
  for constraint_row in
    select conname
    from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and contype = 'c'
      and position('role' in pg_get_constraintdef(oid)) > 0
  loop
    execute format('alter table public.profiles drop constraint %I', constraint_row.conname);
  end loop;
end;
$$;

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('reader', 'owner', 'admin', 'editor', 'school_admin', 'contributor', 'moderator'));

create table if not exists public.schools (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  short_name text,
  mascot text,
  city text,
  state text not null default 'GA',
  logo_url text,
  primary_color text,
  secondary_color text,
  classification text,
  level text not null default 'high' check (level in ('high', 'middle', 'other')),
  region text,
  data_status text not null default 'pending' check (data_status in ('verified', 'pending')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.schools add column if not exists is_active boolean not null default true;

create table if not exists public.sports (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  icon text,
  season_label text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.seasons (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  start_date date,
  end_date date,
  is_current boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  sport_id uuid not null references public.sports(id),
  season_id uuid not null references public.seasons(id),
  name text,
  level text not null default 'varsity' check (level in ('varsity', 'junior_varsity', 'middle_school', 'other')),
  gender text not null default 'coed' check (gender in ('boys', 'girls', 'coed', 'mixed')),
  classification text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.games (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons(id),
  sport_id uuid not null references public.sports(id),
  home_team_id uuid not null references public.teams(id),
  away_team_id uuid not null references public.teams(id),
  game_date timestamptz not null,
  timezone text not null default 'America/New_York',
  venue text,
  venue_city text,
  status text not null default 'scheduled' check (status in ('scheduled', 'live', 'final', 'postponed', 'cancelled')),
  home_score integer check (home_score is null or home_score >= 0),
  away_score integer check (away_score is null or away_score >= 0),
  source text not null default 'manual' check (source in ('manual', 'verified_live', 'provider')),
  provider_name text,
  provider_game_id text,
  period_label text,
  recap text,
  is_neutral_site boolean not null default false,
  published boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (home_team_id <> away_team_id)
);

alter table public.games add column if not exists source text not null default 'manual';
alter table public.games add column if not exists provider_name text;
alter table public.games add column if not exists provider_game_id text;
alter table public.games add column if not exists period_label text;
alter table public.games add column if not exists published boolean not null default true;

create table if not exists public.follows (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, school_id)
);

create table if not exists public.favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  team_id uuid references public.teams(id) on delete cascade,
  school_id uuid references public.schools(id) on delete cascade,
  sport_id uuid references public.sports(id) on delete cascade,
  created_at timestamptz not null default now(),
  check (num_nonnulls(team_id, school_id, sport_id) = 1)
);

alter table public.favorites alter column team_id drop not null;
alter table public.favorites add column if not exists school_id uuid references public.schools(id) on delete cascade;
alter table public.favorites add column if not exists sport_id uuid references public.sports(id) on delete cascade;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.favorites'::regclass and conname = 'favorites_one_target_check'
  ) then
    alter table public.favorites
      add constraint favorites_one_target_check
      check (num_nonnulls(team_id, school_id, sport_id) = 1);
  end if;
end;
$$;

create unique index if not exists follows_user_school_unique on public.follows(user_id, school_id);
create unique index if not exists favorites_user_team_unique on public.favorites(user_id, team_id) where team_id is not null;
create unique index if not exists favorites_user_school_unique on public.favorites(user_id, school_id) where school_id is not null;
create unique index if not exists favorites_user_sport_unique on public.favorites(user_id, sport_id) where sport_id is not null;
create index if not exists games_date_status_idx on public.games(game_date desc, status);
create index if not exists teams_school_sport_season_idx on public.teams(school_id, sport_id, season_id);

create table if not exists public.game_period_scores (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  period_number smallint not null check (period_number > 0),
  period_name text not null,
  home_score integer not null check (home_score >= 0),
  away_score integer not null check (away_score >= 0),
  entered_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (game_id, period_number)
);

create index if not exists game_period_scores_game_idx on public.game_period_scores(game_id, period_number);

create or replace function public.my_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select role from public.profiles where id = auth.uid()), 'anon');
$$;

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.my_role() = 'owner';
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.my_role() in ('owner', 'admin');
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.my_role() in ('owner', 'admin', 'editor');
$$;

create or replace function public.guard_profile_role()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  if current_user in ('postgres', 'service_role') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.role is distinct from 'reader' then
      raise exception 'Only trusted server-side setup can assign privileged roles';
    end if;
    return new;
  end if;

  if new.role is distinct from old.role and not public.is_owner() then
    raise exception 'Only the owner can change account roles';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_profile_role on public.profiles;
create trigger guard_profile_role
before insert or update on public.profiles
for each row execute function public.guard_profile_role();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(coalesce(new.email, ''), '@', 1))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

alter table public.roles enable row level security;
alter table public.profiles enable row level security;
alter table public.schools enable row level security;
alter table public.sports enable row level security;
alter table public.seasons enable row level security;
alter table public.teams enable row level security;
alter table public.games enable row level security;
alter table public.game_period_scores enable row level security;
alter table public.follows enable row level security;
alter table public.favorites enable row level security;

drop policy if exists roles_public_read on public.roles;
create policy roles_public_read on public.roles for select to anon, authenticated using (true);

drop policy if exists profiles_insert_self on public.profiles;
drop policy if exists profiles_select_self_or_owner on public.profiles;
drop policy if exists profiles_update_self_or_owner on public.profiles;
create policy profiles_insert_self on public.profiles for insert to authenticated with check (id = auth.uid());
create policy profiles_select_self_or_owner on public.profiles for select to authenticated using (id = auth.uid() or public.is_owner());
create policy profiles_update_self_or_owner on public.profiles for update to authenticated using (id = auth.uid() or public.is_owner()) with check (id = auth.uid() or public.is_owner());

drop policy if exists schools_public_read on public.schools;
drop policy if exists schools_admin_write on public.schools;
create policy schools_public_read on public.schools for select to anon, authenticated using (is_active or public.is_admin());
create policy schools_admin_write on public.schools for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists sports_public_read on public.sports;
drop policy if exists sports_admin_write on public.sports;
create policy sports_public_read on public.sports for select to anon, authenticated using (true);
create policy sports_admin_write on public.sports for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists seasons_public_read on public.seasons;
drop policy if exists seasons_admin_write on public.seasons;
create policy seasons_public_read on public.seasons for select to anon, authenticated using (true);
create policy seasons_admin_write on public.seasons for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists teams_public_read on public.teams;
drop policy if exists teams_staff_write on public.teams;
create policy teams_public_read on public.teams for select to anon, authenticated using (true);
create policy teams_staff_write on public.teams for all to authenticated using (public.is_staff()) with check (public.is_staff());

drop policy if exists games_public_read on public.games;
drop policy if exists games_staff_write on public.games;
create policy games_public_read on public.games for select to anon, authenticated using (published or public.is_staff());
create policy games_staff_write on public.games for all to authenticated using (public.is_staff()) with check (public.is_staff());

drop policy if exists game_period_scores_public_read on public.game_period_scores;
drop policy if exists game_period_scores_staff_write on public.game_period_scores;
create policy game_period_scores_public_read on public.game_period_scores for select to anon, authenticated
using (
  exists (
    select 1 from public.games g
    where g.id = game_period_scores.game_id and (g.published or public.is_staff())
  )
);
create policy game_period_scores_staff_write on public.game_period_scores for all to authenticated
using (public.is_staff()) with check (public.is_staff());

drop policy if exists follows_own_read on public.follows;
drop policy if exists follows_own_insert on public.follows;
drop policy if exists follows_own_delete on public.follows;
drop policy if exists follows_own_update on public.follows;
create policy follows_own_read on public.follows for select to authenticated using (user_id = auth.uid());
create policy follows_own_insert on public.follows for insert to authenticated with check (user_id = auth.uid());
create policy follows_own_delete on public.follows for delete to authenticated using (user_id = auth.uid());

drop policy if exists favorites_own_read on public.favorites;
drop policy if exists favorites_own_insert on public.favorites;
drop policy if exists favorites_own_delete on public.favorites;
drop policy if exists favorites_own_update on public.favorites;
create policy favorites_own_read on public.favorites for select to authenticated using (user_id = auth.uid());
create policy favorites_own_insert on public.favorites for insert to authenticated with check (user_id = auth.uid());
create policy favorites_own_delete on public.favorites for delete to authenticated using (user_id = auth.uid());

grant select on public.roles, public.schools, public.sports, public.seasons, public.teams, public.games, public.game_period_scores to anon, authenticated;
grant select, update on public.profiles to authenticated;
grant insert, update, delete on public.schools, public.sports, public.seasons, public.teams, public.games to authenticated;
grant select, insert, delete on public.follows, public.favorites to authenticated;

create or replace function public.save_game_score(
  p_game_id uuid,
  p_home_score integer,
  p_away_score integer,
  p_status text,
  p_period_label text,
  p_period_scores jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_period jsonb;
  v_period_number integer;
  v_home_period integer;
  v_away_period integer;
  v_period_name text;
  v_sport_slug text;
begin
  if auth.uid() is null or not public.is_staff() then
    raise exception 'Score entry is restricted to authorized staff' using errcode = '42501';
  end if;
  if p_home_score is null or p_away_score is null or p_home_score < 0 or p_away_score < 0 then
    raise exception 'Scores must be non-negative whole numbers';
  end if;
  if p_status not in ('scheduled', 'live', 'final', 'postponed', 'cancelled') then
    raise exception 'Unsupported game status';
  end if;
  if jsonb_typeof(coalesce(p_period_scores, '[]'::jsonb)) <> 'array' then
    raise exception 'Period scores must be an array';
  end if;

  select s.slug into v_sport_slug
  from public.games g join public.sports s on s.id = g.sport_id
  where g.id = p_game_id;
  if not found then
    raise exception 'Game not found';
  end if;
  if jsonb_array_length(coalesce(p_period_scores, '[]'::jsonb)) > 0
    and v_sport_slug not in ('football', 'basketball') then
    raise exception 'Period-by-period scoring is enabled for football and basketball';
  end if;

  update public.games
  set home_score = p_home_score,
      away_score = p_away_score,
      status = p_status,
      period_label = nullif(btrim(coalesce(p_period_label, '')), ''),
      source = 'manual',
      updated_at = now()
  where id = p_game_id;

  delete from public.game_period_scores where game_id = p_game_id;
  for v_period in select value from jsonb_array_elements(coalesce(p_period_scores, '[]'::jsonb)) as item(value)
  loop
    if jsonb_typeof(v_period) <> 'object' then
      raise exception 'Each period score must be an object';
    end if;
    v_period_number := nullif(v_period->>'period_number', '')::integer;
    v_home_period := nullif(v_period->>'home_score', '')::integer;
    v_away_period := nullif(v_period->>'away_score', '')::integer;
    v_period_name := nullif(btrim(coalesce(v_period->>'period_name', '')), '');
    if v_period_number is null or v_period_number < 1 or v_period_number > 20
      or v_home_period is null or v_home_period < 0
      or v_away_period is null or v_away_period < 0
      or v_period_name is null then
      raise exception 'Period number, label, and non-negative scores are required';
    end if;

    insert into public.game_period_scores (
      game_id, period_number, period_name, home_score, away_score, entered_by
    ) values (
      p_game_id, v_period_number, v_period_name, v_home_period, v_away_period, auth.uid()
    );
  end loop;

  return p_game_id;
end;
$$;

revoke all on function public.save_game_score(uuid, integer, integer, text, text, jsonb) from public;
grant execute on function public.save_game_score(uuid, integer, integer, text, text, jsonb) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'games'
    ) then
      alter publication supabase_realtime add table public.games;
    end if;
    if not exists (
      select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'game_period_scores'
    ) then
      alter publication supabase_realtime add table public.game_period_scores;
    end if;
  end if;
end;
$$;

-- Do not seed fictional teams or fixtures. Schools without known sport programs remain unassigned.
insert into public.schools (name, slug, short_name, city, state, level, data_status, is_active) values
  ('Emanuel County Institute', 'emanuel-county-institute', 'ECI', 'Twin City', 'GA', 'high', 'pending', true),
  ('Southeast Bulloch High School', 'southeast-bulloch-high-school', 'SE Bulloch', 'Brooklet', 'GA', 'high', 'pending', true),
  ('Liberty County High School', 'liberty-county-high-school', 'Liberty County', 'Hinesville', 'GA', 'high', 'pending', true),
  ('Bradwell Institute', 'bradwell-institute', 'Bradwell', 'Hinesville', 'GA', 'high', 'pending', true),
  ('Long County High School', 'long-county-high-school', 'Long County', 'Ludowici', 'GA', 'high', 'pending', true),
  ('South Effingham High School', 'south-effingham-high-school', 'South Effingham', 'Guyton', 'GA', 'high', 'pending', true),
  ('McIntosh County Academy', 'mcintosh-county-academy', 'MCA', 'Darien', 'GA', 'high', 'pending', true),
  ('Tattnall County High School', 'tattnall-county-high-school', 'Tattnall County', 'Reidsville', 'GA', 'high', 'pending', true)
on conflict (slug) do nothing;

insert into public.sports (name, slug, icon, sort_order) values
  ('Football', 'football', 'football', 1),
  ('Basketball', 'basketball', 'basketball', 2),
  ('Baseball', 'baseball', 'baseball', 3),
  ('Softball', 'softball', 'softball', 4),
  ('Volleyball', 'volleyball', 'volleyball', 5),
  ('Soccer', 'soccer', 'soccer', 6),
  ('Track & Field', 'track-and-field', 'track', 7),
  ('Wrestling', 'wrestling', 'wrestling', 8),
  ('Tennis', 'tennis', 'tennis', 9),
  ('Golf', 'golf', 'golf', 10),
  ('Cross Country', 'cross-country', 'cross-country', 11),
  ('Swimming', 'swimming', 'swimming', 12),
  ('Other', 'other', 'trophy', 99)
on conflict (slug) do nothing;

do $$
declare
  school_year_start integer;
  season_name text;
begin
  if not exists (select 1 from public.seasons where is_current) then
    school_year_start := extract(year from current_date)::integer
      - case when extract(month from current_date) < 7 then 1 else 0 end;
    season_name := school_year_start::text || '-' || right((school_year_start + 1)::text, 2);
    insert into public.seasons (name, slug, start_date, end_date, is_current)
    values (
      season_name,
      season_name,
      make_date(school_year_start, 7, 1),
      make_date(school_year_start + 1, 6, 30),
      true
    )
    on conflict (slug) do update set is_current = true;
  end if;
end;
$$;

commit;
