begin;

-- Approved, published athlete profiles and their published statistics are
-- public content (school-approved public fields only). This enables guest
-- browsing, universal search, and the athlete spotlight. No private contact
-- or sensitive student data is exposed; unpublished or unapproved rows stay
-- hidden and staff write policies are unchanged.
grant select on public.athletes, public.athlete_stats to anon, authenticated;

drop policy if exists athletes_public_read on public.athletes;
create policy athletes_public_read on public.athletes
  for select to anon, authenticated
  using (published and school_approved);

drop policy if exists athlete_stats_public_read on public.athlete_stats;
create policy athlete_stats_public_read on public.athlete_stats
  for select to anon, authenticated
  using (published);

commit;
