begin;

-- Owner sponsor management writes through the sponsors_owner_manage RLS
-- policy; the table-level write grants for authenticated roles were missing.
grant select, insert, update, delete on public.sponsors to authenticated;

commit;
