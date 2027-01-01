begin;

-- Reconciliation: the live `notification_preferences` table was created by an
-- earlier prototype with different preference columns (game_start, final_scores,
-- news). Align it with the schema the app and the alert functions expect. The
-- table carried no rows when this was applied, so no data is lost.
alter table public.notification_preferences
  add column if not exists announcements_enabled boolean not null default true,
  add column if not exists breaking_news_enabled boolean not null default true,
  add column if not exists favorite_scores_enabled boolean not null default true,
  add column if not exists push_enabled boolean not null default false,
  add column if not exists created_at timestamptz not null default now();
alter table public.notification_preferences drop column if exists game_start;
alter table public.notification_preferences drop column if exists final_scores;
alter table public.notification_preferences drop column if exists news;

-- The prototype also installed a games trigger that read the retired
-- preference columns. It fired alongside the current alert triggers and broke
-- on every games update once the columns were reconciled. Final-score alerts
-- are already covered by games_score_alert_after_score_update.
drop trigger if exists notify_game_final on public.games;
drop function if exists public.notify_game_final();

commit;
