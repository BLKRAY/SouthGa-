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
  )
  select e.kind, e.id, e.label, e.info, e.state
  from entities e
  where concat_ws(' ', e.label, e.info, e.state) ilike '%' || search_term || '%'
  order by e.label
  limit 100;
end;
$$;

create or replace function public.owner_upsert_sport(
  p_sport_id uuid, p_name text, p_slug text, p_icon text, p_sort_order integer, p_season_label text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  saved_id uuid;
begin
  if not public.is_owner() then raise exception 'Owner access is required' using errcode = '42501'; end if;
  if p_name is null or char_length(btrim(p_name)) not between 2 and 80 then raise exception 'Sport names must be 2 to 80 characters'; end if;
  if p_slug is null or char_length(btrim(p_slug)) not between 2 and 100 or btrim(p_slug) !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then raise exception 'Use a lowercase URL slug with letters, numbers, and hyphens'; end if;
  if p_sort_order is null or p_sort_order < 0 or p_sort_order > 10000 then raise exception 'Sort order must be between 0 and 10000'; end if;
  if p_icon is not null and char_length(btrim(p_icon)) > 60 then raise exception 'Sport icon labels must be 60 characters or fewer'; end if;
  if p_season_label is not null and char_length(btrim(p_season_label)) > 80 then raise exception 'Season label must be 80 characters or fewer'; end if;
  if p_sport_id is null then
    insert into public.sports (name, slug, icon, sort_order, season_label)
    values (btrim(p_name), btrim(p_slug), nullif(btrim(p_icon), ''), p_sort_order, nullif(btrim(p_season_label), ''))
    returning id into saved_id;
  else
    update public.sports set name = btrim(p_name), slug = btrim(p_slug), icon = nullif(btrim(p_icon), ''),
      sort_order = p_sort_order, season_label = nullif(btrim(p_season_label), '')
    where id = p_sport_id returning id into saved_id;
    if not found then raise exception 'Sport not found'; end if;
  end if;
  return saved_id;
end;
$$;

create or replace function public.owner_upsert_season(
  p_season_id uuid, p_name text, p_slug text, p_start_date date, p_end_date date, p_is_current boolean
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  saved_id uuid;
begin
  if not public.is_owner() then raise exception 'Owner access is required' using errcode = '42501'; end if;
  if p_name is null or char_length(btrim(p_name)) not between 2 and 80 then raise exception 'Season names must be 2 to 80 characters'; end if;
  if p_slug is null or char_length(btrim(p_slug)) not between 2 and 100 or btrim(p_slug) !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then raise exception 'Use a lowercase URL slug with letters, numbers, and hyphens'; end if;
  if p_start_date is not null and p_end_date is not null and p_end_date < p_start_date then raise exception 'Season end date must be on or after its start date'; end if;
  if p_is_current is null then raise exception 'Choose whether this is the current season'; end if;
  if p_is_current then update public.seasons set is_current = false where is_current; end if;
  if p_season_id is null then
    insert into public.seasons (name, slug, start_date, end_date, is_current)
    values (btrim(p_name), btrim(p_slug), p_start_date, p_end_date, p_is_current)
    returning id into saved_id;
  else
    update public.seasons set name = btrim(p_name), slug = btrim(p_slug), start_date = p_start_date,
      end_date = p_end_date, is_current = p_is_current
    where id = p_season_id returning id into saved_id;
    if not found then raise exception 'Season not found'; end if;
  end if;
  return saved_id;
end;
$$;

create or replace function public.owner_upsert_team(
  p_team_id uuid, p_school_id uuid, p_sport_id uuid, p_season_id uuid,
  p_name text, p_level text, p_gender text, p_classification text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  saved_id uuid;
begin
  if not public.is_owner() then raise exception 'Owner access is required' using errcode = '42501'; end if;
  if not exists (select 1 from public.schools where id = p_school_id) then raise exception 'Choose an existing school'; end if;
  if not exists (select 1 from public.sports where id = p_sport_id) then raise exception 'Choose an existing sport'; end if;
  if not exists (select 1 from public.seasons where id = p_season_id) then raise exception 'Choose an existing season'; end if;
  if p_name is not null and char_length(btrim(p_name)) > 100 then raise exception 'Team name must be 100 characters or fewer'; end if;
  if p_level not in ('varsity', 'junior_varsity', 'middle_school', 'other') then raise exception 'Choose a valid team level'; end if;
  if p_gender not in ('boys', 'girls', 'coed', 'mixed') then raise exception 'Choose a valid team category'; end if;
  if p_classification is not null and char_length(btrim(p_classification)) > 80 then raise exception 'Classification must be 80 characters or fewer'; end if;
  if p_team_id is null then
    insert into public.teams (school_id, sport_id, season_id, name, level, gender, classification)
    values (p_school_id, p_sport_id, p_season_id, nullif(btrim(p_name), ''), p_level, p_gender, nullif(btrim(p_classification), ''))
    returning id into saved_id;
  else
    update public.teams set school_id = p_school_id, sport_id = p_sport_id, season_id = p_season_id,
      name = nullif(btrim(p_name), ''), level = p_level, gender = p_gender, classification = nullif(btrim(p_classification), '')
    where id = p_team_id returning id into saved_id;
    if not found then raise exception 'Team not found'; end if;
  end if;
  return saved_id;
end;
$$;

revoke all on function public.owner_search_entities(text) from public, anon;
revoke all on function public.owner_upsert_sport(uuid, text, text, text, integer, text) from public, anon;
revoke all on function public.owner_upsert_season(uuid, text, text, date, date, boolean) from public, anon;
revoke all on function public.owner_upsert_team(uuid, uuid, uuid, uuid, text, text, text, text) from public, anon;
grant execute on function public.owner_search_entities(text) to authenticated;
grant execute on function public.owner_upsert_sport(uuid, text, text, text, integer, text) to authenticated;
grant execute on function public.owner_upsert_season(uuid, text, text, date, date, boolean) to authenticated;
grant execute on function public.owner_upsert_team(uuid, uuid, uuid, uuid, text, text, text, text) to authenticated;

commit;
