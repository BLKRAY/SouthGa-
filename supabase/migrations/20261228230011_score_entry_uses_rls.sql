begin;

-- Keep score writes invoker-scoped: the same role policies used by direct table
-- access also guard the atomic score RPC. Only staff may write period rows.
alter function public.save_game_score(uuid, integer, integer, text, text, jsonb) security invoker;

drop policy if exists game_period_scores_staff_write on public.game_period_scores;
drop policy if exists game_period_scores_staff_insert on public.game_period_scores;
drop policy if exists game_period_scores_staff_update on public.game_period_scores;
drop policy if exists game_period_scores_staff_delete on public.game_period_scores;
create policy game_period_scores_staff_insert on public.game_period_scores for insert to authenticated
  with check (public.is_staff() and entered_by = auth.uid());
create policy game_period_scores_staff_update on public.game_period_scores for update to authenticated
  using (public.is_staff()) with check (public.is_staff() and entered_by = auth.uid());
create policy game_period_scores_staff_delete on public.game_period_scores for delete to authenticated
  using (public.is_staff());

grant insert, update, delete on table public.game_period_scores to authenticated;
revoke insert, update, delete, truncate, references, trigger on table public.game_period_scores from anon;

commit;
