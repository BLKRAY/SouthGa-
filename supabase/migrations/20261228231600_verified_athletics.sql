begin;

-- Keep athlete profiles private until an editor records school approval.
alter table public.athletes
  add column if not exists team_id uuid references public.teams(id) on delete set null,
  add column if not exists school_approved boolean not null default false,
  add column if not exists photo_approved boolean not null default false;
alter table public.athletes alter column published set default false;
update public.athletes set published = false where not school_approved;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.athletes'::regclass and conname = 'athletes_photo_https'
  ) then
    alter table public.athletes add constraint athletes_photo_https
      check (photo_url is null or photo_url ~* '^https://');
  end if;
end;
$$;

alter table public.athlete_stats
  add column if not exists published boolean not null default false,
  add column if not exists verified_by uuid references public.profiles(id) on delete set null,
  add column if not exists verified_at timestamptz;
alter table public.athlete_stats alter column verified set default false;

alter table public.standings
  add column if not exists verified boolean not null default false,
  add column if not exists published boolean not null default false,
  add column if not exists source_label text not null default '',
  add column if not exists verified_by uuid references public.profiles(id) on delete set null,
  add column if not exists verified_at timestamptz;
create unique index if not exists standings_team_season_unique on public.standings(team_id, season_id);

create table if not exists public.editorial_rankings (
  id uuid primary key default gen_random_uuid(),
  sport_id uuid not null references public.sports(id),
  season_id uuid not null references public.seasons(id),
  level text not null check (level in ('varsity', 'junior_varsity', 'middle_school', 'other')),
  ranking_type text not null check (ranking_type in ('athletes', 'teams')),
  rank_position integer not null check (rank_position > 0),
  athlete_id uuid references public.athletes(id) on delete cascade,
  team_id uuid references public.teams(id) on delete cascade,
  rationale text,
  published boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint editorial_rankings_subject_check check (
    (ranking_type = 'athletes' and athlete_id is not null and team_id is null)
    or (ranking_type = 'teams' and team_id is not null and athlete_id is null)
  ),
  constraint editorial_rankings_position_unique unique (sport_id, season_id, level, ranking_type, rank_position)
);
create index if not exists editorial_rankings_public_scope_idx
  on public.editorial_rankings(published, sport_id, season_id, level, ranking_type, rank_position);

create or replace function public.guard_athlete_profile_publication()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if new.photo_url is not null and new.photo_url !~* '^https://' then
    raise exception 'Athlete photo URLs must use HTTPS';
  end if;
  if new.published and not new.school_approved then
    raise exception 'A school-approved athlete profile is required before publication';
  end if;
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;
drop trigger if exists athletes_guard_publication on public.athletes;
create trigger athletes_guard_publication
before insert or update on public.athletes
for each row execute function public.guard_athlete_profile_publication();

create or replace function public.guard_athlete_stat_publication()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if new.verified then
    if nullif(pg_catalog.btrim(coalesce(new.source, '')), '') is null then
      raise exception 'Verified statistics require a source label';
    end if;
    new.verified_at := pg_catalog.now();
    new.verified_by := auth.uid();
  else
    new.verified_at := null;
    new.verified_by := null;
    new.published := false;
  end if;
  if new.published then
    if not exists (
      select 1 from public.athletes a
      where a.id = new.athlete_id and a.published and a.school_approved
    ) then
      raise exception 'Statistics can be published only for a published, school-approved athlete';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists athlete_stats_guard_publication on public.athlete_stats;
create trigger athlete_stats_guard_publication
before insert or update on public.athlete_stats
for each row execute function public.guard_athlete_stat_publication();

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.athlete_stats'::regclass and conname = 'athlete_stats_publish_verified_check'
  ) then
    alter table public.athlete_stats add constraint athlete_stats_publish_verified_check
      check (not published or verified);
  end if;
end;
$$;

create or replace function public.guard_standing_publication()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if new.verified then
    if nullif(pg_catalog.btrim(coalesce(new.source_label, '')), '') is null then
      raise exception 'Verified standings require a source label';
    end if;
    new.verified_at := pg_catalog.now();
    new.verified_by := auth.uid();
  else
    new.verified_at := null;
    new.verified_by := null;
    new.published := false;
  end if;
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;
drop trigger if exists standings_guard_publication on public.standings;
create trigger standings_guard_publication
before insert or update on public.standings
for each row execute function public.guard_standing_publication();

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.standings'::regclass and conname = 'standings_publish_verified_check'
  ) then
    alter table public.standings add constraint standings_publish_verified_check
      check (not published or verified);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.standings'::regclass and conname = 'standings_points_nonnegative_check'
  ) then
    alter table public.standings add constraint standings_points_nonnegative_check
      check (points_for >= 0 and points_against >= 0);
  end if;
end;
$$;

create or replace function public.guard_editorial_ranking_publication()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if new.published then
    if nullif(pg_catalog.btrim(coalesce(new.rationale, '')), '') is null then
      raise exception 'Published editorial rankings require a rationale';
    end if;
    if new.athlete_id is not null and not exists (
      select 1 from public.athletes a
      where a.id = new.athlete_id and a.published and a.school_approved
    ) then
      raise exception 'Only published, school-approved athletes can appear in public rankings';
    end if;
  end if;
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;
drop trigger if exists editorial_rankings_guard_publication on public.editorial_rankings;
create trigger editorial_rankings_guard_publication
before insert or update on public.editorial_rankings
for each row execute function public.guard_editorial_ranking_publication();

alter table public.editorial_rankings enable row level security;

drop policy if exists athletes_public_read on public.athletes;
drop policy if exists athletes_staff_write on public.athletes;
create policy athletes_staff_manage on public.athletes for all to authenticated
using (public.is_staff()) with check (public.is_staff());

drop policy if exists athlete_stats_public_read on public.athlete_stats;
drop policy if exists athlete_stats_staff_write on public.athlete_stats;
create policy athlete_stats_staff_manage on public.athlete_stats for all to authenticated
using (public.is_staff()) with check (public.is_staff());

drop policy if exists standings_public_read on public.standings;
drop policy if exists standings_staff_write on public.standings;
create policy standings_staff_manage on public.standings for all to authenticated
using (public.is_staff()) with check (public.is_staff());

create policy editorial_rankings_staff_manage on public.editorial_rankings for all to authenticated
using (public.is_staff()) with check (public.is_staff());

-- The public projection intentionally omits recruiting information and masks unapproved photos.
create or replace view public.published_athletes with (security_invoker = false) as
select
  a.id, a.school_id, a.sport_id, a.team_id, a.name, a.slug, a.jersey_number,
  a.position, a.class_year,
  case when a.photo_approved then a.photo_url else null end as photo_url,
  a.photo_approved, a.bio, a.awards, a.school_approved, a.published,
  a.created_at, a.updated_at
from public.athletes a
where a.published and a.school_approved;

create or replace view public.published_athlete_stats with (security_invoker = false) as
select s.id, s.athlete_id, s.season_id, s.stat_name, s.stat_value, s.unit,
  s.source, s.verified, s.published, s.verified_at, s.created_at
from public.athlete_stats s
join public.athletes a on a.id = s.athlete_id and a.published and a.school_approved
where s.verified and s.published;

create or replace view public.published_standings with (security_invoker = false) as
select s.id, s.team_id, s.season_id, s.wins, s.losses, s.ties,
  s.district_wins, s.district_losses, s.points_for, s.points_against,
  s.verified, s.published, s.source_label, s.verified_at, s.updated_at
from public.standings s
where s.verified and s.published;

create or replace view public.published_editorial_rankings with (security_invoker = false) as
select r.id, r.sport_id, r.season_id, r.level, r.ranking_type, r.rank_position,
  r.athlete_id, r.team_id, r.rationale, r.published, r.created_at, r.updated_at
from public.editorial_rankings r
left join public.athletes a on a.id = r.athlete_id
left join public.teams t on t.id = r.team_id
where r.published
  and ((r.athlete_id is not null and a.published and a.school_approved)
    or (r.team_id is not null and t.id is not null));

-- Remove the old broad table grants, especially the student recruiting fields.
revoke all on public.athletes, public.athlete_stats, public.standings, public.editorial_rankings from public, anon, authenticated;
revoke all on public.published_athletes, public.published_athlete_stats, public.published_standings, public.published_editorial_rankings from public, anon, authenticated;

grant select on public.published_athletes, public.published_athlete_stats,
  public.published_standings, public.published_editorial_rankings to anon, authenticated;

grant select (id, school_id, sport_id, team_id, name, slug, jersey_number, position,
  class_year, photo_url, photo_approved, bio, awards, school_approved, published,
  created_at, updated_at) on public.athletes to authenticated;
grant insert (school_id, sport_id, team_id, name, slug, jersey_number, position,
  class_year, photo_url, photo_approved, bio, awards, school_approved, published)
  on public.athletes to authenticated;
grant update (school_id, sport_id, team_id, name, slug, jersey_number, position,
  class_year, photo_url, photo_approved, bio, awards, school_approved, published)
  on public.athletes to authenticated;
grant delete on public.athletes to authenticated;

grant select (id, athlete_id, season_id, stat_name, stat_value, unit, source,
  verified, published, verified_at, created_at) on public.athlete_stats to authenticated;
grant insert (athlete_id, season_id, stat_name, stat_value, unit, source, verified, published)
  on public.athlete_stats to authenticated;
grant update (athlete_id, season_id, stat_name, stat_value, unit, source, verified, published)
  on public.athlete_stats to authenticated;
grant delete on public.athlete_stats to authenticated;

grant select (id, team_id, season_id, wins, losses, ties, district_wins,
  district_losses, points_for, points_against, verified, published, source_label,
  verified_at, updated_at) on public.standings to authenticated;
grant insert (team_id, season_id, wins, losses, ties, district_wins,
  district_losses, points_for, points_against, verified, published, source_label)
  on public.standings to authenticated;
grant update (team_id, season_id, wins, losses, ties, district_wins,
  district_losses, points_for, points_against, verified, published, source_label)
  on public.standings to authenticated;
grant delete on public.standings to authenticated;

grant select on public.editorial_rankings to authenticated;
grant insert (sport_id, season_id, level, ranking_type, rank_position,
  athlete_id, team_id, rationale, published, created_by) on public.editorial_rankings to authenticated;
grant update (sport_id, season_id, level, ranking_type, rank_position,
  athlete_id, team_id, rationale, published) on public.editorial_rankings to authenticated;
grant delete on public.editorial_rankings to authenticated;

commit;
