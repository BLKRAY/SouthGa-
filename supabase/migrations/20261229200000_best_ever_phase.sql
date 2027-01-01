begin;

-- ================= Fan pick'em =================
create table if not exists public.fan_picks (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  picked_team_id uuid not null references public.teams(id) on delete cascade,
  result text not null default 'pending' check (result in ('pending', 'correct', 'missed')),
  graded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (game_id, user_id)
);
create index if not exists fan_picks_user_result_idx on public.fan_picks(user_id, result);
create index if not exists fan_picks_game_idx on public.fan_picks(game_id);

alter table public.fan_picks enable row level security;
revoke all on public.fan_picks from public, anon, authenticated;
grant select, insert, update, delete on public.fan_picks to authenticated;
drop policy if exists fan_picks_own_select on public.fan_picks;
create policy fan_picks_own_select on public.fan_picks for select to authenticated using (user_id = auth.uid());
drop policy if exists fan_picks_own_insert on public.fan_picks;
create policy fan_picks_own_insert on public.fan_picks for insert to authenticated with check (user_id = auth.uid());
drop policy if exists fan_picks_own_update on public.fan_picks;
create policy fan_picks_own_update on public.fan_picks for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists fan_picks_own_delete on public.fan_picks;
create policy fan_picks_own_delete on public.fan_picks for delete to authenticated using (user_id = auth.uid());

-- Picks are validated and saved server-side: a fan may only pick one of the two
-- teams in a published game, and only while the game is still scheduled.
create or replace function public.save_fan_pick(p_game_id uuid, p_picked_team_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  g record;
begin
  if auth.uid() is null then
    raise exception 'Sign in to save your pick' using errcode = '42501';
  end if;
  select * into g from public.games where id = p_game_id;
  if not found or not g.published then
    raise exception 'This game is not open for fan picks';
  end if;
  if g.status <> 'scheduled' or g.game_date < now() then
    raise exception 'Picks are locked once a game is underway';
  end if;
  if p_picked_team_id is distinct from g.home_team_id and p_picked_team_id is distinct from g.away_team_id then
    raise exception 'Pick one of the two teams in this game';
  end if;
  insert into public.fan_picks (game_id, user_id, picked_team_id)
  values (p_game_id, auth.uid(), p_picked_team_id)
  on conflict (game_id, user_id) do update
    set picked_team_id = excluded.picked_team_id, result = 'pending', graded_at = null, updated_at = now();
end;
$$;

-- Server-side grading the moment a game reaches final: fans can never alter results.
create or replace function public.grade_fan_picks_for_game()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  winner uuid;
begin
  if new.status = 'final' and old.status is distinct from 'final' and new.published then
    winner := case
      when new.home_score is null or new.away_score is null or new.home_score = new.away_score then null
      when new.home_score > new.away_score then new.home_team_id
      else new.away_team_id
    end;
    update public.fan_picks
    set result = case when winner is not null and picked_team_id = winner then 'correct' else 'missed' end,
        graded_at = now()
    where game_id = new.id and result = 'pending';
  end if;
  return new;
end;
$$;
drop trigger if exists games_grade_fan_picks on public.games;
create trigger games_grade_fan_picks
  after update of status, published, home_score, away_score on public.games
  for each row execute function public.grade_fan_picks_for_game();

-- Public consensus counts only: no user identities are exposed.
create or replace view public.fan_pick_consensus with (security_invoker = false) as
select fp.game_id, fp.picked_team_id, count(*)::int as pick_count
from public.fan_picks fp
join public.games g on g.id = fp.game_id and g.published
group by fp.game_id, fp.picked_team_id;

-- Season leaderboard: display names only, never emails or internal ids.
create or replace view public.fan_pick_leaderboard with (security_invoker = false) as
with graded as (
  select user_id, result, graded_at from public.fan_picks where result <> 'pending'
),
agg as (
  select user_id,
    count(*) as graded,
    count(*) filter (where result = 'correct') as correct,
    max(graded_at) as last_graded_at
  from graded group by user_id
),
streaks as (
  select g.user_id,
    case
      when bool_and(g.result = 'correct') then count(*)
      else coalesce((
        select min(r.rn) - 1
        from (
          select row_number() over (order by g2.graded_at desc) as rn, g2.result
          from graded g2
          where g2.user_id = g.user_id
          limit 100
        ) r
        where r.result <> 'correct'
      ), count(*))
    end as streak
  from graded g group by g.user_id
)
select
  row_number() over (order by a.correct desc, a.graded asc, a.last_graded_at desc nulls last) as rank_position,
  coalesce(nullif(btrim(p.display_name), ''), 'SouthGa+ fan') as fan_name,
  a.correct::int as correct,
  a.graded::int as graded,
  coalesce(s.streak, 0)::int as streak,
  a.last_graded_at
from agg a
join public.profiles p on p.id = a.user_id
left join streaks s on s.user_id = a.user_id
where a.graded > 0;

revoke all on public.fan_pick_consensus, public.fan_pick_leaderboard from public, anon, authenticated;
grant select on public.fan_pick_consensus, public.fan_pick_leaderboard to anon, authenticated;
revoke all on function public.save_fan_pick(uuid, uuid) from public, anon;
grant execute on function public.save_fan_pick(uuid, uuid) to authenticated;
revoke all on function public.grade_fan_picks_for_game() from public, anon, authenticated;

-- ================= Sponsors =================
create table if not exists public.sponsors (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  logo_url text,
  tagline text check (char_length(btrim(coalesce(tagline, ''))) <= 140),
  link_url text check (link_url is null or link_url like 'https://%'),
  placement text not null check (placement in ('home', 'scores', 'watch')),
  active boolean not null default true,
  starts_at timestamptz,
  ends_at timestamptz,
  excluded_school_ids uuid[] not null default '{}',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists sponsors_placement_idx on public.sponsors(placement) where active;

create table if not exists public.sponsor_events (
  id bigint generated by default as identity primary key,
  sponsor_id uuid not null references public.sponsors(id) on delete cascade,
  event_type text not null check (event_type in ('impression', 'click')),
  school_context uuid references public.schools(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists sponsor_events_sponsor_idx on public.sponsor_events(sponsor_id, event_type, created_at);

alter table public.sponsors enable row level security;
alter table public.sponsor_events enable row level security;
revoke all on public.sponsors, public.sponsor_events from public, anon, authenticated;
grant select on public.sponsors to anon, authenticated;
drop policy if exists sponsors_public_read on public.sponsors;
create policy sponsors_public_read on public.sponsors for select to anon, authenticated using (active);
drop policy if exists sponsors_owner_manage on public.sponsors;
create policy sponsors_owner_manage on public.sponsors for all to authenticated
  using (public.is_owner()) with check (public.is_owner());

create or replace function public.log_sponsor_event(p_sponsor_id uuid, p_event_type text, p_school_context uuid default null)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if p_event_type not in ('impression', 'click') then
    raise exception 'Unknown sponsor event';
  end if;
  if not exists (select 1 from public.sponsors where id = p_sponsor_id and active) then
    return;
  end if;
  insert into public.sponsor_events (sponsor_id, event_type, school_context)
  values (p_sponsor_id, p_event_type, p_school_context);
end;
$$;
revoke all on function public.log_sponsor_event(uuid, text, uuid) from public, anon;
grant execute on function public.log_sponsor_event(uuid, text, uuid) to anon, authenticated;

-- ================= Search interest (aggregate only) =================
create table if not exists public.search_queries (
  id bigint generated by default as identity primary key,
  query text not null,
  created_at timestamptz not null default now()
);
create index if not exists search_queries_created_idx on public.search_queries(created_at);
alter table public.search_queries enable row level security;
revoke all on public.search_queries from public, anon, authenticated;

create or replace function public.log_search_query(p_query text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if p_query is null then return; end if;
  if char_length(btrim(p_query)) not between 2 and 80 then return; end if;
  insert into public.search_queries (query) values (btrim(p_query));
end;
$$;
revoke all on function public.log_search_query(text) from public, anon;
grant execute on function public.log_search_query(text) to anon, authenticated;

-- ================= Owner engagement report =================
create or replace function public.owner_engagement_report(p_days int default 30)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  out jsonb;
  days text := p_days::text;
begin
  if auth.uid() is null or not public.is_owner() then
    raise exception 'Owner access is required for the engagement report' using errcode = '42501';
  end if;
  if p_days not between 1 and 365 then
    raise exception 'Choose a date range between 1 and 365 days';
  end if;
  out := jsonb_build_object(
    'days', p_days,
    'stories', (
      select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'views', t.views, 'category', t.category, 'published_at', t.published_at)), '[]'::jsonb)
      from (
        select id, title, views, category, published_at from public.articles
        where status = 'published' order by views desc limit 8
      ) t
    ),
    'videos', (
      select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'opens', t.opens)), '[]'::jsonb)
      from (
        select w.video_id as id, v.title as title, count(*)::int as opens
        from public.video_watch_history w
        join public.videos v on v.id = w.video_id
        where w.last_opened_at >= now() - (days || ' days')::interval
        group by w.video_id, v.title
        order by opens desc limit 8
      ) t
    ),
    'follow_growth', (
      select coalesce(jsonb_agg(jsonb_build_object('day', t.day, 'follows', t.follows)), '[]'::jsonb)
      from (
        select date_trunc('day', f.created_at)::date::text as day, count(*)::int as follows
        from public.follows f
        where f.created_at >= now() - (days || ' days')::interval
        group by 1 order by 1
      ) t
    ),
    'follows_by_school', (
      select coalesce(jsonb_agg(jsonb_build_object('school', t.school, 'follows', t.follows)), '[]'::jsonb)
      from (
        select coalesce(s.short_name, s.name) as school, d.cnt as follows
        from (
          select f.school_id, count(*)::int as cnt
          from public.follows f
          where f.created_at >= now() - (days || ' days')::interval
          group by f.school_id
        ) d
        join public.schools s on s.id = d.school_id
        order by d.cnt desc limit 8
      ) t
    ),
    'picks', (
      select coalesce(jsonb_build_object('total', t.total, 'correct', t.correct, 'pending', t.pending), '{}'::jsonb)
      from (
        select count(*) as total,
          count(*) filter (where result = 'correct') as correct,
          count(*) filter (where result = 'pending') as pending
        from public.fan_picks
      ) t
    ),
    'alerts', (
      select coalesce(jsonb_agg(jsonb_build_object('kind', t.kind, 'count', t.count)), '[]'::jsonb)
      from (
        select n.kind, n.cnt as count from (
          select kind, count(*)::int as cnt
          from public.notifications
          where created_at >= now() - (days || ' days')::interval
          group by kind
        ) n order by n.cnt desc
      ) t
    ),
    'searches', (
      select coalesce(jsonb_agg(jsonb_build_object('query', t.query, 'count', t.count)), '[]'::jsonb)
      from (
        select q.query, count(*)::int as count
        from public.search_queries q
        where q.created_at >= now() - (days || ' days')::interval
        group by q.query
        order by count(*) desc limit 8
      ) t
    ),
    'sponsor_events', (
      select coalesce(jsonb_agg(jsonb_build_object('sponsor', t.sponsor, 'event_type', t.event_type, 'count', t.count)), '[]'::jsonb)
      from (
        select s.name as sponsor, e.event_type, e.cnt as count
        from (
          select se.sponsor_id, se.event_type, count(*)::int as cnt
          from public.sponsor_events se
          where se.created_at >= now() - (days || ' days')::interval
          group by 1, 2
        ) e
        join public.sponsors s on s.id = e.sponsor_id
        order by e.cnt desc limit 12
      ) t
    )
  );
  return out;
end;
$$;
revoke all on function public.owner_engagement_report(int) from public, anon;
grant execute on function public.owner_engagement_report(int) to authenticated;

commit;
