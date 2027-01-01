begin;

-- Keep invoker views safe by evaluating private-author checks inside narrowly
-- scoped helpers instead of granting SELECT on author_id to API roles.
create or replace function public.community_public_post_visible(p_post_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.community_posts p
    where p.id = p_post_id
      and p.status = 'published'
      and not exists (
        select 1 from public.community_blocks b
        where b.blocker_id = auth.uid() and b.blocked_id = p.author_id
      )
  );
$$;

create or replace function public.community_public_comment_visible(p_comment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.community_comments c
    join public.community_posts p on p.id = c.post_id
    where c.id = p_comment_id
      and c.status = 'published'
      and p.status = 'published'
      and not exists (
        select 1 from public.community_blocks b
        where b.blocker_id = auth.uid() and b.blocked_id = c.author_id
      )
      and not exists (
        select 1 from public.community_blocks b
        where b.blocker_id = auth.uid() and b.blocked_id = p.author_id
      )
  );
$$;

create or replace function public.community_public_poll_visible(p_poll_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.community_polls p
    where p.id = p_poll_id
      and p.status in ('published', 'closed')
      and not exists (
        select 1 from public.community_blocks b
        where b.blocker_id = auth.uid() and b.blocked_id = p.author_id
      )
  );
$$;

create or replace function public.community_submission_is_mine(p_content_type text, p_content_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select case p_content_type
    when 'post' then exists (
      select 1 from public.community_posts p
      where p.id = p_content_id and p.author_id = auth.uid()
    )
    when 'comment' then exists (
      select 1 from public.community_comments c
      where c.id = p_content_id and c.author_id = auth.uid()
    )
    when 'poll' then exists (
      select 1 from public.community_polls p
      where p.id = p_content_id and p.author_id = auth.uid()
    )
    else false
  end;
$$;

create or replace function public.community_submission_is_mine_or_moderator(p_content_type text, p_content_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select public.community_submission_is_mine(p_content_type, p_content_id)
      or public.community_is_moderator();
$$;

revoke all on function public.community_public_post_visible(uuid) from public, anon, authenticated;
revoke all on function public.community_public_comment_visible(uuid) from public, anon, authenticated;
revoke all on function public.community_public_poll_visible(uuid) from public, anon, authenticated;
revoke all on function public.community_submission_is_mine(text, uuid) from public, anon, authenticated;
revoke all on function public.community_submission_is_mine_or_moderator(text, uuid) from public, anon, authenticated;
grant execute on function public.community_public_post_visible(uuid) to anon, authenticated;
grant execute on function public.community_public_comment_visible(uuid) to anon, authenticated;
grant execute on function public.community_public_poll_visible(uuid) to anon, authenticated;
grant execute on function public.community_submission_is_mine(text, uuid) to authenticated;
grant execute on function public.community_submission_is_mine_or_moderator(text, uuid) to authenticated;

drop policy if exists community_posts_public_select on public.community_posts;
create policy community_posts_public_select on public.community_posts for select to anon, authenticated
using (status = 'published' and public.community_public_post_visible(id));

drop policy if exists community_posts_self_or_mod_select on public.community_posts;
create policy community_posts_self_or_mod_select on public.community_posts for select to authenticated
using (public.community_submission_is_mine_or_moderator('post', id));

drop policy if exists community_comments_public_select on public.community_comments;
create policy community_comments_public_select on public.community_comments for select to anon, authenticated
using (status = 'published' and public.community_public_comment_visible(id));

drop policy if exists community_comments_self_or_mod_select on public.community_comments;
create policy community_comments_self_or_mod_select on public.community_comments for select to authenticated
using (public.community_submission_is_mine_or_moderator('comment', id));

drop policy if exists community_polls_public_select on public.community_polls;
create policy community_polls_public_select on public.community_polls for select to anon, authenticated
using (status in ('published', 'closed') and public.community_public_poll_visible(id));

drop policy if exists community_polls_self_or_mod_select on public.community_polls;
create policy community_polls_self_or_mod_select on public.community_polls for select to authenticated
using (public.community_submission_is_mine_or_moderator('poll', id));

drop policy if exists community_poll_options_public_select on public.community_poll_options;
create policy community_poll_options_public_select on public.community_poll_options for select to anon, authenticated
using (public.community_public_poll_visible(poll_id));

drop policy if exists community_poll_options_author_select on public.community_poll_options;
create policy community_poll_options_author_select on public.community_poll_options for select to authenticated
using (public.community_submission_is_mine_or_moderator('poll', poll_id));

-- These personal views must not reference author_id directly under an invoker role.
create or replace view public.community_my_posts with (security_invoker = true) as
select p.id, p.school_id, p.game_id, p.title, p.body, p.status, p.created_at
from public.community_posts p
where public.community_submission_is_mine('post', p.id);

create or replace view public.community_my_comments with (security_invoker = true) as
select c.id, c.post_id, c.body, c.status, c.created_at
from public.community_comments c
where public.community_submission_is_mine('comment', c.id);

create or replace view public.community_my_polls with (security_invoker = true) as
select p.id, p.school_id, p.game_id, p.question, p.status, p.ends_at, p.created_at
from public.community_polls p
where public.community_submission_is_mine('poll', p.id);

commit;
