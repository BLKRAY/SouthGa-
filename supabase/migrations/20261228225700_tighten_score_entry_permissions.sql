begin;

-- The score RPC is the only mobile write path for period rows. SECURITY DEFINER
-- functions are not callable by anonymous clients, and the RPC still checks staff role.
drop policy if exists game_period_scores_staff_write on public.game_period_scores;
revoke insert, update, delete, truncate, references, trigger
  on table public.game_period_scores from anon, authenticated;
grant select on table public.game_period_scores to anon, authenticated;

revoke all on function public.save_game_score(uuid, integer, integer, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.save_game_score(uuid, integer, integer, text, text, jsonb)
  to authenticated;

-- The profile bootstrap is invoked only by the auth.users trigger.
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- Anonymous sessions must never be able to write or probe private follow rows.
revoke insert, update, delete on table public.follows, public.favorites from anon;

commit;
