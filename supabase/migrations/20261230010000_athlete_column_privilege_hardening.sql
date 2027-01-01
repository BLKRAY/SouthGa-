begin;

-- Table-level SELECT grants override column-level revokes. Replace the broad
-- grants so recruiting fields and internal verifier ids are never returned by
-- PostgREST, even to signed-in accounts.
revoke select on public.athletes from authenticated;
grant select (
  id, school_id, sport_id, team_id, name, slug, jersey_number, position,
  class_year, photo_url, photo_approved, bio, awards, school_approved,
  published, created_at, updated_at
) on public.athletes to authenticated;

revoke select on public.athlete_stats from anon, authenticated;
grant select (
  id, athlete_id, season_id, stat_name, stat_value, unit, source,
  verified, published, verified_at, created_at
) on public.athlete_stats to anon, authenticated;

revoke select on public.editorial_rankings from authenticated;
grant select (
  id, sport_id, season_id, level, ranking_type, rank_position, athlete_id,
  team_id, rationale, published, created_at, updated_at
) on public.editorial_rankings to authenticated;

commit;
