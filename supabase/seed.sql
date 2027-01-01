-- Safe to run more than once. No games or teams are seeded; they must come from verified school data.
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
