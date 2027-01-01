begin;

-- Public community projections should obey the caller's table grants and RLS.
-- These predicates let members see approved content without exposing pending rows.
create or replace function public.community_blocked_by_me(p_other_user_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = pg_catalog, public
as $$
  select p_other_user_id is not null and exists (
    select 1 from public.community_blocks b
    where b.blocker_id = auth.uid() and b.blocked_id = p_other_user_id
  );
$$;

grant select (blocker_id, blocked_id) on public.community_blocks to anon, authenticated;

drop policy if exists community_posts_public_select on public.community_posts;
create policy community_posts_public_select on public.community_posts for select to anon, authenticated
using (status = 'published' and not public.community_blocked_by_me(author_id));

drop policy if exists community_comments_public_select on public.community_comments;
create policy community_comments_public_select on public.community_comments for select to anon, authenticated
using (
  status = 'published'
  and not public.community_blocked_by_me(author_id)
  and exists (
    select 1 from public.community_posts p
    where p.id = post_id and p.status = 'published'
      and not public.community_blocked_by_me(p.author_id)
  )
);

drop policy if exists community_polls_public_select on public.community_polls;
create policy community_polls_public_select on public.community_polls for select to anon, authenticated
using (
  status in ('published', 'closed')
  and not public.community_blocked_by_me(author_id)
);

drop policy if exists community_poll_options_public_select on public.community_poll_options;
create policy community_poll_options_public_select on public.community_poll_options for select to anon, authenticated
using (
  exists (
    select 1 from public.community_polls p
    where p.id = poll_id and p.status in ('published', 'closed')
      and not public.community_blocked_by_me(p.author_id)
  )
);

drop policy if exists community_announcements_public_select on public.community_announcements;
create policy community_announcements_public_select on public.community_announcements for select to anon, authenticated
using (
  published and starts_at <= pg_catalog.now()
  and (ends_at is null or ends_at > pg_catalog.now())
);

-- Aggregate-only SECURITY DEFINER helpers keep individual reaction and vote rows private.
create or replace function public.community_public_reaction_count(p_post_id uuid, p_comment_id uuid)
returns integer
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select case
    when p_post_id is not null and p_comment_id is null then (
      select count(*)::integer
      from public.community_reactions r
      join public.community_posts p on p.id = r.post_id and p.status = 'published'
      where r.post_id = p_post_id and r.comment_id is null
        and not public.community_blocked_by_me(p.author_id)
    )
    when p_comment_id is not null and p_post_id is null then (
      select count(*)::integer
      from public.community_reactions r
      join public.community_comments c on c.id = r.comment_id and c.status = 'published'
      join public.community_posts p on p.id = c.post_id and p.status = 'published'
      where r.comment_id = p_comment_id and r.post_id is null
        and not public.community_blocked_by_me(c.author_id)
        and not public.community_blocked_by_me(p.author_id)
    )
    else 0
  end;
$$;

create or replace function public.community_public_poll_vote_count(p_poll_id uuid, p_option_id uuid default null)
returns integer
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select count(v.user_id)::integer
  from public.community_poll_votes v
  join public.community_polls p on p.id = v.poll_id
  where p.id = p_poll_id and p.status in ('published', 'closed')
    and (p_option_id is null or v.option_id = p_option_id)
    and not public.community_blocked_by_me(p.author_id);
$$;

grant execute on function public.community_public_reaction_count(uuid, uuid) to anon, authenticated;
grant execute on function public.community_public_poll_vote_count(uuid, uuid) to anon, authenticated;
revoke all on function public.community_public_reaction_count(uuid, uuid) from public;
revoke all on function public.community_public_poll_vote_count(uuid, uuid) from public;

-- Public views contain no author IDs, vote identities, emails, or profile fields.
create or replace view public.community_public_posts with (security_invoker = true) as
select p.id, p.school_id, p.game_id, p.title, p.body, p.created_at,
  public.community_public_reaction_count(p.id, null) as reactions_count,
  (select count(*)::integer from public.community_comments c
   where c.post_id = p.id and c.status = 'published') as comments_count
from public.community_posts p
where p.status = 'published';

create or replace view public.community_my_posts with (security_invoker = true) as
select p.id, p.school_id, p.game_id, p.title, p.body, p.status, p.created_at
from public.community_posts p;

create or replace view public.community_public_comments with (security_invoker = true) as
select c.id, c.post_id, c.body, c.created_at,
  public.community_public_reaction_count(null, c.id) as reactions_count
from public.community_comments c
join public.community_posts p on p.id = c.post_id and p.status = 'published'
where c.status = 'published';

create or replace view public.community_my_comments with (security_invoker = true) as
select c.id, c.post_id, c.body, c.status, c.created_at
from public.community_comments c;

create or replace view public.community_public_polls with (security_invoker = true) as
select p.id, p.school_id, p.game_id, p.question, p.status, p.ends_at, p.created_at,
  public.community_public_poll_vote_count(p.id, null) as vote_count
from public.community_polls p
where p.status in ('published', 'closed');

create or replace view public.community_my_polls with (security_invoker = true) as
select p.id, p.school_id, p.game_id, p.question, p.status, p.ends_at, p.created_at
from public.community_polls p;

create or replace view public.community_public_poll_options with (security_invoker = true) as
select o.id, o.poll_id, o.label, o.sort_order,
  public.community_public_poll_vote_count(o.poll_id, o.id) as vote_count
from public.community_poll_options o
join public.community_polls p on p.id = o.poll_id and p.status in ('published', 'closed');

create or replace view public.community_my_votes with (security_invoker = true) as
select poll_id, option_id, created_at from public.community_poll_votes;

create or replace view public.community_my_reactions with (security_invoker = true) as
select post_id, comment_id, reaction_type from public.community_reactions;

create or replace view public.community_my_blocks with (security_invoker = true) as
select id, blocked_id, created_at from public.community_blocks;

create or replace view public.community_my_reports with (security_invoker = true) as
select id, content_type, reason, status, created_at, reviewed_at
from public.community_reports;

create or replace view public.community_public_announcements with (security_invoker = true) as
select a.id, a.school_id, a.sport_id, a.game_id, a.title, a.body, a.starts_at, a.ends_at, a.created_at
from public.community_announcements a
where a.published and a.starts_at <= pg_catalog.now()
  and (a.ends_at is null or a.ends_at > pg_catalog.now());

create or replace view public.community_moderation_queue with (security_invoker = true) as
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

create or replace view public.community_reports_queue with (security_invoker = true) as
select r.id as report_id, r.content_type, r.post_id, r.comment_id, r.reason, r.details,
  r.created_at,
  case when r.content_type = 'post' then p.title else 'Comment' end as target_title,
  case when r.content_type = 'post' then p.body else c.body end as target_body
from public.community_reports r
left join public.community_posts p on p.id = r.post_id
left join public.community_comments c on c.id = r.comment_id
where r.status = 'open' and public.community_is_moderator();

create or replace view public.community_moderation_history with (security_invoker = true) as
select id, content_type, content_id, action, note, created_at
from public.community_moderation_actions
where public.community_is_moderator();

alter view public.published_championships set (security_invoker = true);
alter view public.published_brackets set (security_invoker = true);

-- Grant only the columns required by projections and moderation screens.
grant select (id, school_id, game_id, title, body, status, created_at) on public.community_posts to anon;
grant select (id, post_id, body, status, created_at) on public.community_comments to anon;
grant select (id, school_id, game_id, question, status, ends_at, created_at)
  on public.community_polls to anon, authenticated;
grant select (id, poll_id, label, sort_order, created_at)
  on public.community_poll_options to anon;
grant select (id, school_id, sport_id, game_id, title, body, published, starts_at, ends_at, created_at)
  on public.community_announcements to anon;
revoke select on public.community_announcements from authenticated;
grant select (id, school_id, sport_id, game_id, title, body, published, starts_at, ends_at, created_at)
  on public.community_announcements to authenticated;

commit;
