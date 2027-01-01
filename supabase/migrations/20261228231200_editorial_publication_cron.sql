begin;

create extension if not exists pg_cron;
create schema if not exists private;

drop function if exists public.publish_due_editorial();

create or replace function private.publish_due_editorial()
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  update public.articles
  set status = 'published', updated_at = pg_catalog.now()
  where status = 'scheduled' and published_at <= pg_catalog.now();

  update public.videos
  set status = 'published', updated_at = pg_catalog.now()
  where status = 'scheduled'
    and published_at <= pg_catalog.now()
    and rights_status = 'authorized';
end;
$$;
revoke all on function private.publish_due_editorial() from public, anon, authenticated;

do $$
declare
  existing_job record;
begin
  for existing_job in select jobid from cron.job where jobname = 'southgaplus-editorial-publish'
  loop
    perform cron.unschedule(existing_job.jobid);
  end loop;
  perform cron.schedule(
    'southgaplus-editorial-publish',
    '* * * * *',
    'select private.publish_due_editorial();'
  );
end;
$$;

commit;
