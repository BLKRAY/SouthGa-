-- Verify this is the exact email used to create the intended owner account.
-- First verify that the SELECT returns exactly one intended account. Run the following
-- transaction as a trusted database administrator in the Supabase SQL Editor, never in the app.
select id, email, role
from public.profiles
where lower(email) = lower('kreal1274@gmail.com');

begin;

do $$
declare
  intended_owner uuid;
  previous_owner uuid;
  matching_accounts integer;
  profile_role text;
begin
  select count(*) into matching_accounts
  from auth.users
  where lower(email) = lower('kreal1274@gmail.com');
  if matching_accounts <> 1 then
    raise exception 'Expected exactly one matching auth account; no owner changes were made';
  end if;

  select id into intended_owner
  from auth.users
  where lower(email) = lower('kreal1274@gmail.com');

  select role into profile_role
  from public.profiles
  where id = intended_owner
  for update;
  if not found then
    raise exception 'The selected auth account has no profile; no owner changes were made';
  end if;

  select owner_user_id into previous_owner
  from public.owner_control_settings
  where id = 1
  for update;
  if not found then
    raise exception 'Owner control settings are missing; no owner changes were made';
  end if;

  if previous_owner is not null and previous_owner <> intended_owner then
    update public.profiles
    set role = 'reader', updated_at = now()
    where id = previous_owner;
  end if;

  update public.profiles
  set role = 'owner', updated_at = now()
  where id = intended_owner;

  update public.owner_control_settings
  set owner_user_id = intended_owner, updated_at = now()
  where id = 1;
end;
$$;

commit;
