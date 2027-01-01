begin;

-- Source citations stay private in editorial_ai_drafts.source_links. The article keeps
-- generated_ai_draft_id, so authorized staff keep the citation trail without exposing
-- draft citations through public article columns.
alter table public.articles drop column if exists ai_source_links;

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
