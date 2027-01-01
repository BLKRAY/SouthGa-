begin;

create table if not exists public.hype_studio_designs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete restrict,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  category text not null check (category in ('game_day', 'final_score', 'athlete', 'matchup', 'championship', 'schedule')),
  collection text not null default 'Unfiled' check (char_length(btrim(collection)) between 1 and 80),
  artwork jsonb not null check (jsonb_typeof(artwork) = 'object'),
  status text not null default 'draft' check (status in ('draft', 'approved')),
  is_public boolean not null default false,
  published_at timestamptz,
  private_asset_path text,
  public_asset_path text,
  public_graphic_id uuid references public.graphics(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint hype_studio_publication_requires_asset check (
    not is_public or (
      status = 'approved' and published_at is not null
      and private_asset_path is not null and public_asset_path is not null
    )
  )
);

create index if not exists hype_studio_designs_owner_updated_idx
  on public.hype_studio_designs(owner_id, updated_at desc);
create index if not exists hype_studio_designs_owner_collection_idx
  on public.hype_studio_designs(owner_id, collection);

alter table public.hype_studio_designs enable row level security;
revoke all on public.hype_studio_designs from public, anon, authenticated;
grant select, insert, update, delete on public.hype_studio_designs to authenticated;
drop policy if exists hype_studio_designs_owner_all on public.hype_studio_designs;
create policy hype_studio_designs_owner_all on public.hype_studio_designs for all to authenticated
  using (public.is_owner() and owner_id = auth.uid())
  with check (public.is_owner() and owner_id = auth.uid());

create or replace function public.guard_hype_studio_design()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.is_owner() then
    raise exception 'Only the designated owner can manage Hype Studio designs' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' then
    if new.owner_id is distinct from auth.uid() then
      raise exception 'Hype Studio designs must belong to the signed-in owner' using errcode = '42501';
    end if;
    return new;
  end if;
  if tg_op = 'UPDATE' and new.owner_id is distinct from old.owner_id then
    raise exception 'The design owner cannot be changed' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function public.guard_hype_studio_design() from public, anon, authenticated;
drop trigger if exists hype_studio_design_owner_guard on public.hype_studio_designs;
create trigger hype_studio_design_owner_guard
  before insert or update or delete on public.hype_studio_designs
  for each row execute function public.guard_hype_studio_design();

create or replace function public.audit_hype_studio_design()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  design_id text;
  design_title text;
  action_name text;
begin
  if tg_op = 'DELETE' then
    design_id := old.id::text;
    design_title := old.title;
    action_name := 'hype_design_deleted';
  else
    design_id := new.id::text;
    design_title := new.title;
    action_name := case when tg_op = 'INSERT' then 'hype_design_created' else 'hype_design_updated' end;
  end if;
  perform public.owner_record_action(action_name, 'hype_studio_designs', design_id, jsonb_build_object('title', design_title, 'operation', tg_op));
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function public.audit_hype_studio_design() from public, anon, authenticated;
drop trigger if exists audit_hype_studio_designs on public.hype_studio_designs;
create trigger audit_hype_studio_designs
  after insert or update or delete on public.hype_studio_designs
  for each row execute function public.audit_hype_studio_design();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hype-studio-private', 'hype-studio-private', false, 15728640, array['image/png']::text[])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hype-studio-public', 'hype-studio-public', true, 15728640, array['image/png']::text[])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists hype_studio_private_owner_read on storage.objects;
create policy hype_studio_private_owner_read on storage.objects for select to authenticated
  using (bucket_id = 'hype-studio-private' and public.is_owner());
drop policy if exists hype_studio_private_owner_insert on storage.objects;
create policy hype_studio_private_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'hype-studio-private' and public.is_owner());
drop policy if exists hype_studio_private_owner_update on storage.objects;
create policy hype_studio_private_owner_update on storage.objects for update to authenticated
  using (bucket_id = 'hype-studio-private' and public.is_owner())
  with check (bucket_id = 'hype-studio-private' and public.is_owner());
drop policy if exists hype_studio_private_owner_delete on storage.objects;
create policy hype_studio_private_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'hype-studio-private' and public.is_owner());

drop policy if exists hype_studio_public_read on storage.objects;
create policy hype_studio_public_read on storage.objects for select to anon, authenticated
  using (bucket_id = 'hype-studio-public');
drop policy if exists hype_studio_public_owner_insert on storage.objects;
create policy hype_studio_public_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'hype-studio-public' and public.is_owner());
drop policy if exists hype_studio_public_owner_update on storage.objects;
create policy hype_studio_public_owner_update on storage.objects for update to authenticated
  using (bucket_id = 'hype-studio-public' and public.is_owner())
  with check (bucket_id = 'hype-studio-public' and public.is_owner());
drop policy if exists hype_studio_public_owner_delete on storage.objects;
create policy hype_studio_public_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'hype-studio-public' and public.is_owner());

commit;
