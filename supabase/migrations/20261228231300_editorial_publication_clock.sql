begin;

create or replace function public.guard_article_schedule()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if new.status = 'scheduled' and (new.published_at is null or new.published_at <= pg_catalog.now()) then
    raise exception 'Scheduled stories require a future publication time';
  end if;
  if new.status = 'published' and new.published_at is null then
    new.published_at := pg_catalog.now();
  end if;
  if new.status = 'published' and new.published_at > pg_catalog.now() then
    raise exception 'Published stories require a publication time that has arrived';
  end if;
  return new;
end;
$$;

create or replace function public.guard_video_publication()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if new.status = 'scheduled' and (new.published_at is null or new.published_at <= pg_catalog.now()) then
    raise exception 'Scheduled videos require a future publication time';
  end if;
  if new.status = 'published' and new.published_at is null then
    new.published_at := pg_catalog.now();
  end if;
  if new.status = 'published' and new.published_at > pg_catalog.now() then
    raise exception 'Published videos require a publication time that has arrived';
  end if;
  if new.status in ('approved', 'scheduled', 'published') and new.rights_status <> 'authorized' then
    raise exception 'Video rights must be authorized before approval or publication';
  end if;
  return new;
end;
$$;

commit;
