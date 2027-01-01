begin;

-- Preserve existing article rows while adding the editorial review states.
alter table public.articles drop constraint if exists articles_status_check;
alter table public.articles
  add constraint articles_status_check
  check (status in ('draft', 'review', 'approved', 'scheduled', 'published', 'archived'));

create table if not exists public.author_profiles (
  id uuid primary key references public.profiles(id) on delete cascade,
  slug text not null unique,
  display_name text not null,
  bio text,
  avatar_url text,
  is_public boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint author_profiles_avatar_https check (avatar_url is null or avatar_url ~* '^https://')
);

create table if not exists public.videos (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  slug text not null unique,
  description text not null default '',
  category text not null default 'highlights',
  thumbnail_url text,
  source_url text not null,
  source_label text not null,
  duration_seconds integer,
  status text not null default 'draft',
  visibility text not null default 'private',
  rights_status text not null default 'pending',
  published_at timestamptz,
  is_featured boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint videos_status_check check (status in ('draft', 'review', 'approved', 'scheduled', 'published', 'archived')),
  constraint videos_visibility_check check (visibility in ('public', 'private')),
  constraint videos_rights_status_check check (rights_status in ('pending', 'authorized', 'denied')),
  constraint videos_source_https check (source_url ~* '^https://'),
  constraint videos_thumbnail_https check (thumbnail_url is null or thumbnail_url ~* '^https://'),
  constraint videos_duration_nonnegative check (duration_seconds is null or duration_seconds >= 0)
);

create table if not exists public.video_watch_history (
  user_id uuid not null references auth.users(id) on delete cascade,
  video_id uuid not null references public.videos(id) on delete cascade,
  last_opened_at timestamptz not null default now(),
  open_count integer not null default 1 check (open_count > 0),
  primary key (user_id, video_id)
);

create index if not exists articles_status_published_at_idx on public.articles(status, published_at desc);
create index if not exists articles_category_published_at_idx on public.articles(category, published_at desc);
create index if not exists author_profiles_public_name_idx on public.author_profiles(is_public, display_name);
create index if not exists videos_status_visibility_published_at_idx on public.videos(status, visibility, published_at desc);
create index if not exists videos_category_published_at_idx on public.videos(category, published_at desc);
create index if not exists video_watch_history_user_recent_idx on public.video_watch_history(user_id, last_opened_at desc);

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

drop trigger if exists articles_guard_schedule on public.articles;
create trigger articles_guard_schedule
before insert or update of status, published_at on public.articles
for each row execute function public.guard_article_schedule();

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

drop trigger if exists videos_guard_publication on public.videos;
create trigger videos_guard_publication
before insert or update of status, published_at, rights_status, source_url on public.videos
for each row execute function public.guard_video_publication();

alter table public.author_profiles enable row level security;
alter table public.videos enable row level security;
alter table public.video_watch_history enable row level security;

-- Keep the existing article policy names and preserve their access intent while allowing
-- contributors to submit drafts for review and staff to operate the review workflow.
drop policy if exists articles_public_read on public.articles;
create policy articles_public_read on public.articles for select to anon, authenticated
using (
  (status = 'published' and coalesce(published_at, created_at) <= now())
  or public.is_staff()
  or author_id = (select auth.uid())
);

drop policy if exists articles_contributor_insert on public.articles;
create policy articles_contributor_insert on public.articles for insert to authenticated
with check (
  public.is_staff()
  or (public.is_contributor() and author_id = (select auth.uid()) and status = 'draft')
);

drop policy if exists articles_contributor_update on public.articles;
create policy articles_contributor_update on public.articles for update to authenticated
using (
  public.is_staff()
  or (author_id = (select auth.uid()) and status in ('draft', 'review') and public.my_role() = 'contributor')
)
with check (
  public.is_staff()
  or (author_id = (select auth.uid()) and status in ('draft', 'review') and public.my_role() = 'contributor')
);

drop policy if exists articles_contributor_delete on public.articles;
create policy articles_contributor_delete on public.articles for delete to authenticated
using (
  public.is_staff()
  or (author_id = (select auth.uid()) and status = 'draft' and public.my_role() = 'contributor')
);

create policy author_profiles_public_read on public.author_profiles for select to anon, authenticated
using (is_public or id = (select auth.uid()) or public.is_staff());
create policy author_profiles_self_insert on public.author_profiles for insert to authenticated
with check (id = (select auth.uid()));
create policy author_profiles_self_update on public.author_profiles for update to authenticated
using (id = (select auth.uid()) or public.is_staff())
with check (id = (select auth.uid()) or public.is_staff());
create policy author_profiles_staff_delete on public.author_profiles for delete to authenticated
using (public.is_staff());

create policy videos_public_read on public.videos for select to anon, authenticated
using (
  (visibility = 'public' and status = 'published' and rights_status = 'authorized' and coalesce(published_at, created_at) <= now())
  or public.is_staff()
);
create policy videos_staff_insert on public.videos for insert to authenticated
with check (public.is_staff());
create policy videos_staff_update on public.videos for update to authenticated
using (public.is_staff()) with check (public.is_staff());
create policy videos_staff_delete on public.videos for delete to authenticated
using (public.is_staff());

create policy video_watch_history_own_read on public.video_watch_history for select to authenticated
using (user_id = (select auth.uid()));
create policy video_watch_history_own_insert on public.video_watch_history for insert to authenticated
with check (user_id = (select auth.uid()));
create policy video_watch_history_own_update on public.video_watch_history for update to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy video_watch_history_own_delete on public.video_watch_history for delete to authenticated
using (user_id = (select auth.uid()));

revoke all on public.articles, public.author_profiles, public.videos, public.video_watch_history from anon, authenticated;
grant select on public.articles, public.author_profiles, public.videos to anon, authenticated;
grant insert, update, delete on public.articles to authenticated;
grant insert, update, delete on public.author_profiles, public.videos to authenticated;
grant select, insert, update, delete on public.video_watch_history to authenticated;

-- Anyone may trigger due items to publish, but cannot change their schedule or publish early.
create or replace function public.publish_due_editorial()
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
revoke all on function public.publish_due_editorial() from public, anon, authenticated;
grant execute on function public.publish_due_editorial() to anon, authenticated;

commit;
