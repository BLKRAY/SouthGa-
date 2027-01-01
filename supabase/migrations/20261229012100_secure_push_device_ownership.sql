begin;

create or replace function public.register_push_device(p_expo_push_token text, p_platform text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if auth.uid() is null then raise exception 'Sign in to register push notifications' using errcode = '42501'; end if;
  if p_platform not in ('ios', 'android') then raise exception 'Unsupported push device platform'; end if;
  if p_expo_push_token is null or char_length(p_expo_push_token) not between 20 and 255
    or position(' ' in p_expo_push_token) > 0
    or not (
      (left(p_expo_push_token, 14) = 'ExpoPushToken[' or left(p_expo_push_token, 18) = 'ExponentPushToken[')
      and right(p_expo_push_token, 1) = ']'
    ) then
    raise exception 'The Expo push token is invalid';
  end if;
  insert into public.push_devices (user_id, expo_push_token, platform, enabled, registered_at, last_seen_at)
  values (auth.uid(), p_expo_push_token, p_platform, true, now(), now())
  on conflict (expo_push_token) do update set
    platform = excluded.platform, enabled = true, last_seen_at = now()
  where public.push_devices.user_id = auth.uid();
  if not found then raise exception 'This push token is registered to another account' using errcode = '42501'; end if;
  insert into public.notification_preferences (user_id, push_enabled)
  values (auth.uid(), true)
  on conflict (user_id) do update set push_enabled = true, updated_at = now();
end;
$$;

create or replace function public.unregister_push_device(p_expo_push_token text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if auth.uid() is null then raise exception 'Sign in to unregister this push device' using errcode = '42501'; end if;
  delete from public.push_devices where user_id = auth.uid() and expo_push_token = p_expo_push_token;
end;
$$;

create or replace function public.unregister_push_devices()
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if auth.uid() is null then raise exception 'Sign in to unregister push devices' using errcode = '42501'; end if;
  delete from public.push_devices where user_id = auth.uid();
end;
$$;

revoke all on function public.register_push_device(text, text) from public, anon;
revoke all on function public.unregister_push_device(text) from public, anon;
revoke all on function public.unregister_push_devices() from public, anon;
grant execute on function public.register_push_device(text, text) to authenticated;
grant execute on function public.unregister_push_device(text) to authenticated;
grant execute on function public.unregister_push_devices() to authenticated;

commit;
