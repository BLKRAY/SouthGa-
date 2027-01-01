begin;

-- Keep trigger helpers deterministic and remove an event-trigger helper from the API surface.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

revoke all on function public.rls_auto_enable() from public, anon, authenticated;
revoke execute on function public.school_admin_for_athlete(uuid) from anon;
revoke execute on function public.school_admin_for_game(uuid) from anon;
revoke execute on function public.school_admin_for_team(uuid) from anon;

-- Athlete profiles: public clients may read only the school-approved public
-- projection columns, and only for published, school-approved rows.
revoke all on public.athletes from anon;
revoke select (recruiting_info, recruiting_verified) on public.athletes from authenticated;
grant select (
  id, school_id, sport_id, team_id, name, slug, jersey_number, position,
  class_year, photo_url, photo_approved, bio, awards, school_approved,
  published, created_at, updated_at
) on public.athletes to anon;

drop policy if exists athletes_staff_select on public.athletes;
create policy athletes_staff_select on public.athletes for select to authenticated
using (
  public.is_staff()
  or (public.my_role() = 'school_admin' and public.has_school_access(school_id))
);

-- Verified statistics: direct reads must also be verified and belong to an
-- approved public athlete. Public projections no longer need definer rights.
revoke select (verified_by) on public.athlete_stats from anon, authenticated;

drop policy if exists athlete_stats_public_read on public.athlete_stats;
create policy athlete_stats_public_read on public.athlete_stats for select to anon, authenticated
using (
  published
  and verified
  and exists (
    select 1 from public.athletes a
    where a.id = athlete_id and a.published and a.school_approved
  )
);

drop policy if exists athlete_stats_staff_select on public.athlete_stats;
create policy athlete_stats_staff_select on public.athlete_stats for select to authenticated
using (
  public.is_staff()
  or (public.my_role() = 'school_admin' and public.school_admin_for_athlete(athlete_id))
);

-- Standings and rankings become directly readable only when verified/published.
grant select (
  id, team_id, season_id, wins, losses, ties, district_wins, district_losses,
  points_for, points_against, verified, published, source_label, verified_at, updated_at
) on public.standings to anon, authenticated;

drop policy if exists standings_public_read on public.standings;
create policy standings_public_read on public.standings for select to anon, authenticated
using (verified and published);

drop policy if exists standings_staff_select on public.standings;
create policy standings_staff_select on public.standings for select to authenticated
using (
  public.is_staff()
  or (public.my_role() = 'school_admin' and public.school_admin_for_team(team_id))
);

grant select (
  id, sport_id, season_id, level, ranking_type, rank_position, athlete_id,
  team_id, rationale, published, created_at, updated_at
) on public.editorial_rankings to anon, authenticated;

drop policy if exists editorial_rankings_public_read on public.editorial_rankings;
create policy editorial_rankings_public_read on public.editorial_rankings for select to anon, authenticated
using (
  published
  and (
    (athlete_id is not null and exists (
      select 1 from public.athletes a
      where a.id = athlete_id and a.published and a.school_approved
    ))
    or (team_id is not null and exists (
      select 1 from public.teams t where t.id = team_id
    ))
  )
);

drop policy if exists editorial_rankings_staff_select on public.editorial_rankings;
create policy editorial_rankings_staff_select on public.editorial_rankings for select to authenticated
using (public.is_staff());

alter view public.published_athletes set (security_invoker = true);
alter view public.published_athlete_stats set (security_invoker = true);
alter view public.published_standings set (security_invoker = true);
alter view public.published_editorial_rankings set (security_invoker = true);

-- Fan picks: replace security-definer views with narrow aggregate RPCs. No
-- user identity is returned by either endpoint.
drop view if exists public.fan_pick_consensus;
drop view if exists public.fan_pick_leaderboard;

create or replace function public.fan_pick_consensus_for_game(p_game_id uuid)
returns table (picked_team_id uuid, pick_count integer)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select fp.picked_team_id, count(*)::integer as pick_count
  from public.fan_picks fp
  join public.games g on g.id = fp.game_id and g.published
  where fp.game_id = p_game_id
  group by fp.picked_team_id;
$$;

revoke all on function public.fan_pick_consensus_for_game(uuid) from public;
grant execute on function public.fan_pick_consensus_for_game(uuid) to anon, authenticated;

create or replace function public.fan_pick_leaderboard_rows()
returns table (rank_position bigint, fan_name text, correct integer, graded integer, streak integer)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  with graded as (
    select user_id, result, graded_at
    from public.fan_picks
    where result <> 'pending'
  ),
  agg as (
    select user_id,
      count(*) as graded,
      count(*) filter (where result = 'correct') as correct,
      max(graded_at) as last_graded_at
    from graded
    group by user_id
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
    from graded g
    group by g.user_id
  )
  select
    row_number() over (order by a.correct desc, a.graded asc, a.last_graded_at desc nulls last)::bigint as rank_position,
    coalesce(nullif(btrim(p.display_name), ''), 'SouthGa+ fan') as fan_name,
    a.correct::integer as correct,
    a.graded::integer as graded,
    coalesce(s.streak, 0)::integer as streak
  from agg a
  join public.profiles p on p.id = a.user_id
  left join streaks s on s.user_id = a.user_id
  where a.graded > 0;
$$;

revoke all on function public.fan_pick_leaderboard_rows() from public;
grant execute on function public.fan_pick_leaderboard_rows() to anon, authenticated;

commit;
