begin;

-- Historical records stay private until staff verify and publish their source.
alter table public.championships
  add column if not exists published boolean not null default false,
  add column if not exists source_label text not null default '',
  add column if not exists verified_by uuid references public.profiles(id) on delete set null,
  add column if not exists verified_at timestamptz;

alter table public.brackets
  add column if not exists verified boolean not null default false,
  add column if not exists source_label text not null default '',
  add column if not exists verified_by uuid references public.profiles(id) on delete set null,
  add column if not exists verified_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.brackets'::regclass and conname = 'brackets_rounds_array_check'
  ) then
    alter table public.brackets add constraint brackets_rounds_array_check
      check (jsonb_typeof(rounds) = 'array');
  end if;
end;
$$;

create or replace function public.guard_championship_publication()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if new.verified then
    if nullif(pg_catalog.btrim(coalesce(new.source_label, '')), '') is null then
      raise exception 'Verified school achievements require a source label';
    end if;
    new.verified_at := pg_catalog.now();
    new.verified_by := auth.uid();
  else
    new.verified_at := null;
    new.verified_by := null;
    new.published := false;
  end if;
  if new.published and not new.verified then
    raise exception 'Only verified achievements can be published';
  end if;
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;
drop trigger if exists championships_guard_publication on public.championships;
create trigger championships_guard_publication
before insert or update on public.championships
for each row execute function public.guard_championship_publication();

create or replace function public.guard_bracket_publication()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if jsonb_typeof(new.rounds) <> 'array' then
    raise exception 'Playoff bracket rounds must be a JSON array';
  end if;
  if new.verified then
    if nullif(pg_catalog.btrim(coalesce(new.source_label, '')), '') is null then
      raise exception 'Verified brackets require a source label';
    end if;
    new.verified_at := pg_catalog.now();
    new.verified_by := auth.uid();
  else
    new.verified_at := null;
    new.verified_by := null;
    new.published := false;
  end if;
  if new.published and not new.verified then
    raise exception 'Only verified brackets can be published';
  end if;
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;
drop trigger if exists brackets_guard_publication on public.brackets;
create trigger brackets_guard_publication
before insert or update on public.brackets
for each row execute function public.guard_bracket_publication();

drop policy if exists championships_public_read on public.championships;
drop policy if exists championships_admin_write on public.championships;
create policy championships_public_read on public.championships for select to anon, authenticated
using ((published and verified) or public.is_staff());
create policy championships_staff_manage on public.championships for all to authenticated
using (public.is_staff()) with check (public.is_staff());

drop policy if exists brackets_public_read on public.brackets;
drop policy if exists brackets_staff_write on public.brackets;
create policy brackets_public_read on public.brackets for select to anon, authenticated
using ((published and verified) or public.is_staff());
create policy brackets_staff_manage on public.brackets for all to authenticated
using (public.is_staff()) with check (public.is_staff());

create or replace view public.published_championships with (security_invoker = false) as
select id, school_id, sport_id, season_label, title, description, source_label,
  verified, published, verified_at, created_at, updated_at
from public.championships
where verified and published;

create or replace view public.published_brackets with (security_invoker = false) as
select id, season_id, sport_id, title, rounds, source_label, verified, published,
  verified_at, created_at, updated_at
from public.brackets
where verified and published;

revoke all on public.championships, public.brackets from public, anon, authenticated;
grant select on public.championships, public.brackets to anon, authenticated;
grant insert, update, delete on public.championships, public.brackets to authenticated;
revoke all on public.published_championships, public.published_brackets from public, anon, authenticated;
grant select on public.published_championships, public.published_brackets to anon, authenticated;

create table if not exists public.community_posts (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  game_id uuid references public.games(id) on delete set null,
  author_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 3 and 120),
  body text not null check (char_length(btrim(body)) between 8 and 1500),
  status text not null default 'pending' check (status in ('pending', 'published', 'hidden', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.community_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 2 and 800),
  status text not null default 'pending' check (status in ('pending', 'published', 'hidden', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.community_polls (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  game_id uuid references public.games(id) on delete set null,
  author_id uuid not null references auth.users(id) on delete cascade,
  question text not null check (char_length(btrim(question)) between 5 and 180),
  status text not null default 'pending' check (status in ('pending', 'published', 'closed', 'hidden', 'rejected')),
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.community_poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.community_polls(id) on delete cascade,
  label text not null check (char_length(btrim(label)) between 1 and 100),
  sort_order smallint not null default 0 check (sort_order >= 0),
  created_at timestamptz not null default now(),
  unique (poll_id, id),
  unique (poll_id, sort_order)
);

create table if not exists public.community_poll_votes (
  poll_id uuid not null references public.community_polls(id) on delete cascade,
  option_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (poll_id, user_id),
  foreign key (poll_id, option_id) references public.community_poll_options(poll_id, id) on delete cascade
);

create table if not exists public.community_reactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  post_id uuid references public.community_posts(id) on delete cascade,
  comment_id uuid references public.community_comments(id) on delete cascade,
  reaction_type text not null default 'cheer' check (reaction_type in ('cheer', 'heart', 'clap')),
  created_at timestamptz not null default now(),
  constraint community_reactions_target_check check (num_nonnulls(post_id, comment_id) = 1)
);
create unique index if not exists community_reactions_post_unique
  on public.community_reactions(user_id, post_id, reaction_type) where post_id is not null;
create unique index if not exists community_reactions_comment_unique
  on public.community_reactions(user_id, comment_id, reaction_type) where comment_id is not null;

create table if not exists public.community_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  content_type text not null check (content_type in ('post', 'comment')),
  post_id uuid references public.community_posts(id) on delete cascade,
  comment_id uuid references public.community_comments(id) on delete cascade,
  reason text not null check (reason in ('bullying', 'harassment', 'personal_information', 'inappropriate', 'spam', 'other')),
  details text check (details is null or char_length(details) <= 500),
  status text not null default 'open' check (status in ('open', 'reviewed', 'dismissed')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  constraint community_reports_target_check check (
    (content_type = 'post' and post_id is not null and comment_id is null)
    or (content_type = 'comment' and comment_id is not null and post_id is null)
  )
);
create unique index if not exists community_reports_post_reporter_unique
  on public.community_reports(reporter_id, post_id) where post_id is not null;
create unique index if not exists community_reports_comment_reporter_unique
  on public.community_reports(reporter_id, comment_id) where comment_id is not null;

create table if not exists public.community_blocks (
  id uuid primary key default gen_random_uuid(),
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint community_blocks_not_self check (blocker_id <> blocked_id),
  unique (blocker_id, blocked_id)
);

create table if not exists public.community_announcements (
  id uuid primary key default gen_random_uuid(),
  school_id uuid references public.schools(id) on delete cascade,
  sport_id uuid references public.sports(id) on delete set null,
  game_id uuid references public.games(id) on delete set null,
  title text not null check (char_length(btrim(title)) between 3 and 140),
  body text not null check (char_length(btrim(body)) between 8 and 3000),
  published boolean not null default false,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint community_announcements_window_check check (ends_at is null or ends_at > starts_at)
);

create table if not exists public.community_moderation_actions (
  id uuid primary key default gen_random_uuid(),
  moderator_id uuid not null references auth.users(id) on delete restrict,
  content_type text not null check (content_type in ('post', 'comment', 'poll', 'report')),
  content_id uuid not null,
  action text not null check (action in ('approve', 'reject', 'hide', 'restore', 'close', 'review', 'dismiss', 'hide_reported_content')),
  note text check (note is null or char_length(note) <= 500),
  created_at timestamptz not null default now()
);

create index if not exists community_posts_school_created_idx on public.community_posts(school_id, status, created_at desc);
create index if not exists community_posts_game_idx on public.community_posts(game_id, created_at desc) where game_id is not null;
create index if not exists community_comments_post_idx on public.community_comments(post_id, status, created_at);
create index if not exists community_polls_school_idx on public.community_polls(school_id, status, created_at desc);
create index if not exists community_votes_poll_idx on public.community_poll_votes(poll_id, option_id);
create index if not exists community_reports_status_created_idx on public.community_reports(status, created_at);
create index if not exists community_announcements_scope_idx on public.community_announcements(published, school_id, starts_at desc);

alter table public.community_posts enable row level security;
alter table public.community_comments enable row level security;
alter table public.community_polls enable row level security;
alter table public.community_poll_options enable row level security;
alter table public.community_poll_votes enable row level security;
alter table public.community_reactions enable row level security;
alter table public.community_reports enable row level security;
alter table public.community_blocks enable row level security;
alter table public.community_announcements enable row level security;
alter table public.community_moderation_actions enable row level security;

create or replace function public.community_is_moderator()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select public.my_role() in ('owner', 'admin', 'editor', 'moderator');
$$;

create or replace function public.community_blocked_by_me(p_other_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select p_other_user_id is not null and exists (
    select 1 from public.community_blocks b
    where b.blocker_id = auth.uid() and b.blocked_id = p_other_user_id
  );
$$;

create or replace function public.community_blocked_pair(p_other_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select p_other_user_id is not null and auth.uid() is not null and exists (
    select 1 from public.community_blocks b
    where (b.blocker_id = auth.uid() and b.blocked_id = p_other_user_id)
       or (b.blocker_id = p_other_user_id and b.blocked_id = auth.uid())
  );
$$;

create or replace function public.community_game_matches_school(p_game_id uuid, p_school_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.games g
    join public.teams h on h.id = g.home_team_id
    join public.teams a on a.id = g.away_team_id
    where g.id = p_game_id and g.published
      and (h.school_id = p_school_id or a.school_id = p_school_id)
  );
$$;

-- These checks bypass table-level community RLS so members can comment on or
-- vote in public items without gaining direct access to pending submissions.
create or replace function public.community_post_accepts_comment(p_post_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1 from public.community_posts p
    where p.id = p_post_id and p.status = 'published'
      and not public.community_blocked_pair(p.author_id)
  );
$$;

create or replace function public.community_poll_accepts_vote(p_poll_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1 from public.community_polls p
    where p.id = p_poll_id and p.status = 'published'
      and (p.ends_at is null or p.ends_at > pg_catalog.now())
      and not public.community_blocked_pair(p.author_id)
  );
$$;

create or replace function public.guard_community_post()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'INSERT' then
    new.status := 'pending';
    new.created_at := pg_catalog.now();
  end if;
  if new.game_id is not null and not public.community_game_matches_school(new.game_id, new.school_id) then
    raise exception 'The selected game is not a published game for this school';
  end if;
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;
drop trigger if exists community_posts_guard on public.community_posts;
create trigger community_posts_guard before insert or update on public.community_posts
for each row execute function public.guard_community_post();

create or replace function public.guard_community_comment()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'INSERT' then
    new.status := 'pending';
    new.created_at := pg_catalog.now();
  end if;
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;
drop trigger if exists community_comments_guard on public.community_comments;
create trigger community_comments_guard before insert or update on public.community_comments
for each row execute function public.guard_community_comment();

create or replace function public.community_reaction_target_is_public(p_post_id uuid, p_comment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select case
    when p_post_id is not null and p_comment_id is null then exists (
      select 1 from public.community_posts p
      where p.id = p_post_id and p.status = 'published'
        and not public.community_blocked_pair(p.author_id)
    )
    when p_comment_id is not null and p_post_id is null then exists (
      select 1 from public.community_comments c
      join public.community_posts p on p.id = c.post_id and p.status = 'published'
      where c.id = p_comment_id and c.status = 'published'
        and not public.community_blocked_pair(c.author_id)
        and not public.community_blocked_pair(p.author_id)
    )
    else false
  end;
$$;

create policy community_posts_self_insert on public.community_posts for insert to authenticated
with check (
  author_id = auth.uid() and status = 'pending'
  and exists (select 1 from public.schools s where s.id = school_id and s.is_active)
  and (game_id is null or public.community_game_matches_school(game_id, school_id))
);
create policy community_posts_self_or_mod_select on public.community_posts for select to authenticated
using (author_id = auth.uid() or public.community_is_moderator());

create policy community_comments_self_insert on public.community_comments for insert to authenticated
with check (
  author_id = auth.uid() and status = 'pending'
  and public.community_post_accepts_comment(post_id)
);
create policy community_comments_self_or_mod_select on public.community_comments for select to authenticated
using (author_id = auth.uid() or public.community_is_moderator());

create policy community_polls_self_or_mod_select on public.community_polls for select to authenticated
using (author_id = auth.uid() or public.community_is_moderator());
create policy community_poll_options_author_select on public.community_poll_options for select to authenticated
using (
  exists (select 1 from public.community_polls p where p.id = poll_id and (p.author_id = auth.uid() or public.community_is_moderator()))
);

create policy community_poll_votes_own_select on public.community_poll_votes for select to authenticated
using (user_id = auth.uid());
create policy community_poll_votes_own_insert on public.community_poll_votes for insert to authenticated
with check (
  user_id = auth.uid()
  and public.community_poll_accepts_vote(poll_id)
);

create policy community_reactions_own_select on public.community_reactions for select to authenticated
using (user_id = auth.uid());
create policy community_reactions_own_insert on public.community_reactions for insert to authenticated
with check (user_id = auth.uid() and public.community_reaction_target_is_public(post_id, comment_id));
create policy community_reactions_own_delete on public.community_reactions for delete to authenticated
using (user_id = auth.uid());

create policy community_reports_own_select on public.community_reports for select to authenticated
using (reporter_id = auth.uid() or public.community_is_moderator());

create policy community_blocks_own_select on public.community_blocks for select to authenticated
using (blocker_id = auth.uid());

create policy community_announcements_staff_select on public.community_announcements for select to authenticated
using (public.is_staff());
create policy community_announcements_staff_manage on public.community_announcements for all to authenticated
using (public.is_staff()) with check (public.is_staff());

create policy community_moderation_actions_mod_select on public.community_moderation_actions for select to authenticated
using (public.community_is_moderator());

create or replace function public.create_community_poll(
  p_school_id uuid,
  p_game_id uuid,
  p_question text,
  p_options text[],
  p_ends_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  poll_id uuid;
  option_label text;
  option_index integer;
begin
  if auth.uid() is null then
    raise exception 'Sign in to create a poll';
  end if;
  if p_question is null or char_length(btrim(p_question)) not between 5 and 180 then
    raise exception 'Poll questions must be 5 to 180 characters';
  end if;
  if p_options is null or cardinality(p_options) not between 2 and 6 then
    raise exception 'Polls need between two and six options';
  end if;
  if not exists (select 1 from public.schools s where s.id = p_school_id and s.is_active) then
    raise exception 'Choose an active school fan page';
  end if;
  if p_game_id is not null and not public.community_game_matches_school(p_game_id, p_school_id) then
    raise exception 'The selected game is not a published game for this school';
  end if;
  if p_ends_at is not null and p_ends_at <= pg_catalog.now() then
    raise exception 'Poll end time must be in the future';
  end if;
  for option_index in 1..cardinality(p_options) loop
    option_label := btrim(p_options[option_index]);
    if char_length(option_label) not between 1 and 100 then
      raise exception 'Poll options must be 1 to 100 characters';
    end if;
    if exists (
      select 1 from unnest(p_options[1:option_index - 1]) as prior(value)
      where lower(btrim(prior.value)) = lower(option_label)
    ) then
      raise exception 'Poll options must be unique';
    end if;
  end loop;
  insert into public.community_polls (school_id, game_id, author_id, question, status, ends_at)
  values (p_school_id, p_game_id, auth.uid(), btrim(p_question), 'pending', p_ends_at)
  returning id into poll_id;
  for option_index in 1..cardinality(p_options) loop
    insert into public.community_poll_options (poll_id, label, sort_order)
    values (poll_id, btrim(p_options[option_index]), option_index - 1);
  end loop;
  return poll_id;
end;
$$;

create or replace function public.block_community_author(p_content_type text, p_content_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  target_author uuid;
begin
  if auth.uid() is null then raise exception 'Sign in to block a member'; end if;
  if p_content_type = 'post' then
    select author_id into target_author from public.community_posts where id = p_content_id and status = 'published';
  elsif p_content_type = 'comment' then
    select author_id into target_author from public.community_comments where id = p_content_id and status = 'published';
  else
    raise exception 'Unsupported community content type';
  end if;
  if target_author is null then raise exception 'This community post is no longer available'; end if;
  if target_author = auth.uid() then raise exception 'You cannot block your own account'; end if;
  insert into public.community_blocks (blocker_id, blocked_id) values (auth.uid(), target_author)
  on conflict (blocker_id, blocked_id) do nothing;
end;
$$;

create or replace function public.unblock_community_author(p_block_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if auth.uid() is null then raise exception 'Sign in to manage blocked members'; end if;
  delete from public.community_blocks where id = p_block_id and blocker_id = auth.uid();
end;
$$;

create or replace function public.report_community_content(
  p_content_type text,
  p_content_id uuid,
  p_reason text,
  p_details text default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  target_author uuid;
  report_id uuid;
begin
  if auth.uid() is null then raise exception 'Sign in to report community content'; end if;
  if p_reason not in ('bullying', 'harassment', 'personal_information', 'inappropriate', 'spam', 'other') then
    raise exception 'Choose a report reason';
  end if;
  if p_details is not null and char_length(p_details) > 500 then
    raise exception 'Report details must be 500 characters or fewer';
  end if;
  if p_content_type = 'post' then
    select author_id into target_author from public.community_posts where id = p_content_id and status = 'published';
    if target_author is null then raise exception 'This community post is no longer available'; end if;
    if target_author = auth.uid() then raise exception 'You cannot report your own post'; end if;
    insert into public.community_reports (reporter_id, content_type, post_id, reason, details)
    values (auth.uid(), 'post', p_content_id, p_reason, nullif(btrim(p_details), '')) returning id into report_id;
  elsif p_content_type = 'comment' then
    select author_id into target_author from public.community_comments where id = p_content_id and status = 'published';
    if target_author is null then raise exception 'This comment is no longer available'; end if;
    if target_author = auth.uid() then raise exception 'You cannot report your own comment'; end if;
    insert into public.community_reports (reporter_id, content_type, comment_id, reason, details)
    values (auth.uid(), 'comment', p_content_id, p_reason, nullif(btrim(p_details), '')) returning id into report_id;
  else
    raise exception 'Unsupported community content type';
  end if;
  return report_id;
end;
$$;

create or replace function public.moderate_community_item(
  p_content_type text,
  p_content_id uuid,
  p_action text,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  next_status text;
  affected integer;
begin
  if not public.community_is_moderator() then raise exception 'Community moderation access is required' using errcode = '42501'; end if;
  if p_note is not null and char_length(p_note) > 500 then raise exception 'Moderation note must be 500 characters or fewer'; end if;
  if p_action not in ('approve', 'reject', 'hide', 'restore', 'close') then raise exception 'Unsupported moderation action'; end if;
  if p_action = 'approve' or p_action = 'restore' then next_status := 'published';
  elsif p_action = 'reject' then next_status := 'rejected';
  elsif p_action = 'hide' then next_status := 'hidden';
  else next_status := 'closed'; end if;

  if p_content_type = 'post' then
    if p_action = 'close' then raise exception 'Posts cannot be closed'; end if;
    update public.community_posts set status = next_status, updated_at = pg_catalog.now() where id = p_content_id;
  elsif p_content_type = 'comment' then
    if p_action = 'close' then raise exception 'Comments cannot be closed'; end if;
    update public.community_comments set status = next_status, updated_at = pg_catalog.now() where id = p_content_id;
  elsif p_content_type = 'poll' then
    update public.community_polls set status = next_status, updated_at = pg_catalog.now() where id = p_content_id;
  else
    raise exception 'Unsupported moderation content type';
  end if;
  get diagnostics affected = row_count;
  if affected = 0 then raise exception 'Community item not found'; end if;
  insert into public.community_moderation_actions (moderator_id, content_type, content_id, action, note)
  values (auth.uid(), p_content_type, p_content_id, p_action, nullif(btrim(p_note), ''));
end;
$$;

create or replace function public.resolve_community_report(
  p_report_id uuid,
  p_action text,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  report_row public.community_reports%rowtype;
  affected integer;
begin
  if not public.community_is_moderator() then raise exception 'Community moderation access is required' using errcode = '42501'; end if;
  if p_action not in ('review', 'dismiss', 'hide_reported_content') then raise exception 'Unsupported report resolution'; end if;
  if p_note is not null and char_length(p_note) > 500 then raise exception 'Moderation note must be 500 characters or fewer'; end if;
  select * into report_row from public.community_reports where id = p_report_id for update;
  if not found then raise exception 'Report not found'; end if;
  if p_action = 'hide_reported_content' then
    if report_row.content_type = 'post' then
      update public.community_posts set status = 'hidden', updated_at = pg_catalog.now() where id = report_row.post_id;
    else
      update public.community_comments set status = 'hidden', updated_at = pg_catalog.now() where id = report_row.comment_id;
    end if;
    insert into public.community_moderation_actions (moderator_id, content_type, content_id, action, note)
    values (auth.uid(), report_row.content_type, coalesce(report_row.post_id, report_row.comment_id), 'hide', nullif(btrim(p_note), ''));
    update public.community_reports set status = 'reviewed', reviewed_at = pg_catalog.now() where id = p_report_id;
  else
    update public.community_reports
    set status = case when p_action = 'dismiss' then 'dismissed' else 'reviewed' end,
        reviewed_at = pg_catalog.now()
    where id = p_report_id;
  end if;
  get diagnostics affected = row_count;
  if affected = 0 then raise exception 'Report could not be updated'; end if;
  insert into public.community_moderation_actions (moderator_id, content_type, content_id, action, note)
  values (auth.uid(), 'report', p_report_id, p_action, nullif(btrim(p_note), ''));
end;
$$;

create or replace view public.community_public_posts with (security_invoker = false) as
select p.id, p.school_id, p.game_id, p.title, p.body, p.created_at,
  (select count(*)::integer from public.community_reactions r where r.post_id = p.id) as reactions_count,
  (select count(*)::integer from public.community_comments c where c.post_id = p.id and c.status = 'published') as comments_count
from public.community_posts p
where p.status = 'published' and not public.community_blocked_by_me(p.author_id);

create or replace view public.community_my_posts with (security_invoker = false) as
select p.id, p.school_id, p.game_id, p.title, p.body, p.status, p.created_at
from public.community_posts p where p.author_id = auth.uid();

create or replace view public.community_public_comments with (security_invoker = false) as
select c.id, c.post_id, c.body, c.created_at,
  (select count(*)::integer from public.community_reactions r where r.comment_id = c.id) as reactions_count
from public.community_comments c
join public.community_posts p on p.id = c.post_id and p.status = 'published'
where c.status = 'published'
  and not public.community_blocked_by_me(c.author_id)
  and not public.community_blocked_by_me(p.author_id);

create or replace view public.community_my_comments with (security_invoker = false) as
select c.id, c.post_id, c.body, c.status, c.created_at
from public.community_comments c where c.author_id = auth.uid();

create or replace view public.community_public_polls with (security_invoker = false) as
select p.id, p.school_id, p.game_id, p.question, p.status, p.ends_at, p.created_at,
  (select count(*)::integer from public.community_poll_votes v where v.poll_id = p.id) as vote_count
from public.community_polls p
where p.status in ('published', 'closed') and not public.community_blocked_by_me(p.author_id);

create or replace view public.community_my_polls with (security_invoker = false) as
select p.id, p.school_id, p.game_id, p.question, p.status, p.ends_at, p.created_at
from public.community_polls p where p.author_id = auth.uid();

create or replace view public.community_public_poll_options with (security_invoker = false) as
select o.id, o.poll_id, o.label, o.sort_order,
  (select count(*)::integer from public.community_poll_votes v where v.option_id = o.id) as vote_count
from public.community_poll_options o
join public.community_polls p on p.id = o.poll_id and p.status in ('published', 'closed')
where not public.community_blocked_by_me(p.author_id);

create or replace view public.community_my_votes with (security_invoker = false) as
select poll_id, option_id, created_at from public.community_poll_votes where user_id = auth.uid();

create or replace view public.community_my_reactions with (security_invoker = false) as
select post_id, comment_id, reaction_type from public.community_reactions where user_id = auth.uid();

create or replace view public.community_my_blocks with (security_invoker = false) as
select id, blocked_id, created_at from public.community_blocks where blocker_id = auth.uid();

create or replace view public.community_my_reports with (security_invoker = false) as
select id, content_type, reason, status, created_at, reviewed_at
from public.community_reports where reporter_id = auth.uid();

create or replace view public.community_public_announcements with (security_invoker = false) as
select a.id, a.school_id, a.sport_id, a.game_id, a.title, a.body, a.starts_at, a.ends_at, a.created_at
from public.community_announcements a
where a.published and a.starts_at <= pg_catalog.now()
  and (a.ends_at is null or a.ends_at > pg_catalog.now());

create or replace view public.community_moderation_queue with (security_invoker = false) as
select 'post'::text as content_type, p.id as content_id, p.school_id, p.game_id,
  null::uuid as parent_id, p.title, p.body, p.created_at
from public.community_posts p where p.status = 'pending' and public.community_is_moderator()
union all
select 'comment'::text, c.id, p.school_id, p.game_id, c.post_id,
  'Game-day discussion reply'::text, c.body, c.created_at
from public.community_comments c join public.community_posts p on p.id = c.post_id
where c.status = 'pending' and public.community_is_moderator()
union all
select 'poll'::text, p.id, p.school_id, p.game_id,
  null::uuid, p.question, 'Community poll awaiting review'::text, p.created_at
from public.community_polls p where p.status = 'pending' and public.community_is_moderator();

create or replace view public.community_reports_queue with (security_invoker = false) as
select r.id as report_id, r.content_type, r.post_id, r.comment_id, r.reason, r.details,
  r.created_at,
  case when r.content_type = 'post' then p.title else 'Comment' end as target_title,
  case when r.content_type = 'post' then p.body else c.body end as target_body
from public.community_reports r
left join public.community_posts p on p.id = r.post_id
left join public.community_comments c on c.id = r.comment_id
where r.status = 'open' and public.community_is_moderator();

create or replace view public.community_moderation_history with (security_invoker = false) as
select id, content_type, content_id, action, note, created_at
from public.community_moderation_actions
where public.community_is_moderator();

revoke all on public.community_posts, public.community_comments, public.community_polls,
  public.community_poll_options, public.community_poll_votes, public.community_reactions,
  public.community_reports, public.community_blocks, public.community_announcements,
  public.community_moderation_actions from public, anon, authenticated;

grant insert (school_id, game_id, author_id, title, body, status) on public.community_posts to authenticated;
grant select (id, school_id, game_id, title, body, status, created_at, updated_at) on public.community_posts to authenticated;
grant insert (post_id, author_id, body, status) on public.community_comments to authenticated;
grant select (id, post_id, body, status, created_at, updated_at) on public.community_comments to authenticated;
grant select (id, poll_id, label, sort_order, created_at) on public.community_poll_options to authenticated;
grant select (poll_id, option_id, user_id, created_at), insert (poll_id, option_id, user_id)
  on public.community_poll_votes to authenticated;
grant select (id, user_id, post_id, comment_id, reaction_type, created_at),
  insert (user_id, post_id, comment_id, reaction_type), delete on public.community_reactions to authenticated;
grant select on public.community_reports, public.community_blocks, public.community_announcements,
  public.community_moderation_actions to authenticated;
grant insert, update, delete on public.community_announcements to authenticated;

revoke all on public.community_public_posts, public.community_public_comments,
  public.community_public_polls, public.community_public_poll_options,
  public.community_public_announcements, public.community_my_posts,
  public.community_my_comments, public.community_my_polls, public.community_my_votes,
  public.community_my_reactions, public.community_my_blocks, public.community_my_reports,
  public.community_moderation_queue, public.community_reports_queue,
  public.community_moderation_history from public, anon, authenticated;

grant select on public.community_public_posts, public.community_public_comments,
  public.community_public_polls, public.community_public_poll_options,
  public.community_public_announcements to anon, authenticated;
grant select on public.community_my_posts, public.community_my_comments,
  public.community_my_polls, public.community_my_votes, public.community_my_reactions,
  public.community_my_blocks, public.community_my_reports to authenticated;
grant select on public.community_moderation_queue, public.community_reports_queue,
  public.community_moderation_history to authenticated;

grant execute on function public.community_is_moderator() to authenticated;
grant execute on function public.community_blocked_by_me(uuid) to anon, authenticated;
grant execute on function public.community_blocked_pair(uuid) to authenticated;
grant execute on function public.community_game_matches_school(uuid, uuid) to authenticated;
grant execute on function public.community_post_accepts_comment(uuid) to authenticated;
grant execute on function public.community_poll_accepts_vote(uuid) to authenticated;
grant execute on function public.community_reaction_target_is_public(uuid, uuid) to authenticated;
grant execute on function public.create_community_poll(uuid, uuid, text, text[], timestamptz) to authenticated;
grant execute on function public.block_community_author(text, uuid) to authenticated;
grant execute on function public.unblock_community_author(uuid) to authenticated;
grant execute on function public.report_community_content(text, uuid, text, text) to authenticated;
grant execute on function public.moderate_community_item(text, uuid, text, text) to authenticated;
grant execute on function public.resolve_community_report(uuid, text, text) to authenticated;

revoke all on function public.community_is_moderator() from public, anon;
revoke all on function public.community_blocked_by_me(uuid) from public;
revoke all on function public.community_blocked_pair(uuid) from public, anon;
revoke all on function public.community_game_matches_school(uuid, uuid) from public, anon;
revoke all on function public.community_post_accepts_comment(uuid) from public, anon;
revoke all on function public.community_poll_accepts_vote(uuid) from public, anon;
revoke all on function public.community_reaction_target_is_public(uuid, uuid) from public, anon;
revoke all on function public.create_community_poll(uuid, uuid, text, text[], timestamptz) from public, anon;
revoke all on function public.block_community_author(text, uuid) from public, anon;
revoke all on function public.unblock_community_author(uuid) from public, anon;
revoke all on function public.report_community_content(text, uuid, text, text) from public, anon;
revoke all on function public.moderate_community_item(text, uuid, text, text) from public, anon;
revoke all on function public.resolve_community_report(uuid, text, text) from public, anon;

commit;
