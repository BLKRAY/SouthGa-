begin;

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
    select 'sport', sp.id::text, sp.name, coalesce(nullif(sp.season_label, ''), 'Sports catalog'), 'catalog'
    from public.sports sp
    union all
    select 'season', se.id::text, se.name,
      concat_ws(' · ', se.start_date::text, se.end_date::text), case when se.is_current then 'current' else 'season' end
    from public.seasons se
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
    union all
    select 'standing', st.id::text,
      coalesce(nullif(t.name, ''), sc.short_name, sc.name || ' ' || sp.name),
      concat_ws(' · ', sp.name, se.name, st.wins::text || '-' || st.losses::text || case when st.ties > 0 then '-' || st.ties::text else '' end, nullif(st.source_label, '')),
      case when st.published and st.verified then 'published' when st.verified then 'verified draft' else 'unverified draft' end
    from public.standings st join public.teams t on t.id = st.team_id
      join public.schools sc on sc.id = t.school_id join public.sports sp on sp.id = t.sport_id
      join public.seasons se on se.id = st.season_id
    union all
    select 'ranking', r.id::text, coalesce(a.name, nullif(t.name, ''), sc.short_name, sc.name || ' ' || sp.name),
      concat_ws(' · ', sp.name, se.name, 'Rank #' || r.rank_position::text, r.ranking_type),
      case when r.published then 'published editorial' else 'unpublished editorial' end
    from public.editorial_rankings r join public.sports sp on sp.id = r.sport_id
      join public.seasons se on se.id = r.season_id
      left join public.athletes a on a.id = r.athlete_id
      left join public.teams t on t.id = r.team_id
      left join public.schools sc on sc.id = t.school_id
    union all
    select 'record', st.id::text, st.stat_name || ' · ' || a.name,
      concat_ws(' · ', sc.name, coalesce(sp.name, 'Athletics'), coalesce(se.name, 'Career'), st.stat_value::text || coalesce(' ' || st.unit, ''), nullif(st.source, '')),
      case when st.published and st.verified then 'published record' when st.verified then 'verified record' else 'unverified record' end
    from public.athlete_stats st join public.athletes a on a.id = st.athlete_id
      join public.schools sc on sc.id = a.school_id left join public.sports sp on sp.id = a.sport_id
      left join public.seasons se on se.id = st.season_id
  )
  select e.kind, e.id, e.label, e.info, e.state
  from entities e
  where concat_ws(' ', e.label, e.info, e.state) ilike '%' || search_term || '%'
  order by e.label
  limit 100;
end;
$$;

revoke all on function public.owner_search_entities(text) from public, anon;
grant execute on function public.owner_search_entities(text) to authenticated;

commit;
