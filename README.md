# SouthGa+

SouthGa+ is a mobile-first React Native and Expo sports network for Southeast Georgia schools. It includes email authentication, a searchable school/team/sport directory, saved follows, published schedules and results, protected score entry, a searchable newsroom with editorial review and scheduling, author profiles, and SouthGa Watch with rights-gated source links and account watch history.

## Run the app

1. Use Node.js 20 or newer and install the dependencies with `npm install`.
2. Copy `.env.example` to `.env` if you want to override the checked-in client-safe defaults in `src/lib/public-config.ts` with `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` for the SouthGaSports Supabase project. The publishable key is designed for client applications. Never use a `service_role` key in the app or any `EXPO_PUBLIC_` variable.
3. Apply the migrations in `supabase/migrations/` and the idempotent seed in `supabase/seed.sql` if the backend does not already have them. The newsroom and alerts migrations use Supabase Cron; alerts also enable `pg_net` to submit opted-in push messages to Expo.
4. In Supabase Authentication, enable email sign-in and add `southgaplus://auth/callback` to the allowed redirect URLs. Configure email confirmation to match the launch policy, and enable leaked-password protection before production.
5. For push delivery, copy the EAS project ID into your local `.env` as `EXPO_PUBLIC_EAS_PROJECT_ID` (the example leaves it blank) and configure iOS and Android push credentials for that EAS project. No token is requested until the project ID is set and the user grants device permission.
6. Start Metro with `npx expo start`; use Expo Go for local iteration or an EAS/development build for a distributable iOS or Android app.

The app targets the existing `SouthGaSports` Supabase project. The migration is additive: it preserves its existing schools, sports, seasons, games, and editorial tables. Do not reset that database to apply this milestone. If the Supabase CLI reports missing historical migrations, apply the pending migration through the Supabase SQL Editor rather than resetting the project.

## First owner setup

Create the owner's account through the app, confirm the email if enabled, then run `supabase/provision_owner.sql` in the Supabase SQL Editor after replacing its email placeholder. Run the accompanying `SELECT` first and verify it returns exactly the intended account. This one-time server-side setup uses the database administrator context; the app never assigns privileged roles. The database trigger blocks self-escalation, and RLS plus `save_game_score` enforce score-entry permissions on the server.

Supported profile roles are `reader` (public account), `owner`, `admin` (legacy administrator), `editor`, `school_admin`, `contributor`, and `moderator`. Global score entry is limited to `owner`, `admin`, and `editor`; school-scoped operations can be added with later authorization work. Newly registered accounts receive only `reader` access.

## Data integrity

Schools and sports are seeded without inventing participating teams or games. A school can have no middle-school program or no team for a particular sport. Empty scoreboard states mean no fixtures have been published. Game source badges distinguish manual entries, verified-live records, and named providers; manually entered scores are never presented as provider-verified live data.

`game_period_scores` stores football quarters and basketball periods. Authorized score changes use the transactional `save_game_score` RPC, write the game source as `manual`, and publish database changes through Supabase Realtime. Public reads and private favorites are protected with RLS.

The newsroom migration extends the existing article workflow without replacing its row, adds public author profiles, and creates a rights-gated video catalog plus per-account source-open history. Supabase Cron promotes approved scheduled stories and authorized videos once their publication time arrives. Video cards open only the stored HTTPS source; they do not imply that a broadcaster is currently streaming. Staff should add only media they have permission to share and explicitly mark its rights authorized before approval.

## Best-ever phase (fan picks, sponsors, analytics, PWA)

The `20261229200000_best_ever_phase.sql` migration adds the fan pick'em game (`fan_picks` with server-side grading the moment a game reaches final, plus aggregate-only consensus and leaderboard RPCs that never expose identities), owner-managed sponsor slots (`sponsors`, `sponsor_events`, `log_sponsor_event`), anonymous search-interest logging (`search_queries`, `log_search_query`), and the owner-only `owner_engagement_report` RPC used by the Control Center's Engagement tab. The follow-up migrations in `20261230000000_security_and_staff_read_fixes.sql` and `20261230010000_athlete_column_privilege_hardening.sql` make the public athletics views security-invoker, restore staff read policies for unpublished athletics rows, and remove public access to recruiting fields and internal verifier identifiers.

Native push delivery requires an Expo EAS project ID: `npx eas init`, then set `extra.eas.projectId` in `app.json` and rebuild. Without it, alerts continue to arrive in-app and in the alert center; the Profile screen shows the current delivery status.

The web build is an installable offline app: `npm run build` exports Expo web to `dist/` and then runs `scripts/postbuild-web.js`, which injects the web app manifest, a shell service worker (`sw.js`), and install icons (`favicon.png`, `apple-touch-icon.png`). Visitors can add SouthGa+ to their home screen and open it standalone; previously loaded shell assets come from the cache when offline while data still requires the network.

## Supabase configuration

The client reads only `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Authentication sessions are persisted in iOS Keychain / Android Keystore through Expo SecureStore, including chunking for larger session values. Do not place database passwords, service-role keys, or other server credentials in the mobile bundle.



## SouthGa AI editorial assistant

SouthGa AI is a private owner/editor/admin workspace for headline ideas, recaps, schedule organization, statistical analysis, article ideas, newsletter drafts, and provisional ranking suggestions. Every result is saved as an AI-generated draft and remains staff-only. A human editor must approve it before it can be converted to a newsroom draft; the existing newsroom review and approval workflow still controls publication. Recap, analysis, and ranking prompts must include supplied verified source material. The assistant flags missing facts rather than inventing scores, statistics, dates, quotes, or rankings.

The assistant supports Google Gemini's `v1beta` Generative Language API and OpenAI-compatible Chat Completions endpoints. It is called only from the `editorial-assistant` Supabase Edge Function. Provider credentials are server-side; never put them in `.env`, `app.json`, or an `EXPO_PUBLIC_` variable. The function defaults to Google Gemini at `https://generativelanguage.googleapis.com/v1beta` with model `gemini-2.5-flash`, so only `AI_API_KEY` is required for that setup. With an authenticated Supabase CLI session, configure the provider key (and optionally override the endpoint/model) as function secrets (or add the same names under Supabase Dashboard → Edge Functions → Secrets):

```sh
# Google Gemini (defaults already match this URL and model)
supabase secrets set AI_API_KEY=your-google-ai-studio-key AI_API_BASE_URL=https://generativelanguage.googleapis.com/v1beta AI_MODEL=gemini-2.5-flash

# Anthropic Claude (recommended for quality)
supabase secrets set AI_API_KEY=sk-ant-your-anthropic-key AI_API_BASE_URL=https://api.anthropic.com/v1 AI_MODEL=claude-sonnet-4-5

# Or an OpenAI-compatible provider
# supabase secrets set AI_API_BASE_URL=https://api.openai.com/v1 AI_API_KEY=your-provider-key AI_MODEL=your-model-name

supabase functions deploy editorial-assistant
```

For Claude: create an API key at https://console.anthropic.com/settings/keys, then set `AI_API_BASE_URL=https://api.anthropic.com/v1` (Anthropic's OpenAI-compatible endpoint — the function appends `/chat/completions`), `AI_API_KEY` to the `sk-ant-…` key, and `AI_MODEL` to a current Claude model such as `claude-sonnet-4-5` or `claude-haiku-4-5`. The Edge Function sends the key as a Bearer token server-side and never exposes it to the app. Once the secrets are set, the SouthGa AI workspace shows CONNECTED and Hype Studio reports the provider status; Hype Studio does not claim AI generation when no provider is connected.

For Google Gemini, create an API key in Google AI Studio and store it as `AI_API_KEY`. The edge function uses `x-goog-api-key` server-side and calls `/v1beta/models/{AI_MODEL}:generateContent`. Select a model available to your key and use the base API URL documented by that provider. The app reports “Not connected” and disables generation until `AI_API_KEY` is set; no API key is bundled in the mobile app. Apply `20261229015000_editorial_ai_assistant.sql` before deploying the function. The Edge Function verifies the Supabase session and editorial role, validates task/source lengths, limits each staff account to 10 requests per hour, records usage metadata without prompts or keys, and saves output to the staff-only draft table. Do not submit private student or personal information to an external provider.
