begin;

-- The existing articles_status_idx already covers (status, published_at DESC).
drop index if exists public.articles_status_published_at_idx;

commit;
