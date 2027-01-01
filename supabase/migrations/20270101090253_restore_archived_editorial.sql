begin;

create or replace function public.guard_article_schedule()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'INSERT' and new.status <> 'draft' then
    raise exception 'New stories must enter the workflow as drafts';
  end if;
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if new.status = 'review' and old.status <> 'draft' then
      raise exception 'Only drafts can be submitted for review';
    elsif new.status = 'approved' and old.status <> 'review' then
      raise exception 'Only stories in review can be approved';
    elsif new.status = 'scheduled' and old.status not in ('approved', 'scheduled') then
      raise exception 'Only approved stories can be scheduled';
    elsif new.status = 'published' and old.status not in ('approved', 'scheduled') then
      raise exception 'Only approved or scheduled stories can be published';
    elsif new.status = 'archived' and old.status <> 'published' then
      raise exception 'Only published stories can be archived';
    elsif new.status = 'draft' and old.status not in ('review', 'archived') then
      raise exception 'Only stories in review or archived stories can return to draft';
    end if;
  end if;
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
  if tg_op = 'INSERT' and new.status <> 'draft' then
    raise exception 'New videos must enter the workflow as drafts';
  end if;
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if new.status = 'review' and old.status <> 'draft' then
      raise exception 'Only draft videos can be submitted for review';
    elsif new.status = 'approved' and old.status <> 'review' then
      raise exception 'Only videos in review can be approved';
    elsif new.status = 'scheduled' and old.status not in ('approved', 'scheduled') then
      raise exception 'Only approved videos can be scheduled';
    elsif new.status = 'published' and old.status not in ('approved', 'scheduled') then
      raise exception 'Only approved or scheduled videos can be published';
    elsif new.status = 'archived' and old.status <> 'published' then
      raise exception 'Only published videos can be archived';
    elsif new.status = 'draft' and old.status not in ('review', 'archived') then
      raise exception 'Only videos in review or archived videos can return to draft';
    end if;
  end if;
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
