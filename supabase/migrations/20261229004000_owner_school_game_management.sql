begin;

create or replace function public.owner_upsert_school(
  p_school_id uuid, p_name text, p_slug text, p_short_name text, p_city text, p_region text,
  p_level text, p_data_status text, p_is_active boolean, p_primary_color text,
  p_secondary_color text, p_logo_url text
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
  if p_name is null or char_length(btrim(p_name)) not between 2 and 120 then raise exception 'School names must be 2 to 120 characters'; end if;
  if p_slug is null or char_length(btrim(p_slug)) not between 2 and 100 or btrim(p_slug) !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then raise exception 'Use a lowercase directory slug with letters, numbers, and hyphens'; end if;
  if p_short_name is not null and char_length(btrim(p_short_name)) > 50 then raise exception 'Short names must be 50 characters or fewer'; end if;
  if p_city is not null and char_length(btrim(p_city)) > 80 then raise exception 'City must be 80 characters or fewer'; end if;
  if p_region is not null and char_length(btrim(p_region)) > 80 then raise exception 'Region must be 80 characters or fewer'; end if;
  if p_level not in ('high', 'middle', 'other') then raise exception 'Choose a valid school level'; end if;
  if p_data_status not in ('pending', 'verified') then raise exception 'Choose a valid verification status'; end if;
  if p_is_active is null then raise exception 'Choose whether the school is active'; end if;
  if p_primary_color is not null and btrim(p_primary_color) !~ '^#[0-9A-Fa-f]{6}$' then raise exception 'Primary color must be six-digit hex'; end if;
  if p_secondary_color is not null and btrim(p_secondary_color) !~ '^#[0-9A-Fa-f]{6}$' then raise exception 'Secondary color must be six-digit hex'; end if;
  if p_logo_url is not null and btrim(p_logo_url) !~* '^https://' then raise exception 'School logos must use HTTPS'; end if;
  if p_school_id is null then
    insert into public.schools (name, slug, short_name, city, region, level, data_status, is_active, primary_color, secondary_color, logo_url)
    values (btrim(p_name), btrim(p_slug), nullif(btrim(p_short_name), ''), nullif(btrim(p_city), ''),
      nullif(btrim(p_region), ''), p_level, p_data_status, p_is_active, nullif(btrim(p_primary_color), ''),
      nullif(btrim(p_secondary_color), ''), nullif(btrim(p_logo_url), ''))
    returning id into saved_id;
  else
    update public.schools set name = btrim(p_name), slug = btrim(p_slug), short_name = nullif(btrim(p_short_name), ''),
      city = nullif(btrim(p_city), ''), region = nullif(btrim(p_region), ''), level = p_level,
      data_status = p_data_status, is_active = p_is_active, primary_color = nullif(btrim(p_primary_color), ''),
      secondary_color = nullif(btrim(p_secondary_color), ''), logo_url = nullif(btrim(p_logo_url), '')
    where id = p_school_id returning id into saved_id;
    if not found then raise exception 'School not found'; end if;
  end if;
  return saved_id;
end;
$$;

create or replace function public.owner_upsert_game(
  p_game_id uuid, p_season_id uuid, p_sport_id uuid, p_home_team_id uuid, p_away_team_id uuid,
  p_game_date timestamptz, p_timezone text, p_venue text, p_venue_city text,
  p_is_neutral_site boolean, p_published boolean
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
  if p_game_date is null then raise exception 'A game date and time are required'; end if;
  if p_timezone is null or char_length(btrim(p_timezone)) > 80
    or not exists (select 1 from pg_catalog.pg_timezone_names where name = btrim(p_timezone)) then
    raise exception 'Choose a valid time zone such as America/New_York';
  end if;
  if p_is_neutral_site is null or p_published is null then raise exception 'Choose the neutral-site and publication settings'; end if;
  if p_home_team_id is null or p_away_team_id is null or p_home_team_id = p_away_team_id then raise exception 'Choose two different teams'; end if;
  if not exists (select 1 from public.sports where id = p_sport_id) then raise exception 'Choose an existing sport'; end if;
  if not exists (select 1 from public.seasons where id = p_season_id) then raise exception 'Choose an existing season'; end if;
  if (select count(*) from public.teams where id in (p_home_team_id, p_away_team_id)
      and sport_id = p_sport_id and season_id = p_season_id) <> 2 then
    raise exception 'Both teams must belong to the selected sport and season';
  end if;
  if p_venue is not null and char_length(btrim(p_venue)) > 160 then raise exception 'Venue must be 160 characters or fewer'; end if;
  if p_venue_city is not null and char_length(btrim(p_venue_city)) > 100 then raise exception 'Venue city must be 100 characters or fewer'; end if;
  if p_game_id is null then
    insert into public.games (season_id, sport_id, home_team_id, away_team_id, game_date, timezone, venue, venue_city,
      status, source, is_neutral_site, published, created_by)
    values (p_season_id, p_sport_id, p_home_team_id, p_away_team_id, p_game_date, btrim(p_timezone),
      nullif(btrim(p_venue), ''), nullif(btrim(p_venue_city), ''), 'scheduled', 'manual',
      p_is_neutral_site, p_published, auth.uid())
    returning id into saved_id;
  else
    update public.games set season_id = p_season_id, sport_id = p_sport_id, home_team_id = p_home_team_id,
      away_team_id = p_away_team_id, game_date = p_game_date, timezone = btrim(p_timezone),
      venue = nullif(btrim(p_venue), ''), venue_city = nullif(btrim(p_venue_city), ''),
      is_neutral_site = p_is_neutral_site, published = p_published, updated_at = now()
    where id = p_game_id returning id into saved_id;
    if not found then raise exception 'Game not found'; end if;
  end if;
  return saved_id;
end;
$$;

revoke all on function public.owner_upsert_school(uuid, text, text, text, text, text, text, text, boolean, text, text, text) from public, anon;
revoke all on function public.owner_upsert_game(uuid, uuid, uuid, uuid, uuid, timestamptz, text, text, text, boolean, boolean) from public, anon;
grant execute on function public.owner_upsert_school(uuid, text, text, text, text, text, text, text, boolean, text, text, text) to authenticated;
grant execute on function public.owner_upsert_game(uuid, uuid, uuid, uuid, uuid, timestamptz, text, text, text, boolean, boolean) to authenticated;

commit;
