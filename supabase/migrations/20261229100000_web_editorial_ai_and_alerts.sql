begin;

-- Editorial voice presets: private, reusable direction snippets for authorized editors.
create table if not exists public.editorial_voice_presets (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  direction text not null check (char_length(btrim(direction)) between 1 and 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (created_by, name)
);

alter table public.editorial_voice_presets enable row level security;
revoke all on public.editorial_voice_presets from public, anon, authenticated;
grant select, insert, update, delete on public.editorial_voice_presets to authenticated;

drop policy if exists editorial_voice_presets_own_staff on public.editorial_voice_presets;
create policy editorial_voice_presets_own_staff on public.editorial_voice_presets
  for all to authenticated
  using (created_by = auth.uid() and public.is_staff())
  with check (created_by = auth.uid() and public.is_staff());

-- Source links stay attached privately to the AI draft and are copied with it into the newsroom draft.
alter table public.editorial_ai_drafts
  add column if not exists source_links jsonb not null default '[]'::jsonb;
alter table public.articles
  add column if not exists ai_source_links jsonb not null default '[]'::jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.editorial_ai_drafts'::regclass
      and conname = 'editorial_ai_drafts_source_links_array'
  ) then
    alter table public.editorial_ai_drafts
      add constraint editorial_ai_drafts_source_links_array
      check (jsonb_typeof(source_links) = 'array');
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.articles'::regclass
      and conname = 'articles_ai_source_links_array'
  ) then
    alter table public.articles
      add constraint articles_ai_source_links_array
      check (jsonb_typeof(ai_source_links) = 'array');
  end if;
end;
$$;

create or replace function public.set_editorial_ai_draft_sources(p_draft_id uuid, p_links jsonb)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_item jsonb;
  v_label text;
  v_url text;
begin
  if auth.uid() is null or public.my_role() not in ('owner', 'admin', 'editor') then
    raise exception 'Only authorized editorial staff can attach source links' using errcode = '42501';
  end if;
  if p_links is null or jsonb_typeof(p_links) <> 'array' then
    raise exception 'Source links must be a list';
  end if;
  if jsonb_array_length(p_links) > 12 then
    raise exception 'Attach no more than 12 source links to a draft';
  end if;

  for v_item in select value from jsonb_array_elements(p_links) loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'Each source link needs a label and an HTTPS URL';
    end if;
    v_label := btrim(coalesce(v_item->>'label', ''));
    v_url := btrim(coalesce(v_item->>'url', ''));
    if char_length(v_label) not between 1 and 100 then
      raise exception 'Each source link needs a short label of 1 to 100 characters';
    end if;
    if char_length(v_url) > 2000 or v_url !~* '^https://[^[:space:]]+$' then
      raise exception 'Source links must use HTTPS URLs';
    end if;
  end loop;

  update public.editorial_ai_drafts
  set source_links = p_links, updated_at = pg_catalog.now()
  where id = p_draft_id and status = 'pending_review';
  if not found then
    raise exception 'Source links can only be changed while a draft is waiting for review';
  end if;
end;
$$;
revoke all on function public.set_editorial_ai_draft_sources(uuid, jsonb) from public, anon;
grant execute on function public.set_editorial_ai_draft_sources(uuid, jsonb) to authenticated;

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
    author_id, author_name, is_featured, is_breaking, generated_ai_draft_id, ai_source_links
  ) values (
    v_title, v_slug, null, v_draft.generated_content, null,
    case when v_draft.task = 'recap' then 'recap' else 'news' end,
    'draft', null, auth.uid(), v_author_name, false, false, v_draft.id, v_draft.source_links
  ) returning id into v_article_id;

  update public.editorial_ai_drafts
  set article_id = v_article_id, article_slug = v_slug, updated_at = pg_catalog.now()
  where id = v_draft.id;

  return jsonb_build_object('article_id', v_article_id, 'article_slug', v_slug);
end;
$$;
revoke all on function public.create_article_draft_from_ai(uuid, text) from public, anon;
grant execute on function public.create_article_draft_from_ai(uuid, text) to authenticated;

-- Usage logging never stores provider keys or prompt text.
create table if not exists public.editorial_ai_usage_log (
  id bigint generated by default as identity primary key,
  user_id uuid references public.profiles(id) on delete set null,
  task text not null check (task in ('headline', 'recap', 'schedule_organization', 'statistical_analysis', 'article_ideas', 'newsletter', 'ranking_suggestions', 'status')),
  provider text not null check (char_length(provider) between 1 and 200),
  model text not null check (char_length(model) between 1 and 200),
  outcome text not null check (outcome in ('success', 'provider_unreachable', 'provider_rejected', 'invalid_response', 'config_error', 'rate_limited')),
  prompt_tokens integer not null default 0 check (prompt_tokens >= 0),
  completion_tokens integer not null default 0 check (completion_tokens >= 0),
  total_tokens integer not null default 0 check (total_tokens >= 0),
  request_at timestamptz not null default now()
);

create index if not exists editorial_ai_usage_request_at_idx on public.editorial_ai_usage_log(request_at desc);
create index if not exists editorial_ai_usage_user_idx on public.editorial_ai_usage_log(user_id, request_at desc);
create index if not exists editorial_ai_usage_task_idx on public.editorial_ai_usage_log(task, request_at desc);

alter table public.editorial_ai_usage_log enable row level security;
revoke all on public.editorial_ai_usage_log from public, anon, authenticated;
grant select on public.editorial_ai_usage_log to authenticated;

drop policy if exists editorial_ai_usage_owner_read on public.editorial_ai_usage_log;
create policy editorial_ai_usage_owner_read on public.editorial_ai_usage_log
  for select to authenticated using (public.is_owner());

-- Browser alert registration is explicit and scoped to the signed-in member.
create table if not exists public.browser_alert_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  device_key text not null check (char_length(device_key) between 16 and 128),
  user_agent text check (user_agent is null or char_length(user_agent) <= 500),
  enabled boolean not null default true,
  registered_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (user_id, device_key)
);
create index if not exists browser_alert_devices_user_enabled_idx
  on public.browser_alert_devices(user_id) where enabled;

alter table public.browser_alert_devices enable row level security;
revoke all on public.browser_alert_devices from public, anon, authenticated;

create or replace function public.register_browser_alert_device(p_device_key text, p_user_agent text default null)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if auth.uid() is null then raise exception 'Sign in to register browser alerts' using errcode = '42501'; end if;
  if p_device_key is null or p_device_key !~ '^[A-Za-z0-9._:-]{16,128}$' then
    raise exception 'The browser alert device key is invalid';
  end if;
  insert into public.browser_alert_devices (user_id, device_key, user_agent, enabled, registered_at, last_seen_at)
  values (auth.uid(), p_device_key, left(nullif(btrim(coalesce(p_user_agent, '')), ''), 500), true, now(), now())
  on conflict (user_id, device_key) do update set
    user_agent = excluded.user_agent,
    enabled = true,
    last_seen_at = now();
end;
$$;

create or replace function public.unregister_browser_alert_device(p_device_key text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if auth.uid() is null then raise exception 'Sign in to manage browser alerts' using errcode = '42501'; end if;
  update public.browser_alert_devices set enabled = false, last_seen_at = now()
  where user_id = auth.uid() and device_key = p_device_key;
end;
$$;

create or replace function public.unregister_browser_alert_devices()
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if auth.uid() is null then raise exception 'Sign in to manage browser alerts' using errcode = '42501'; end if;
  update public.browser_alert_devices set enabled = false, last_seen_at = now()
  where user_id = auth.uid();
end;
$$;

revoke all on function public.register_browser_alert_device(text, text) from public, anon;
revoke all on function public.unregister_browser_alert_device(text) from public, anon;
revoke all on function public.unregister_browser_alert_devices() from public, anon;
grant execute on function public.register_browser_alert_device(text, text) to authenticated;
grant execute on function public.unregister_browser_alert_device(text) to authenticated;
grant execute on function public.unregister_browser_alert_devices() to authenticated;

commit;
