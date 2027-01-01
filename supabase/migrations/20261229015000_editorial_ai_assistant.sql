begin;

create table public.editorial_ai_drafts (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references public.profiles(id) on delete restrict,
  task text not null check (task in ('headline', 'recap', 'schedule_organization', 'statistical_analysis', 'article_ideas', 'newsletter', 'ranking_suggestions')),
  source_material text not null check (char_length(btrim(source_material)) between 10 and 8000),
  generated_content text not null check (char_length(btrim(generated_content)) between 1 and 16000),
  status text not null default 'pending_review' check (status in ('pending_review', 'approved', 'rejected')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  article_id uuid,
  article_slug text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint editorial_ai_drafts_review_state_check check (
    (status = 'pending_review' and reviewed_by is null and reviewed_at is null)
    or (status in ('approved', 'rejected') and reviewed_at is not null)
  ),
  constraint editorial_ai_drafts_article_link_check check (article_id is null or article_slug is not null)
);

create index editorial_ai_drafts_created_at_idx on public.editorial_ai_drafts(created_at desc);
create index editorial_ai_drafts_status_idx on public.editorial_ai_drafts(status, created_at desc);

create table public.editorial_ai_rate_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_started_at timestamptz not null,
  request_count integer not null check (request_count >= 0)
);
alter table public.editorial_ai_rate_limits enable row level security;
revoke all on public.editorial_ai_rate_limits from public, anon, authenticated;

alter table public.articles
  add column generated_ai_draft_id uuid references public.editorial_ai_drafts(id) on delete restrict;
create index articles_generated_ai_draft_id_idx on public.articles(generated_ai_draft_id) where generated_ai_draft_id is not null;
alter table public.editorial_ai_drafts
  add constraint editorial_ai_drafts_article_id_fkey foreign key (article_id) references public.articles(id) on delete set null;

alter table public.editorial_ai_drafts enable row level security;
revoke all on public.editorial_ai_drafts from anon, authenticated;
grant select on public.editorial_ai_drafts to authenticated;
create policy editorial_ai_drafts_staff_read on public.editorial_ai_drafts
  for select to authenticated using (public.is_staff());

create or replace function public.consume_editorial_ai_request(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_count integer;
  v_now timestamptz := pg_catalog.now();
begin
  if p_user_id is null or not exists (
    select 1 from public.profiles p
    where p.id = p_user_id and p.role in ('owner', 'admin', 'editor')
  ) then
    raise exception 'Editorial staff access required' using errcode = '42501';
  end if;

  insert into public.editorial_ai_rate_limits(user_id, window_started_at, request_count)
  values (p_user_id, v_now, 1)
  on conflict (user_id) do update
  set window_started_at = case
        when public.editorial_ai_rate_limits.window_started_at <= v_now - interval '1 hour' then v_now
        else public.editorial_ai_rate_limits.window_started_at
      end,
      request_count = case
        when public.editorial_ai_rate_limits.window_started_at <= v_now - interval '1 hour' then 1
        else public.editorial_ai_rate_limits.request_count + 1
      end
  returning request_count into v_count;

  return v_count <= 10;
end;
$$;
revoke all on function public.consume_editorial_ai_request(uuid) from public, anon, authenticated;
grant execute on function public.consume_editorial_ai_request(uuid) to service_role;

create or replace function public.review_editorial_ai_draft(p_draft_id uuid, p_decision text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if auth.uid() is null or public.my_role() not in ('owner', 'admin', 'editor') then
    raise exception 'Only authorized editorial staff can review AI drafts' using errcode = '42501';
  end if;
  if p_decision not in ('approved', 'rejected') then
    raise exception 'Choose approved or rejected';
  end if;

  update public.editorial_ai_drafts
  set status = p_decision,
      reviewed_by = auth.uid(),
      reviewed_at = pg_catalog.now(),
      updated_at = pg_catalog.now()
  where id = p_draft_id and status = 'pending_review';
  if not found then
    raise exception 'This AI draft is no longer waiting for review';
  end if;
end;
$$;
revoke all on function public.review_editorial_ai_draft(uuid, text) from public, anon;
grant execute on function public.review_editorial_ai_draft(uuid, text) to authenticated;

create or replace function public.guard_ai_generated_article_review()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_ai_status text;
begin
  if tg_op = 'UPDATE'
     and old.generated_ai_draft_id is not null
     and new.generated_ai_draft_id is distinct from old.generated_ai_draft_id then
    raise exception 'The AI draft source link cannot be removed or changed';
  end if;

  if new.generated_ai_draft_id is not null then
    select d.status into v_ai_status
    from public.editorial_ai_drafts d
    where d.id = new.generated_ai_draft_id;
    if v_ai_status is distinct from 'approved' then
      raise exception 'A human editor must approve an AI draft before newsroom use';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.guard_ai_generated_article_review() from public, anon, authenticated;
create trigger articles_guard_ai_generated_review
  before insert or update of generated_ai_draft_id, status on public.articles
  for each row execute function public.guard_ai_generated_article_review();

create or replace function public.create_article_draft_from_ai(p_draft_id uuid, p_title text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_draft public.editorial_ai_drafts%rowtype;
  v_title text;
  v_slug text;
  v_author_name text;
  v_article_id uuid;
begin
  if auth.uid() is null or public.my_role() not in ('owner', 'admin', 'editor') then
    raise exception 'Only authorized editorial staff can use AI drafts in the newsroom' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_title, ''))) not between 1 and 140 then
    raise exception 'The newsroom headline must be between 1 and 140 characters';
  end if;

  select * into v_draft from public.editorial_ai_drafts where id = p_draft_id for update;
  if not found or v_draft.status <> 'approved' or v_draft.reviewed_by is null then
    raise exception 'A human editor must approve this AI draft before newsroom use';
  end if;
  if v_draft.article_id is not null then
    return jsonb_build_object('article_id', v_draft.article_id, 'article_slug', v_draft.article_slug);
  end if;

  v_title := btrim(p_title);
  v_slug := lower(regexp_replace(v_title, '[^a-zA-Z0-9]+', '-', 'g'));
  v_slug := trim(both '-' from v_slug);
  if v_slug = '' then v_slug := 'editorial-draft'; end if;
  v_slug := left(v_slug, 100) || '-' || left(replace(gen_random_uuid()::text, '-', ''), 8);
  select p.display_name into v_author_name from public.profiles p where p.id = auth.uid();

  insert into public.articles (
    title, slug, excerpt, body, cover_url, category, status, published_at,
    author_id, author_name, is_featured, is_breaking, generated_ai_draft_id
  ) values (
    v_title, v_slug, null, v_draft.generated_content, null,
    case when v_draft.task = 'recap' then 'recap' else 'news' end,
    'draft', null, auth.uid(), v_author_name, false, false, v_draft.id
  ) returning id into v_article_id;

  update public.editorial_ai_drafts
  set article_id = v_article_id, article_slug = v_slug, updated_at = pg_catalog.now()
  where id = v_draft.id;

  return jsonb_build_object('article_id', v_article_id, 'article_slug', v_slug);
end;
$$;
revoke all on function public.create_article_draft_from_ai(uuid, text) from public, anon;
grant execute on function public.create_article_draft_from_ai(uuid, text) to authenticated;

commit;
