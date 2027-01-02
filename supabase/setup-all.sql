-- HelloKhedma: one-shot setup for the Supabase SQL Editor on a NEW, empty project.
-- Same content as every migration in supabase/migrations + seed.sql, in order. Run it once; afterwards re-run only seed.sql.
-- (If you use the Supabase CLI, run 'supabase db push' + seed.sql instead of this file.)
-- Regenerate it after adding a migration or editing seed.sql: concatenate the files in the same order.

-- ================= supabase/migrations/20261028000000_init.sql =================

-- HelloKhedma: initial schema

create type public.resource_kind as enum ('training', 'tool', 'tip', 'keyword');
create type public.application_stage as enum ('saved', 'applied', 'interview', 'offer', 'rejected');

-- Public content (edit in seed.sql or the Supabase dashboard) ------------------
create table public.career_paths (
  id          text primary key,
  name        text not null,
  blurb       text not null default '',
  color       text not null default '#7c5cff',
  job_titles  text[] not null default '{}',
  sort_order  int not null default 0
);

create table public.path_resources (
  id          uuid primary key default gen_random_uuid(),
  path_id     text not null references public.career_paths(id) on delete cascade,
  kind        public.resource_kind not null,
  title       text not null,
  description text not null default '',
  url         text,
  sort_order  int not null default 0
);
create index path_resources_lookup on public.path_resources (path_id, kind, sort_order);

-- User-owned data ----------------------------------------------------------------
create table public.profiles (
  user_id       uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  selected_path text references public.career_paths(id) on delete set null,
  location      text not null default '',
  updated_at    timestamptz not null default now()
);

create table public.applications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  path_id     text references public.career_paths(id) on delete set null,
  title       text not null,
  company     text not null default '',
  location    text not null default '',
  url         text,
  source      text,
  external_id text,
  stage       public.application_stage not null default 'saved',
  notes       text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index applications_user_stage on public.applications (user_id, stage);
-- one tracked card per job offer per user
create unique index applications_unique_offer
  on public.applications (user_id, source, external_id) where external_id is not null;

create table public.training_progress (
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  resource_id uuid not null references public.path_resources(id) on delete cascade,
  done        boolean not null default true,
  updated_at  timestamptz not null default now(),
  primary key (user_id, resource_id)
);

-- updated_at trigger -------------------------------------------------------------
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
create trigger applications_touch before update on public.applications
  for each row execute function public.touch_updated_at();
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- Row Level Security -------------------------------------------------------------
alter table public.career_paths      enable row level security;
alter table public.path_resources    enable row level security;
alter table public.profiles          enable row level security;
alter table public.applications      enable row level security;
alter table public.training_progress enable row level security;

create policy "paths are public" on public.career_paths
  for select to anon, authenticated using (true);
create policy "resources are public" on public.path_resources
  for select to anon, authenticated using (true);

create policy "own profile" on public.profiles for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own applications" on public.applications for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own progress" on public.training_progress for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- ================= supabase/migrations/20261028000100_training_tracks.sql =================

-- Structured learning tracks: track (level) -> ordered steps (learn / practice / project / certification).
-- Replaces the flat 'training' rows in path_resources and the old training_progress table.

create type public.training_level as enum ('beginner', 'intermediate', 'advanced');
create type public.step_kind as enum ('learn', 'practice', 'project', 'certification');

create table public.training_tracks (
  id         text primary key,                       -- e.g. 'de-foundations'
  path_id    text not null references public.career_paths(id) on delete cascade,
  title      text not null,
  summary    text not null default '',
  outcome    text not null default '',               -- "You will be able to ..."
  level      public.training_level not null,
  sort_order int not null default 0
);
create index training_tracks_path on public.training_tracks (path_id, sort_order);

create table public.training_steps (
  id          uuid primary key default gen_random_uuid(),
  track_id    text not null references public.training_tracks(id) on delete cascade,
  title       text not null,
  description text not null default '',
  kind        public.step_kind not null default 'learn',
  provider    text not null default '',
  url         text,
  est_hours   numeric(5,1) not null default 1,       -- rough estimate
  is_free     boolean not null default true,
  sort_order  int not null default 0
);
create index training_steps_track on public.training_steps (track_id, sort_order);

create table public.step_progress (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  step_id    uuid not null references public.training_steps(id) on delete cascade,
  done       boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (user_id, step_id)
);

alter table public.training_tracks enable row level security;
alter table public.training_steps  enable row level security;
alter table public.step_progress   enable row level security;

create policy "tracks are public" on public.training_tracks
  for select to anon, authenticated using (true);
create policy "steps are public" on public.training_steps
  for select to anon, authenticated using (true);
create policy "own step progress" on public.step_progress for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Retire the old flat trainings
delete from public.path_resources where kind = 'training';
drop table public.training_progress;

-- ================= supabase/migrations/20261028000200_job_search_guard.sql =================

-- Protects the job API quotas: a result cache and a fixed-window rate limit for the job-search function.
-- Only the Edge Function (service_role) touches these tables; RLS is on with no policies, so the
-- anon and authenticated roles cannot read or write them.

create table public.job_search_cache (
  key        text primary key,                       -- provider|country|query|location|page
  results    jsonb not null,                         -- { jobs, warnings }
  created_at timestamptz not null default now()
);
create index job_search_cache_age on public.job_search_cache (created_at);

create table public.job_search_hits (
  bucket       text primary key,                     -- 'user:<uuid>' or 'ip:<address>'
  window_start timestamptz not null default now(),
  hits         int not null default 1
);

alter table public.job_search_cache enable row level security;
alter table public.job_search_hits  enable row level security;

-- Counts one search for a bucket and returns true while it is within the limit.
create or replace function public.job_search_hit(p_bucket text, p_limit int, p_window_seconds int)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  insert into public.job_search_hits as h (bucket, window_start, hits)
  values (p_bucket, now(), 1)
  on conflict (bucket) do update set
    hits = case when h.window_start < now() - make_interval(secs => p_window_seconds) then 1 else h.hits + 1 end,
    window_start = case when h.window_start < now() - make_interval(secs => p_window_seconds) then now() else h.window_start end
  returning hits into n;
  return n <= p_limit;
end;
$$;

revoke execute on function public.job_search_hit(text, int, int) from public, anon, authenticated;
grant execute on function public.job_search_hit(text, int, int) to service_role;

-- ================= supabase/migrations/20261029000000_application_details.sql =================

-- Tracker 2.0: details per application, follow-ups, interviews and a stage history.
-- Safe to run more than once. Existing rows get an empty history.

alter table public.applications
  add column if not exists salary        text not null default '',
  add column if not exists contact       text not null default '',   -- recruiter / referral: name, email, LinkedIn
  add column if not exists next_action   text not null default '',   -- e.g. "Send follow-up email"
  add column if not exists follow_up_on  date,                       -- reminder date for next_action
  add column if not exists interview_at  timestamptz,
  add column if not exists history       jsonb not null default '[]'::jsonb;  -- [{ "stage": "applied", "at": "2026-10-29T..." }]

create index if not exists applications_follow_up on public.applications (user_id, follow_up_on);

-- ================= supabase/migrations/20261029000100_application_cv.sql =================

-- Which CV version was sent for each application (ROADMAP 2.7).
-- Only the version's name is stored (e.g. "CV Business Analyst"): the CV text itself never leaves the browser.
-- Safe to run more than once.

alter table public.applications
  add column if not exists cv_version text not null default '';

-- ================= supabase/migrations/20261029000200_content_fr.sql =================

-- French texts for the career-path content (ROADMAP 1.7b). The English columns stay the source and the key
-- (resource and step ids are derived from the English titles), so progress is never reset by a translation.
-- Filled by the French block at the end of seed.sql; the app falls back to English when a value is null.
-- Skill keywords and job titles have no French column: CV matching and the offer search rely on them.
-- Safe to run more than once.

alter table public.career_paths
  add column if not exists name_fr  text,
  add column if not exists blurb_fr text;

alter table public.path_resources
  add column if not exists title_fr       text,
  add column if not exists description_fr text;

alter table public.training_tracks
  add column if not exists title_fr   text,
  add column if not exists summary_fr text,
  add column if not exists outcome_fr text;

alter table public.training_steps
  add column if not exists title_fr       text,
  add column if not exists description_fr text;

-- ================= supabase/migrations/20261106000000_cv_sync_insights.sql =================

-- Two opt-in features chosen by the owner on 2026-11-06 (privacy policy updated the same day, both languages).
--
-- 1. cv_sync: "Save my CVs to my account" (js/cvsync.js), off by default. One row per user who turned it on: the row's
--    existence is the switch. It holds the CV versions (localStorage "hk.cvs"), the active version id and the CV maker
--    draft ("hk.cvmaker"), merged per version between devices. RLS: a user reads and writes only their own row. The row is deleted when the user turns the
--    switch off, and with the account (on delete cascade).
--
-- 2. insights_events: "Help improve HelloKhedma" (js/insights.js), anonymous statistics sent only after the user said
--    yes. No user id, no IP address, the day only (no time). Written only through log_insight(), which validates,
--    trims and caps the input; RLS on with no policy, so the anon and user keys can neither read nor write the table.
--    The owner reads the insights_* views in the Supabase dashboard (SQL editor). Rows older than 2 years are deleted.

-- 1. CV sync ---------------------------------------------------------------------------------------------------------
create table public.cv_sync (
  user_id    uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  versions   jsonb not null default '[]'::jsonb,   -- [{ id, name, text, path_id, updated_at }]
  active_id  text,
  maker      jsonb,                                -- CV maker draft
  deleted_ids jsonb not null default '[]'::jsonb,  -- ids of versions deleted on a device (so a merge does not bring them back)
  updated_at timestamptz not null default now(),
  constraint cv_sync_versions_array check (jsonb_typeof(versions) = 'array'),
  constraint cv_sync_size check (pg_column_size(versions) + coalesce(pg_column_size(maker), 0) < 1000000)
);
alter table public.cv_sync enable row level security;
create policy "own cv sync" on public.cv_sync for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- 2. Anonymous insights -----------------------------------------------------------------------------------------------
create table public.insights_events (
  id      bigint generated always as identity primary key,
  day     date not null default current_date,
  kind    text not null check (kind in ('offer_skills', 'gaps', 'course_done')),
  path_id text check (path_id is null or char_length(path_id) <= 20),
  items   text[] not null default '{}' check (cardinality(items) <= 40)
);
create index insights_events_day on public.insights_events (day);
alter table public.insights_events enable row level security; -- no policy on purpose

-- kind: 'offer_skills' (skills an offer asks for), 'gaps' (those missing from the CV), 'course_done' (course id).
-- At most 20,000 events a day in total, to bound abuse of this anonymous endpoint.
create or replace function public.log_insight(p_kind text, p_path text, p_items text[])
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_kind not in ('offer_skills', 'gaps', 'course_done') then return; end if;
  if (select count(*) from public.insights_events where day = current_date) >= 20000 then return; end if;
  insert into public.insights_events (kind, path_id, items)
  values (p_kind, left(nullif(p_path, ''), 20),
    coalesce((select array_agg(left(x, 60)) from unnest((p_items)[1:40]) as x where x is not null and x <> ''), '{}'));
  delete from public.insights_events where day < current_date - 730;
end;
$$;
revoke execute on function public.log_insight(text, text, text[]) from public;
grant execute on function public.log_insight(text, text, text[]) to anon, authenticated;

-- Owner's views (dashboard only): what offers ask for, what CVs lack, which courses get finished, last 90 days.
create view public.insights_offer_skills with (security_invoker = true) as
  select path_id, skill, count(*) as offers
  from public.insights_events, unnest(items) as skill
  where kind = 'offer_skills' and day > current_date - 90
  group by path_id, skill order by offers desc;
create view public.insights_skill_gaps with (security_invoker = true) as
  select path_id, skill, count(*) as times_missing
  from public.insights_events, unnest(items) as skill
  where kind = 'gaps' and day > current_date - 90
  group by path_id, skill order by times_missing desc;
create view public.insights_courses_done with (security_invoker = true) as
  select items[1] as course_id, path_id, count(*) as finished
  from public.insights_events
  where kind = 'course_done' and day > current_date - 90
  group by items[1], path_id order by finished desc;
revoke all on public.insights_offer_skills, public.insights_skill_gaps, public.insights_courses_done from anon, authenticated;

-- ================= supabase/migrations/20261106000100_learning_sync_reports.sql =================

-- Training step 1 (owner request 2026-11-06; privacy policy updated the same day, both languages).
--
-- 1. learning_sync: learning progress of signed-in users, synced between their devices (js/learnsync.js): lessons
--    done, quiz best scores, flashcards known, exercises solved, project steps, XP / streak days, last course,
--    interview ratings, STAR stories and checklist, study and application goals. One row per user: data holds the
--    stored values by key ({ "hk.lessons": "<json>", … }), stamps the time each key last changed. RLS: own row only.
--    Deleted with the account (on delete cascade). CVs are NOT here (opt-in cv_sync).
--
-- 2. content_reports: "Report a problem" on lessons, exercises, quizzes… (js/courses.js). The course, the part, its
--    position, the language and the user's message; no account id, no IP. Written only through report_content()
--    (validates, caps); RLS on with no policy, so nobody can read it with the anon or user keys. The owner reads the
--    content_reports_open view in the dashboard and marks rows done (update status). Reports are kept 1 year at most.

-- 1. Learning progress -------------------------------------------------------------------------------------------------
create table public.learning_sync (
  user_id    uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  stamps     jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint learning_sync_objects check (jsonb_typeof(data) = 'object' and jsonb_typeof(stamps) = 'object'),
  constraint learning_sync_size check (pg_column_size(data) < 2000000)
);
alter table public.learning_sync enable row level security;
create policy "own learning sync" on public.learning_sync for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- 2. Content reports ---------------------------------------------------------------------------------------------------
create table public.content_reports (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  course_id  text not null check (char_length(course_id) between 1 and 80),
  part       text not null check (part in ('lesson', 'exercise', 'quiz', 'flashcard', 'interview', 'cheatsheet', 'project', 'other')),
  position   int check (position is null or position between 0 and 999),
  lang       text check (lang is null or char_length(lang) <= 5),
  message    text not null check (char_length(message) between 3 and 1000),
  status     text not null default 'new' check (status in ('new', 'done', 'ignored'))
);
create index content_reports_new on public.content_reports (status, created_at);
alter table public.content_reports enable row level security; -- no policy on purpose

-- At most 300 reports a day in total, to bound abuse of this anonymous endpoint.
create or replace function public.report_content(p_course text, p_part text, p_position int, p_lang text, p_message text)
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_part not in ('lesson', 'exercise', 'quiz', 'flashcard', 'interview', 'cheatsheet', 'project', 'other') then return false; end if;
  if char_length(coalesce(trim(p_message), '')) < 3 or char_length(coalesce(p_course, '')) = 0 then return false; end if;
  if (select count(*) from public.content_reports where created_at > now() - interval '1 day') >= 300 then return false; end if;
  insert into public.content_reports (course_id, part, position, lang, message)
  values (left(p_course, 80), p_part, case when p_position between 0 and 999 then p_position end, left(p_lang, 5), left(trim(p_message), 1000));
  delete from public.content_reports where created_at < now() - interval '365 days'; -- kept 1 year at most
  return true;
end;
$$;
revoke execute on function public.report_content(text, text, int, text, text) from public;
grant execute on function public.report_content(text, text, int, text, text) to anon, authenticated;

-- Owner's view (dashboard only): reports to look at, newest first.
create view public.content_reports_open with (security_invoker = true) as
  select id, created_at, course_id, part, position + 1 as number, lang, message
  from public.content_reports where status = 'new' order by created_at desc;
revoke all on public.content_reports_open from anon, authenticated;

-- ================= supabase/migrations/20261106000200_admin_stats.sql =================

-- Admin statistics page (#/admin, js/admin.js), 2026-11-06.
-- - admins: the accounts allowed to read the statistics (added by hand, see the end of this file). RLS on, no policy:
--   nobody reads or writes it through the API; only the security-definer functions below look at it.
-- - usage_daily: anonymous daily counters (day, kind, count; no account, no IP), bumped by the job-search and cv-tailor
--   Edge Functions through count_usage() (service role only).
-- - is_admin(): true for an admin (used by the app to show the Admin link and page).
-- - admin_stats(): one JSON object with totals only (no email, no name, no CV text), for admins; anyone else gets an
--   error 42501. admin_report_status(): an admin marks a problem report done or ignored.
-- Safe to run twice.

create table if not exists public.admins (
  user_id  uuid primary key references auth.users(id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.admins enable row level security; -- no policy on purpose

create table if not exists public.usage_daily (
  day  date not null default current_date,
  kind text not null check (kind in ('job_search', 'cv_tailor')),
  n    integer not null default 0,
  primary key (day, kind)
);
alter table public.usage_daily enable row level security; -- no policy on purpose

create or replace function public.count_usage(p_kind text)
returns void language sql security definer set search_path = '' as $$
  insert into public.usage_daily (day, kind, n) values (current_date, p_kind, 1)
  on conflict (day, kind) do update set n = public.usage_daily.n + 1;
$$;
revoke all on function public.count_usage(text) from public, anon, authenticated;
grant execute on function public.count_usage(text) to service_role;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

create or replace function public.admin_stats()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  result jsonb;
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'generated_at', now(),
    'accounts', (select jsonb_build_object(
        'total', count(*),
        'confirmed', count(*) filter (where email_confirmed_at is not null),
        'new_7d', count(*) filter (where created_at > now() - interval '7 days'),
        'new_30d', count(*) filter (where created_at > now() - interval '30 days'),
        'active_7d', count(*) filter (where last_sign_in_at > now() - interval '7 days'),
        'active_30d', count(*) filter (where last_sign_in_at > now() - interval '30 days'))
      from auth.users),
    'signups_weekly', coalesce((select jsonb_agg(jsonb_build_object('week', w.week, 'n', w.n) order by w.week)
      from (select date_trunc('week', created_at)::date as week, count(*) as n from auth.users
            where created_at > now() - interval '12 weeks' group by 1) w), '[]'::jsonb),
    'applications', (select jsonb_build_object(
        'total', count(*),
        'accounts', count(distinct user_id),
        'by_stage', coalesce((select jsonb_object_agg(stage, n) from
          (select stage::text as stage, count(*) as n from public.applications group by 1) s), '{}'::jsonb))
      from public.applications),
    'paths', coalesce((select jsonb_agg(jsonb_build_object('path_id', p.path_id, 'n', p.n) order by p.n desc)
      from (select selected_path as path_id, count(*) as n from public.profiles where selected_path is not null group by 1) p), '[]'::jsonb),
    'cv_sync_accounts', (select count(*) from public.cv_sync),
    'learning_sync_accounts', (select count(*) from public.learning_sync),
    'usage_daily', coalesce((select jsonb_agg(jsonb_build_object('day', day, 'kind', kind, 'n', n) order by day)
      from public.usage_daily where day > current_date - 30), '[]'::jsonb),
    'insights', jsonb_build_object(
      'events_90d', (select count(*) from public.insights_events where day > current_date - 90),
      'gaps', coalesce((select jsonb_agg(jsonb_build_object('skill', g.skill, 'n', g.n) order by g.n desc, g.skill)
        from (select skill, count(*) as n from public.insights_events, unnest(items) as skill
              where kind = 'gaps' and day > current_date - 90 group by skill order by count(*) desc, skill limit 10) g), '[]'::jsonb),
      'offer_skills', coalesce((select jsonb_agg(jsonb_build_object('skill', g.skill, 'n', g.n) order by g.n desc, g.skill)
        from (select skill, count(*) as n from public.insights_events, unnest(items) as skill
              where kind = 'offer_skills' and day > current_date - 90 group by skill order by count(*) desc, skill limit 10) g), '[]'::jsonb),
      'courses_done', coalesce((select jsonb_agg(jsonb_build_object('course_id', c.course_id, 'n', c.n) order by c.n desc, c.course_id)
        from (select items[1] as course_id, count(*) as n from public.insights_events
              where kind = 'course_done' and day > current_date - 90 group by 1 order by count(*) desc, 1 limit 10) c), '[]'::jsonb)),
    'reports', jsonb_build_object(
      'open', (select count(*) from public.content_reports where status = 'new'),
      'items', coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at desc)
        from (select id, created_at, course_id, part, position, lang, message from public.content_reports
              where status = 'new' order by created_at desc limit 50) r), '[]'::jsonb))
  ) into result;
  return result;
end;
$$;
revoke all on function public.admin_stats() from public, anon;
grant execute on function public.admin_stats() to authenticated;

create or replace function public.admin_report_status(p_id bigint, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  if p_status not in ('new', 'done', 'ignored') then
    raise exception 'bad status' using errcode = '22023';
  end if;
  update public.content_reports set status = p_status where id = p_id;
end;
$$;
revoke all on function public.admin_report_status(bigint, text) from public, anon;
grant execute on function public.admin_report_status(bigint, text) to authenticated;

-- Make yourself admin (once, in the SQL editor, with the e-mail you sign in with):
--   insert into public.admins (user_id) select id from auth.users where email = 'you@example.com' on conflict do nothing;

-- ================= supabase/migrations/20261106000300_ai_usage.sql =================

-- Claude API usage on the admin page (#/admin, js/admin.js), 2026-11-06.
-- - ai_usage_daily: tokens used by the cv-tailor function per day and model (calls, input, output, cache read, cache
--   write). Numbers only: no account, no CV text. Filled by count_ai_tokens() (service role only) after every Claude
--   reply. The admin page turns them into an estimated cost with Anthropic's price list.
-- - admin_settings: small key → JSON settings for the admin page; "claude_credit" = { amount_usd, since } (the owner's
--   last top-up), used to estimate the remaining credit (Anthropic has no API for the real balance).
-- - admin_ai_usage(): admins only (error 42501 otherwise): the credit setting and the usage rows since the top-up or
--   the last 30 days, whichever is longer. admin_set_credit(amount, since): admins only.
-- RLS on both tables with no policy: no direct API access. Safe to run twice.

create table if not exists public.ai_usage_daily (
  day          date not null default current_date,
  model        text not null check (char_length(model) between 1 and 80),
  calls        integer not null default 0,
  input_tokens bigint not null default 0,
  output_tokens bigint not null default 0,
  cache_read_tokens bigint not null default 0,
  cache_write_tokens bigint not null default 0,
  primary key (day, model)
);
alter table public.ai_usage_daily enable row level security; -- no policy on purpose

create table if not exists public.admin_settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.admin_settings enable row level security; -- no policy on purpose

create or replace function public.count_ai_tokens(p_model text, p_input bigint, p_output bigint, p_cache_read bigint, p_cache_write bigint)
returns void language sql security definer set search_path = '' as $$
  insert into public.ai_usage_daily as u (day, model, calls, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens)
  values (current_date, left(coalesce(nullif(p_model, ''), 'unknown'), 80), 1,
          greatest(coalesce(p_input, 0), 0), greatest(coalesce(p_output, 0), 0),
          greatest(coalesce(p_cache_read, 0), 0), greatest(coalesce(p_cache_write, 0), 0))
  on conflict (day, model) do update set
    calls = u.calls + 1,
    input_tokens = u.input_tokens + excluded.input_tokens,
    output_tokens = u.output_tokens + excluded.output_tokens,
    cache_read_tokens = u.cache_read_tokens + excluded.cache_read_tokens,
    cache_write_tokens = u.cache_write_tokens + excluded.cache_write_tokens;
$$;
revoke all on function public.count_ai_tokens(text, bigint, bigint, bigint, bigint) from public, anon, authenticated;
grant execute on function public.count_ai_tokens(text, bigint, bigint, bigint, bigint) to service_role;

create or replace function public.admin_ai_usage()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  credit jsonb;
  since date;
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  select value into credit from public.admin_settings where key = 'claude_credit';
  since := least(current_date - 30, coalesce((credit->>'since')::date, current_date - 30));
  return jsonb_build_object(
    'credit', credit,
    'rows', coalesce((select jsonb_agg(to_jsonb(u) order by u.day, u.model)
      from public.ai_usage_daily u where u.day >= since), '[]'::jsonb));
end;
$$;
revoke all on function public.admin_ai_usage() from public, anon;
grant execute on function public.admin_ai_usage() to authenticated;

create or replace function public.admin_set_credit(p_amount numeric, p_since date)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  if p_amount is null or p_amount < 0 or p_amount > 100000 or p_since is null or p_since > current_date then
    raise exception 'bad credit' using errcode = '22023';
  end if;
  insert into public.admin_settings (key, value, updated_at)
  values ('claude_credit', jsonb_build_object('amount_usd', p_amount, 'since', p_since), now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
end;
$$;
revoke all on function public.admin_set_credit(numeric, date) from public, anon;
grant execute on function public.admin_set_credit(numeric, date) to authenticated;

-- ================= supabase/migrations/20261108000100_email_reminders.sql =================

-- Opt-in e-mail reminders (ROADMAP 2.2): a daily e-mail with the follow-ups due and the interviews coming up, sent by
-- the follow-up-reminders Edge Function (scheduled by .github/workflows/reminders.yml). Off by default; the signed-in
-- user turns it on or off on the Account page. Safe to run more than once.
--   email_reminders    the user's choice
--   reminders_lang     language of the e-mail ('en' or 'fr', the interface language when it was turned on)
--   reminders_sent_on  last day a digest was sent (at most one a day)
--   reminders_test_on  last day "Send me a test e-mail now" was used (at most one a day)
-- The "own profile" RLS policy (init migration) already limits every row to its owner.
alter table public.profiles
  add column if not exists email_reminders   boolean not null default false,
  add column if not exists reminders_lang    text not null default 'en',
  add column if not exists reminders_sent_on date,
  add column if not exists reminders_test_on date;

do $$ begin
  alter table public.profiles add constraint profiles_reminders_lang check (reminders_lang in ('en', 'fr'));
exception when duplicate_object then null; end $$;

create index if not exists profiles_email_reminders on public.profiles (email_reminders) where email_reminders;

-- ================= supabase/migrations/20261108000200_usage_explain.sql =================

-- "Explain my mistake" (training step 4): the explain-mistake Edge Function bumps the anonymous daily counter
-- usage_daily with kind 'explain' (day + count only, like 'job_search' and 'cv_tailor'), shown on the admin page.
-- Until this migration runs, the function still works: its count_usage() call fails quietly. Safe to run more than once.
alter table public.usage_daily drop constraint if exists usage_daily_kind_check;
alter table public.usage_daily add constraint usage_daily_kind_check check (kind in ('job_search', 'cv_tailor', 'explain'));

-- ================= supabase/migrations/20261109000100_explain_cache.sql =================

-- Saved "Explain my mistake" answers shared between learners (ROADMAP 4b row 4c), for fixed-choice exercises only
-- (choice, order, match, groups, bug): the same wrong option on the same exercise gets the saved explanation at once,
-- without a Claude call and without counting in the daily limit.
-- A row holds no account id and no free text from a learner: the key is a SHA-256 hash of everything sent to Claude
-- (model, instructions, exercise, the option picked, the language), so a row only ever answers that exact request and
-- a course edit or prompt change makes new rows. Written and read only by the explain-mistake Edge Function
-- (service role): RLS on, no policy, so the anon and authenticated roles can neither read nor write it.
-- Rows unused for 180 days are deleted by the function. Also adds the usage kind 'explain_saved' (answers served from
-- this table, admin page). Safe to run more than once.
create table if not exists public.explain_cache (
  key        text primary key check (key ~ '^[0-9a-f]{64}$'),
  kind       text not null check (kind in ('choice', 'order', 'match', 'groups', 'bug')),
  lang       text not null check (lang in ('en', 'fr', 'ar', 'lat')),
  text       text not null check (length(text) <= 20000),
  model      text not null,
  created_at timestamptz not null default now(),
  used_at    timestamptz not null default now()
);
alter table public.explain_cache enable row level security;
revoke all on public.explain_cache from anon, authenticated;
create index if not exists explain_cache_used_at on public.explain_cache (used_at);

alter table public.usage_daily drop constraint if exists usage_daily_kind_check;
alter table public.usage_daily add constraint usage_daily_kind_check
  check (kind in ('job_search', 'cv_tailor', 'explain', 'explain_saved'));

-- ================= supabase/migrations/20261109000200_usage_ask.sql =================

-- "Ask about this lesson" (ROADMAP 4b step 4): the explain-mistake Edge Function (mode "ask") bumps the anonymous daily
-- counter usage_daily with kind 'ask_lesson' (day + count only), shown on the admin page. Until this migration runs, the
-- questions still work: the count_usage() call fails quietly. Keeps every earlier kind. Safe to run more than once.
alter table public.usage_daily drop constraint if exists usage_daily_kind_check;
alter table public.usage_daily add constraint usage_daily_kind_check
  check (kind in ('job_search', 'cv_tailor', 'explain', 'explain_saved', 'ask_lesson'));

-- ================= supabase/migrations/20261109000300_job_titles_fr.sql =================

-- French job titles per career path (owner request 2026-11-09): what French recruiters write in their offers. When the
-- search country is France, the Offers page lists them first and searches the French title together with the English
-- one (job-search function: Adzuna twice, JSearch with OR); see js/offers.js. Filled by supabase/seed.sql (run it after
-- this migration). Safe to run more than once.
alter table public.career_paths add column if not exists job_titles_fr text[] not null default '{}';

-- ================= supabase/migrations/20261109000400_usage_sources.sql =================

-- Job search savings (2026-11-09): the job-search Edge Function now saves each source's answer separately and counts,
-- per day, the source answers it took from the database ('source_saved') and the calls it made to a source
-- ('source_call'), shown on the admin page. count_usage_n() adds n at once (service role only). Until this migration
-- runs, searches still work: the counting fails quietly. Keeps every earlier kind. Safe to run more than once.
alter table public.usage_daily drop constraint if exists usage_daily_kind_check;
alter table public.usage_daily add constraint usage_daily_kind_check
  check (kind in ('job_search', 'cv_tailor', 'explain', 'explain_saved', 'ask_lesson', 'source_call', 'source_saved'));

create or replace function public.count_usage_n(p_kind text, p_n integer)
returns void language sql security definer set search_path = '' as $$
  insert into public.usage_daily (day, kind, n) values (current_date, p_kind, greatest(p_n, 0))
  on conflict (day, kind) do update set n = public.usage_daily.n + greatest(p_n, 0);
$$;
revoke all on function public.count_usage_n(text, integer) from public, anon, authenticated;
grant execute on function public.count_usage_n(text, integer) to service_role;

-- ================= supabase/migrations/20261109000500_search_alerts.sql =================

-- Offer alerts (ROADMAP 3.2, 2026-11-09): a signed-in user turns on "🔔 E-mail me new offers" on a saved search (Offers
-- page, js/alerts.js). Every morning the search-alerts Edge Function (called by .github/workflows/reminders.yml) runs
-- each alert through job-search and e-mails the offers not sent before (one e-mail per user, all their alerts).
--   label         what the user sees ("Data Engineer · Paris · FR")
--   params        the search: { query, alt, path, location, country } (no free text beyond these)
--   lang          language of the e-mail ('en' or 'fr', the interface language when the alert was made)
--   seen          ids of the offers already sent or already there on the first run (newest 400), so only new ones go out
--   last_run_on   last day the function ran this alert; last_sent_on: last day it e-mailed offers for it
-- At most 3 alerts per user (trigger). RLS: each user reads and changes only their own alerts; deleting the account
-- deletes them (on delete cascade). profiles.alerts_test_on: last day "Send me today's offers now" was used (one a day).
-- usage_daily gets two kinds for the admin page: 'alert_search' (alert searches run) and 'alert_email' (e-mails sent).
-- Safe to run more than once.
create table if not exists public.search_alerts (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  label        text not null check (char_length(label) between 1 and 200),
  params       jsonb not null check (jsonb_typeof(params) = 'object' and pg_column_size(params) < 2000),
  lang         text not null default 'en' check (lang in ('en', 'fr')),
  seen         text[] not null default '{}',
  last_run_on  date,
  last_sent_on date,
  created_at   timestamptz not null default now()
);
create index if not exists search_alerts_user on public.search_alerts (user_id);
create index if not exists search_alerts_run on public.search_alerts (last_run_on nulls first);

alter table public.search_alerts enable row level security;
drop policy if exists "own alerts" on public.search_alerts;
create policy "own alerts" on public.search_alerts for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.search_alerts_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.search_alerts where user_id = new.user_id) >= 3 then
    raise exception 'At most 3 offer alerts per account.' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists search_alerts_limit on public.search_alerts;
create trigger search_alerts_limit before insert on public.search_alerts
  for each row execute function public.search_alerts_limit();

alter table public.profiles add column if not exists alerts_test_on date;

alter table public.usage_daily drop constraint if exists usage_daily_kind_check;
alter table public.usage_daily add constraint usage_daily_kind_check
  check (kind in ('job_search', 'cv_tailor', 'explain', 'explain_saved', 'ask_lesson', 'source_call', 'source_saved',
                  'alert_search', 'alert_email'));

-- ================= supabase/migrations/20261109000600_step_course.sql =================

-- Roadmap steps that point to a HelloKhedma course (2026-11-09, owner request "learn without going elsewhere"):
-- training_steps.course_id = a course id of content/courses (or the AI track, "ai-…"). When it is set, the Training page
-- opens our course for that step (with its progress) and shows the step's outside resource as an optional extra; the
-- weekly study plan counts the course once. Filled by the "HelloKhedma courses on the roadmaps" block of seed.sql.
-- Safe to run more than once.
alter table public.training_steps add column if not exists course_id text
  check (course_id is null or course_id ~ '^[a-z0-9-]{2,40}$');

-- ================= supabase/migrations/20261112000100_site_activity.sql =================

-- Site activity (2026-11-12, owner: "the stats page is not showing correct numbers"). js/usage.js, js/admin.js.
-- - profiles.last_seen_at: when a signed-in account last used the site. touch_seen() (signed-in users, the app calls it
--   at most once a day) sets it to now() for the caller's own row only. "Active accounts" on the admin page now counts
--   the later of the last sign-in and last_seen_at, so people who stay signed in on their phone count as active.
-- - feature_daily: anonymous daily counters of feature use (day, kind, count; no account, no IP), for guests and
--   signed-in users alike, bumped by count_feature() from the browser at most once per feature per day per browser.
--   Only the kinds listed in count_feature() are counted (anything else is ignored). Anyone can call it, so a counter
--   can be inflated on purpose: these are indications, not billing figures (the server-side usage_daily stays separate).
-- - admin_stats(): as in 20261106000200, with the active accounts above and the feature counts of the last 30 days.
-- Safe to run more than once. Until it runs, the app works as before (the calls fail quietly).

alter table public.profiles add column if not exists last_seen_at timestamptz;

create or replace function public.touch_seen()
returns void language sql security definer set search_path = '' as $$
  insert into public.profiles (user_id, last_seen_at) values (auth.uid(), now())
  on conflict (user_id) do update set last_seen_at = now();
$$;
revoke all on function public.touch_seen() from public, anon;
grant execute on function public.touch_seen() to authenticated;

create table if not exists public.feature_daily (
  day  date not null default current_date,
  kind text not null,
  n    integer not null default 0,
  primary key (day, kind)
);
alter table public.feature_daily enable row level security; -- no policy on purpose: only the functions below

create or replace function public.count_feature(p_kind text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_kind not in ('visit', 'job_search_page', 'tailor_open', 'tailor_prompt', 'tailor_signin', 'cover_letter', 'cv_check',
                    'cv_pdf', 'tracker_add', 'lesson_done', 'quiz_done', 'review', 'interview', 'skillcheck') then
    return;
  end if;
  insert into public.feature_daily (day, kind, n) values (current_date, p_kind, 1)
  on conflict (day, kind) do update set n = public.feature_daily.n + 1;
end;
$$;
revoke all on function public.count_feature(text) from public;
grant execute on function public.count_feature(text) to anon, authenticated;

create or replace function public.admin_stats()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  result jsonb;
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'generated_at', now(),
    'accounts', (select jsonb_build_object(
        'total', count(*),
        'confirmed', count(*) filter (where u.email_confirmed_at is not null),
        'new_7d', count(*) filter (where u.created_at > now() - interval '7 days'),
        'new_30d', count(*) filter (where u.created_at > now() - interval '30 days'),
        -- active = signed in OR used the site while signed in (touch_seen), whichever is later
        'active_7d', count(*) filter (where greatest(u.last_sign_in_at, p.last_seen_at) > now() - interval '7 days'),
        'active_30d', count(*) filter (where greatest(u.last_sign_in_at, p.last_seen_at) > now() - interval '30 days'))
      from auth.users u left join public.profiles p on p.user_id = u.id),
    'signups_weekly', coalesce((select jsonb_agg(jsonb_build_object('week', w.week, 'n', w.n) order by w.week)
      from (select date_trunc('week', created_at)::date as week, count(*) as n from auth.users
            where created_at > now() - interval '12 weeks' group by 1) w), '[]'::jsonb),
    'applications', (select jsonb_build_object(
        'total', count(*),
        'accounts', count(distinct user_id),
        'by_stage', coalesce((select jsonb_object_agg(stage, n) from
          (select stage::text as stage, count(*) as n from public.applications group by 1) s), '{}'::jsonb))
      from public.applications),
    'paths', coalesce((select jsonb_agg(jsonb_build_object('path_id', p.path_id, 'n', p.n) order by p.n desc)
      from (select selected_path as path_id, count(*) as n from public.profiles where selected_path is not null group by 1) p), '[]'::jsonb),
    'cv_sync_accounts', (select count(*) from public.cv_sync),
    'learning_sync_accounts', (select count(*) from public.learning_sync),
    'features_daily', coalesce((select jsonb_agg(jsonb_build_object('day', day, 'kind', kind, 'n', n) order by day)
      from public.feature_daily where day > current_date - 30), '[]'::jsonb),
    'usage_daily', coalesce((select jsonb_agg(jsonb_build_object('day', day, 'kind', kind, 'n', n) order by day)
      from public.usage_daily where day > current_date - 30), '[]'::jsonb),
    'insights', jsonb_build_object(
      'events_90d', (select count(*) from public.insights_events where day > current_date - 90),
      'gaps', coalesce((select jsonb_agg(jsonb_build_object('skill', g.skill, 'n', g.n) order by g.n desc, g.skill)
        from (select skill, count(*) as n from public.insights_events, unnest(items) as skill
              where kind = 'gaps' and day > current_date - 90 group by skill order by count(*) desc, skill limit 10) g), '[]'::jsonb),
      'offer_skills', coalesce((select jsonb_agg(jsonb_build_object('skill', g.skill, 'n', g.n) order by g.n desc, g.skill)
        from (select skill, count(*) as n from public.insights_events, unnest(items) as skill
              where kind = 'offer_skills' and day > current_date - 90 group by skill order by count(*) desc, skill limit 10) g), '[]'::jsonb),
      'courses_done', coalesce((select jsonb_agg(jsonb_build_object('course_id', c.course_id, 'n', c.n) order by c.n desc, c.course_id)
        from (select items[1] as course_id, count(*) as n from public.insights_events
              where kind = 'course_done' and day > current_date - 90 group by 1 order by count(*) desc, 1 limit 10) c), '[]'::jsonb)),
    'reports', jsonb_build_object(
      'open', (select count(*) from public.content_reports where status = 'new'),
      'items', coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at desc)
        from (select id, created_at, course_id, part, position, lang, message from public.content_reports
              where status = 'new' order by created_at desc limit 50) r), '[]'::jsonb))
  ) into result;
  return result;
end;
$$;
revoke all on function public.admin_stats() from public, anon;
grant execute on function public.admin_stats() to authenticated;

-- ================= supabase/migrations/20261202000100_mock_interview.sql =================

-- Mock interview (#/mock, js/mock.js, 2026-12-02). Counters only: no table holds questions, answers or reports (they stay
-- in the browser; the explain-mistake function, mode "interview", stores nothing).
-- - usage_daily kind 'mock_interview': one per AI interview started (the function counts it, day + count only).
-- - count_feature() kind 'mock': the page was used today in this browser (guests included), for the admin page.
-- Keeps every earlier kind. Until this runs, the interviews work: the counter calls fail quietly. Safe to run twice.
-- Ends with a check query (one row, both true) and padding lines for a copy from a phone.
alter table public.usage_daily drop constraint if exists usage_daily_kind_check;
alter table public.usage_daily add constraint usage_daily_kind_check
  check (kind in ('job_search', 'cv_tailor', 'explain', 'explain_saved', 'ask_lesson', 'source_call', 'source_saved',
                  'alert_search', 'alert_email', 'mock_interview'));

create or replace function public.count_feature(p_kind text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_kind not in ('visit', 'job_search_page', 'tailor_open', 'tailor_prompt', 'tailor_signin', 'cover_letter', 'cv_check',
                    'cv_pdf', 'tracker_add', 'lesson_done', 'quiz_done', 'review', 'interview', 'skillcheck', 'mock') then
    return;
  end if;
  insert into public.feature_daily (day, kind, n) values (current_date, p_kind, 1)
  on conflict (day, kind) do update set n = public.feature_daily.n + 1;
end;
$$;
revoke all on function public.count_feature(text) from public;
grant execute on function public.count_feature(text) to anon, authenticated;

-- Check: one row, mock_interview = true and count_feature_ok = true.
select position('mock_interview' in pg_get_constraintdef(c.oid)) > 0 as mock_interview,
       position('''mock''' in pg_get_functiondef('public.count_feature(text)'::regprocedure)) > 0 as count_feature_ok
from pg_constraint c where c.conname = 'usage_daily_kind_check';
-- End of the mock interview migration.
-- (These comment lines are padding: a copy from a phone can lose the last lines.)
--
--

-- ================= supabase/migrations/20261204000100_mock_live.sql =================

-- Live video interviewer (#/mock, Anna – live video (beta), js/livecall.js, live-interview function, 2026-12-04).
-- Counters only: the call runs between the browser, Google (Gemini Live) and Simli; nothing of it is stored here.
-- - usage_daily kind 'mock_live': one per live interview started (the function counts it, day + count only).
-- The daily limit uses the existing job_search_hit() buckets ("live:<user id>"): no new table.
-- Keeps every earlier kind. Until this runs, the live interviews work: the counter call fails quietly. Safe to run twice.
-- Ends with a check query (one row, true) and padding lines for a copy from a phone.
alter table public.usage_daily drop constraint if exists usage_daily_kind_check;
alter table public.usage_daily add constraint usage_daily_kind_check
  check (kind in ('job_search', 'cv_tailor', 'explain', 'explain_saved', 'ask_lesson', 'source_call', 'source_saved',
                  'alert_search', 'alert_email', 'mock_interview', 'mock_live'));

-- Check: one row, mock_live = true.
select position('mock_live' in pg_get_constraintdef(c.oid)) > 0 as mock_live
from pg_constraint c where c.conname = 'usage_daily_kind_check';
-- End of the live interviewer migration.
-- (These comment lines are padding: a copy from a phone can lose the last lines.)
--
--

-- ================= supabase/migrations/20261222000100_daily_emails_cron.sql =================

-- Daily e-mails on time (ROADMAP 2.2 and 3.2, 2026-12-22): Supabase itself calls follow-up-reminders and search-alerts
-- every morning. GitHub's scheduled runs, used until now (reminders.yml, asked for 06:17 UTC), started 5 to 20 hours
-- late most days, so the "morning" e-mail came in the afternoon or in the middle of the night.
-- - pg_cron starts the calls: reminders at 06:17 UTC (07:17 in Paris in winter, 08:17 in summer), then the offer alerts
--   8 times, every 3 minutes from 06:20 to 06:41 (they work in batches; a call with nothing left to do ends at once).
-- - pg_net sends them. The functions still send at most one e-mail a day per user.
-- - The address and keys are read from the Vault (daily_emails_url, daily_emails_anon_key, daily_emails_cron_secret),
--   never written here. Until all three are there, the jobs do nothing.
-- Run it with GitHub → Actions → "Set up daily e-mails" (setup-daily-emails.yml), which also fills the Vault.
-- Safe to run twice (a job with the same name is replaced). To stop: select cron.unschedule('<job name>');
-- To look at the last answers (kept 6 hours): select created, status_code, content from net._http_response order by id desc;
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- Not in the API's schemas: nobody can call it from the browser.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.call_daily_email(p_function text) returns bigint
language plpgsql security invoker set search_path = '' as $$
declare
  v_url text; v_anon text; v_secret text;
begin
  if p_function not in ('follow-up-reminders', 'search-alerts') then
    raise exception 'Unknown daily e-mail function: %', p_function;
  end if;
  select max(decrypted_secret) filter (where name = 'daily_emails_url'),
         max(decrypted_secret) filter (where name = 'daily_emails_anon_key'),
         max(decrypted_secret) filter (where name = 'daily_emails_cron_secret')
    into v_url, v_anon, v_secret
    from vault.decrypted_secrets;
  if coalesce(v_url, '') = '' or coalesce(v_anon, '') = '' or coalesce(v_secret, '') = '' then
    raise notice 'Daily e-mails are not set up yet (Vault).';
    return null;
  end if;
  return net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/' || p_function,
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_anon, 'x-cron-secret', v_secret),
    timeout_milliseconds := 150000);
end $$;
revoke all on function private.call_daily_email(text) from public, anon, authenticated;

select cron.schedule('daily-follow-up-reminders', '17 6 * * *', $$select private.call_daily_email('follow-up-reminders')$$);
select cron.schedule('daily-search-alerts', '20-41/3 6 * * *', $$select private.call_daily_email('search-alerts')$$);

-- Check: two rows, active = true.
select jobname, schedule, active from cron.job where jobname in ('daily-follow-up-reminders', 'daily-search-alerts') order by jobname;
-- End of the daily e-mails migration.

-- ================= supabase/seed.sql =================

-- Idempotent seed: safe to re-run. Resource ids are derived from (path, kind, title),
-- so user progress is kept when you edit descriptions, urls or ordering.
-- Tools: [title, description]
-- Tips and keywords: plain strings.  Avoid apostrophes inside the JSON strings.

create or replace function pg_temp.seed(p text, k public.resource_kind, items jsonb)
returns void language sql as $$
  insert into public.path_resources (id, path_id, kind, title, description, url, sort_order)
  select
    md5(p || ':' || k::text || ':' || coalesce(x.e->>0, x.e #>> '{}'))::uuid,
    p, k,
    coalesce(x.e->>0, x.e #>> '{}'),
    coalesce(x.e->>1, ''),
    case when x.e->>2 is not null
         then 'https://www.google.com/search?q=' || replace(x.e->>2, ' ', '+') end,
    x.ord::int
  from jsonb_array_elements(items) with ordinality as x(e, ord)
  on conflict (id) do update
    set description = excluded.description, url = excluded.url, sort_order = excluded.sort_order;
$$;

insert into public.career_paths (id, name, blurb, color, job_titles, sort_order) values
 ('de','Data Engineer','Pipelines, warehouses, cloud','#7c5cff',
   array['Data Engineer','Ingénieur Data','Analytics Engineer','Cloud Data Engineer'],1),
 ('ba','Business Analyst','Requirements, process, stakeholders','#18a999',
   array['Business Analyst','Analyste Métier','Functional Analyst','Product Analyst'],2),
 ('as','Application Support','Incidents, monitoring, run','#f08a24',
   array['Application Support Analyst','Support Applicatif','L2 Support Engineer','Production Support Engineer'],3),
 ('da','Data Analyst','Insights, dashboards, storytelling','#e0508b',
   array['Data Analyst','Analyste de Données','BI Analyst','Reporting Analyst'],4),
 ('do','DevOps Engineer','CI/CD, containers, cloud, automation','#3b82f6',
   array['DevOps Engineer','Ingénieur DevOps','Site Reliability Engineer','Platform Engineer','Cloud Engineer'],5),
 ('ai','AI Engineer','LLM apps, agents, RAG, evals','#16a34a',
   array['AI Engineer','Ingénieur IA','LLM Engineer','Generative AI Engineer','Applied AI Engineer'],6),
 ('mk','Digital Marketing','SEO, ads, analytics, campaigns','#0891b2',
   array['Digital Marketing Specialist','Marketing Analyst','Growth Marketer','SEO Specialist','Performance Marketing Manager'],7),
 ('fa','Financial Analyst','Modelling, FP&A, reporting, valuation','#ca8a04',
   array['Financial Analyst','FP&A Analyst','Financial Planning Analyst','Finance Business Partner','Corporate Finance Analyst'],8),
 ('po','Product Owner','Backlog, discovery, roadmap, delivery','#e11d48',
   array['Product Owner','Product Manager','Associate Product Manager','Digital Product Owner','Technical Product Owner'],9),
 ('pm','Project Manager','Planning, risks, budget, stakeholders','#4f46e5',
   array['Project Manager','IT Project Manager','Project Coordinator','PMO Analyst','Program Manager'],10),
 ('grc','GRC Analyst','Cyber risk, ISO 27001, GDPR, audits','#9333ea',
   array['GRC Analyst','GRC Consultant','IT Risk Analyst','Compliance Analyst','IT Auditor'],11),
 ('sales','Sales','Prospecting, B2B deals, accounts, CRM','#65a30d',
   array['Sales Representative','Account Executive','Business Developer','Sales Development Representative','Key Account Manager',
         'Sales Executive','Account Manager','Technical Sales Representative'],12)
on conflict (id) do update set
  name = excluded.name, blurb = excluded.blurb, color = excluded.color,
  job_titles = excluded.job_titles, sort_order = excluded.sort_order;

-- French job titles (migration 20261109000300), paired with job_titles by position: job_titles_fr[i] is how French
-- recruiters write job_titles[i] (the same text when they use the English title). The Offers page shows each French
-- title once, with its English pair, when the country is France.
update public.career_paths set job_titles_fr = v.t from (values
  ('de', array['Ingénieur Data','Ingénieur Data','Analytics Engineer','Ingénieur Data Cloud']),
  ('ba', array['Business Analyst','Analyste Métier','Analyste Fonctionnel','Product Analyst']),
  ('as', array['Support Applicatif','Support Applicatif','Ingénieur Support N2','Ingénieur de Production']),
  ('da', array['Data Analyst','Analyste de Données','Analyste BI','Chargé de Reporting']),
  ('do', array['Ingénieur DevOps','Ingénieur DevOps','Ingénieur SRE','Ingénieur Plateforme','Ingénieur Cloud']),
  ('ai', array['Ingénieur IA','Ingénieur IA','Ingénieur LLM','Ingénieur IA Générative','Ingénieur IA Appliquée']),
  ('mk', array['Chargé de Marketing Digital','Chargé d’Études Marketing','Growth Marketer','Chargé de Référencement','Traffic Manager']),
  ('fa', array['Analyste Financier','Analyste FP&A','Contrôleur de Gestion','Business Partner Finance','Analyste Corporate Finance']),
  ('po', array['Product Owner','Chef de Produit Digital','Product Manager Junior','Product Owner Digital','Product Owner Technique']),
  ('pm', array['Chef de Projet','Chef de Projet IT','Coordinateur de Projet','Analyste PMO','Directeur de Programme']),
  ('grc', array['Analyste GRC','Consultant GRC','Analyste Risques IT','Chargé de Conformité','Auditeur IT']),
  ('sales', array['Commercial','Account Executive','Business Developer','Chargé de Développement Commercial','Responsable Grands Comptes','Ingénieur Commercial','Chargé d’Affaires','Technico-Commercial'])
) as v(id, t) where public.career_paths.id = v.id;

-- Data Engineer ---------------------------------------------------------------
select pg_temp.seed('de','tool','[
 ["PostgreSQL / DuckDB","Practice locally for free"],["Airflow or Dagster","Orchestration"],
 ["dbt Core","Transformations and tests"],["Docker","Reproducible environments"],
 ["GitHub","Portfolio of pipeline projects"]]'::jsonb);
select pg_temp.seed('de','tip','[
 "Build one end-to-end project: API, storage, transform, dashboard. Document it in the README.",
 "Show data quality checks and tests; recruiters look for reliability, not only tools.",
 "Quantify results on your CV: rows per day, runtime cut, cost saved."]'::jsonb);
select pg_temp.seed('de','keyword','["SQL","Python","ETL","ELT","Airflow","dbt","Spark","Snowflake","BigQuery","Kafka","Docker","Git","CI/CD","Data modeling","AWS","GCP","Azure"]'::jsonb);

-- Business Analyst ---------------------------------------------------------------
select pg_temp.seed('ba','tool','[
 ["Jira + Confluence","Backlog and documentation"],["Miro / draw.io","Workshops and flow diagrams"],
 ["Power BI","Show impact with data"],["Excel","Fast analysis and prototyping"],
 ["Figma","Read and comment wireframes"]]'::jsonb);
select pg_temp.seed('ba','tip','[
 "Prepare two STAR stories: a requirement conflict you solved and a process you improved.",
 "Show you can talk to both business and tech: plain words first, then precise ones.",
 "Bring a sample artifact: a BPMN diagram or a user story set from a personal project."]'::jsonb);
select pg_temp.seed('ba','keyword','["Requirements gathering","User stories","BPMN","Stakeholder management","SQL","Jira","Confluence","UAT","Agile","Scrum","Process mapping","Power BI","Gap analysis"]'::jsonb);

-- Application Support ------------------------------------------------------------
select pg_temp.seed('as','tool','[
 ["ServiceNow / Jira Service Management","Ticketing"],["Grafana / Kibana","Monitoring and logs"],
 ["Postman","Test APIs when diagnosing"],["Bash + SQL","Daily investigation toolkit"],
 ["Splunk","Common in large companies"]]'::jsonb);
select pg_temp.seed('as','tip','[
 "Describe an incident end to end: symptom, diagnosis, fix, prevention. That is the interview.",
 "Mention calm under pressure and clear written updates; they matter as much as technical skill.",
 "Automate one repetitive task with a script and put it on your CV."]'::jsonb);
select pg_temp.seed('as','keyword','["Incident management","ITIL","ServiceNow","SQL","Linux","Log analysis","Monitoring","Root cause analysis","Bash","SLA","Python","On-call"]'::jsonb);

-- Data Analyst ------------------------------------------------------------------------
select pg_temp.seed('da','tool','[
 ["Power BI / Tableau","Dashboards"],["Excel / Google Sheets","Quick analysis"],
 ["Jupyter","Exploration notebooks"],["Metabase / Looker Studio","Free reporting"],
 ["Kaggle / data.gouv.fr","Public datasets for projects"]]'::jsonb);
select pg_temp.seed('da','tip','[
 "Publish 2 or 3 dashboards on public data, each answering a clear business question.",
 "Lead with the insight, then the method; recruiters skim.",
 "Practise explaining a metric definition out loud: it is a classic interview test."]'::jsonb);
select pg_temp.seed('da','keyword','["SQL","Excel","Power BI","DAX","Tableau","Python","Pandas","A/B testing","Statistics","Data storytelling","KPI","Looker Studio","Data cleaning"]'::jsonb);

-- DevOps Engineer ------------------------------------------------------------------------
select pg_temp.seed('do','tool','[
 ["GitHub Actions / GitLab CI","Build, test and deploy pipelines"],["Docker","Package apps as images"],
 ["Kubernetes + Helm","Run containers at scale"],["Terraform","Infrastructure as Code"],
 ["Prometheus + Grafana","Metrics, dashboards and alerts"]]'::jsonb);
select pg_temp.seed('do','tip','[
 "Build one project end to end: a small API in Docker, a CI/CD pipeline, infrastructure in Terraform and a dashboard. Link it on your CV.",
 "Talk about incidents you handled and what you automated afterwards; DevOps interviews test judgement as much as tools.",
 "Quantify your impact: deployment time cut, releases per week, incidents avoided, cloud costs saved."]'::jsonb);
select pg_temp.seed('do','keyword','["CI/CD","Docker","Kubernetes","Terraform","AWS","Azure","GCP","Linux","Bash","Python","Git","Ansible","Helm","Prometheus","Grafana","Monitoring"]'::jsonb);

-- AI Engineer ---------------------------------------------------------------------------
-- Its nine courses are the AI engineer track (content/ai: English, French, Derja in Arabic letters and 3arbizi).
select pg_temp.seed('ai','tool','[
 ["Claude API + Python SDK","Build features with Claude: messages, streaming, tools, structured outputs"],
 ["Claude Code","A coding agent for the terminal, the IDE and the desktop"],
 ["pgvector","Vector search inside PostgreSQL, for RAG"],
 ["FastAPI","A small backend that keeps the API key and calls the model"],
 ["MCP (Model Context Protocol)","Connect ready-made tools and data sources to an agent"]]'::jsonb);
select pg_temp.seed('ai','tip','[
 "Show numbers, not demos: an eval set, the score, the cost per task and the limits in every project README.",
 "Build one project with Derja, French and Arabic users in mind: few candidates in Europe can show that, and Tunisian clients need it.",
 "In interviews, tell the story of a mistake the model made, how you measured it and how you fixed it."]'::jsonb);
select pg_temp.seed('ai','keyword','["LLM","Prompt engineering","Claude API","OpenAI API","AI agents","RAG","Vector database","LLMOps","LangChain","AI coding tools","Python","REST API","Docker","Git","SQL"]'::jsonb);

-- Digital Marketing ---------------------------------------------------------------------
-- Courses (content/courses, paths ["mk"]): marketing-foundations, seo, paid-ads, ga4, email-crm, marketing-analytics,
-- plus the shared Excel, statistics (A/B testing), BI tools and SQL courses.
select pg_temp.seed('mk','tool','[
 ["Google Analytics 4","Measure traffic, conversions and the funnel; a free demo account to practise"],
 ["Google Search Console","See how a site appears in Google: queries, pages, indexing"],
 ["Google Ads + Meta Ads Manager","Run and read paid search and paid social campaigns"],
 ["HubSpot or Brevo","CRM, e-mails and marketing automation, with free plans"],
 ["Looker Studio + Google Sheets","Free reporting: connect GA4 and a spreadsheet, build a dashboard"]]'::jsonb);
select pg_temp.seed('mk','tip','[
 "Build one public case study: a real website or campaign, the goal, what you changed and the numbers before and after.",
 "Learn to read the funnel: impressions, clicks, sessions, leads, sales. Interviews test whether you know which metric answers which question.",
 "Take the free Google Analytics and Google Ads certifications (Skillshop) and add them to your CV and LinkedIn."]'::jsonb);
select pg_temp.seed('mk','keyword','["SEO","Google Ads","Paid social","Social media marketing","Content marketing","Copywriting","Email marketing","Marketing automation","CRM","Google Analytics","Google Tag Manager","Marketing analytics","Conversion rate optimization","A/B testing","KPI","Excel","Looker","SQL"]'::jsonb);

-- Financial Analyst ---------------------------------------------------------------------
-- Courses: finance-foundations, financial-modeling, fpa, valuation, plus the Excel, SQL, Power BI, Python and statistics courses.
select pg_temp.seed('fa','tool','[
 ["Excel","Models, budgets and analysis: the analyst’s main tool (lookups, pivot tables, data tables, shortcuts)"],
 ["Power BI or Tableau","Finance dashboards: P&L by business unit, budget vs actual, KPIs"],
 ["SAP or Oracle ERP","Where the accounting data comes from: general ledger, cost centres, purchase orders"],
 ["Anaplan, Pigment or Adaptive Planning","EPM tools for budgets and forecasts in larger companies"],
 ["SEC EDGAR + annual reports","Free filings of listed companies, to practise analysis and valuation on real numbers"]]'::jsonb);
select pg_temp.seed('fa','tip','[
 "Build one public model: a listed company’s three statements and a DCF, with the source of each assumption written next to it.",
 "Interviews test the basics every time: walk through the three statements, say how a 10 rise in depreciation flows through them, and walk through a DCF.",
 "End every analysis with what the manager should do, not only the numbers: business partnering is what gets analysts promoted."]'::jsonb);
select pg_temp.seed('fa','keyword','["Financial modeling","Financial analysis","Financial statements","Accounting","FP&A","Budgeting","Forecasting","Variance analysis","Financial reporting","Management control","Valuation","Corporate finance","IFRS","EPM tools","Excel","Power BI","SQL","SAP","KPI"]'::jsonb);

-- Product Owner -----------------------------------------------------------------------
-- Courses: agile-scrum, requirements, sql, statistics, excel.
select pg_temp.seed('po','tool','[
 ["Jira","Backlog, sprints and boards: the tool most product teams plan in"],
 ["Confluence or Notion","Product pages: vision, specs, decisions and release notes in one place"],
 ["Figma","Look at and comment on the designers’ screens; sketch a flow yourself"],
 ["Miro","Story maps, workshops and discovery boards with the team"],
 ["Mixpanel, Amplitude or GA4","Product analytics: funnels, retention and the effect of a release"]]'::jsonb);
select pg_temp.seed('po','tip','[
 "Show one product case study: the problem, what users told you, what you chose not to build and why, and what changed after release.",
 "Interviews always ask how you say no: practise answering with a prioritisation method (RICE, MoSCoW) and a real example.",
 "Learn to read product data yourself (SQL, an analytics tool): a PO who checks the numbers earns the team’s trust."]'::jsonb);
select pg_temp.seed('po','keyword','["Product management","Product discovery","Product roadmap","Backlog management","Prioritization","User stories","Agile","Scrum","Kanban","Stakeholder management","OKR","Product analytics","A/B testing","KPI","UAT","PSPO","Jira","Confluence","Figma","SQL","Acceptance criteria","SAFe"]'::jsonb);

-- Project Manager ---------------------------------------------------------------------
-- Courses: agile-scrum, requirements, bpmn, excel, power-bi.
select pg_temp.seed('pm','tool','[
 ["MS Project or Smartsheet","Plans with tasks, dependencies, milestones and the critical path"],
 ["Jira","Agile projects: backlog, sprints, boards and reports"],
 ["Excel","Budgets, plans, risk and action logs: still the project manager’s everyday tool"],
 ["Power BI","A project portfolio dashboard: progress, budget and risks for the steering committee"],
 ["Trello, Asana or Monday.com","Light task boards for small teams and non-IT projects"]]'::jsonb);
select pg_temp.seed('pm','tip','[
 "Bring one real plan to interviews: a project you ran (studies, an event, an association) with its scope, Gantt chart, budget and risk log.",
 "Recruiters ask for a certification more and more: CAPM or PSM I are within reach without experience, PMP or PRINCE2 later.",
 "Talk about trade-offs, not tools: what you cut, delayed or escalated when time, budget or scope moved, and how you told the sponsor."]'::jsonb);
select pg_temp.seed('pm','keyword','["Project management","Project planning","Risk management","Stakeholder management","Change management","Budgeting","Agile","Scrum","Waterfall","PMP","PRINCE2","MS Project","Jira","Confluence","Excel","Power BI","KPI","Process mapping","Steering committees","Vendor management","Workload planning"]'::jsonb);

-- GRC Analyst (IT and cyber governance, risk and compliance) ------------------------------
-- Courses: itil-incidents, excel, bpmn, sql, cloud-aws, power-bi.
select pg_temp.seed('grc','tool','[
 ["Excel","Risk registers, control matrices and audit trackers: still where most GRC work starts"],
 ["ServiceNow GRC, Archer or OneTrust","GRC platforms: risks, controls, policies, audits and vendor assessments in one place"],
 ["Vanta or Drata","Compliance automation for start-ups: SOC 2 and ISO 27001 evidence collected from the cloud and HR tools"],
 ["Microsoft Purview","Data protection and compliance in Microsoft 365: data classification, retention, audit logs"],
 ["Power BI","Risk and compliance dashboards for the management committee"]]'::jsonb);
select pg_temp.seed('grc','tip','[
 "GRC hires people from many backgrounds (IT support, audit, law, project management): say what you bring and show one GRC deliverable, such as a risk register or an ISO 27001 gap assessment.",
 "Learn the vocabulary of one framework well (ISO 27001 and its Annex A, or NIST CSF) rather than a little of everything: interviews go into the details.",
 "European rules (GDPR, NIS2, DORA) create many offers in France and Europe: name the ones you know on your CV, with what you did with them."]'::jsonb);
select pg_temp.seed('grc','keyword','["GRC","Information security","ISO 27001","NIST CSF","IT risk management","Risk management","Compliance","GDPR","NIS2","DORA","SOC 2","Internal controls","IT audit","Security policies","Third-party risk","Business continuity","Vulnerability management","Security awareness","CISA","CRISC","Excel","EBIOS RM","CISM","Identity and access management"]'::jsonb);

-- Sales (B2B: SDR / business developer, account executive, key account manager) -----------
-- Courses: sales-prospecting, sales-discovery, sales-negotiation, sales-pipeline, plus marketing-foundations, email-crm, excel.
select pg_temp.seed('sales','tool','[
 ["Salesforce or HubSpot CRM","Where every lead, deal and call is logged: the pipeline and the forecast come from it"],
 ["LinkedIn Sales Navigator","Find the right accounts and people, follow their news, and reach them"],
 ["Lemlist, Apollo or La Growth Machine","Prospecting sequences: e-mails, calls and LinkedIn steps, with reply rates"],
 ["Gong or Modjo","Call recording and coaching: listen to your discovery calls and demos again"],
 ["Excel or Google Sheets","Account lists, territory plans and the pipeline report your manager asks for"]]'::jsonb);
select pg_temp.seed('sales','tip','[
 "Sales hires on proof of results: put numbers on your CV (quota reached, deals signed, meetings booked, revenue), even from an internship, a summer job or a student association.",
 "Many careers start as SDR or business developer: show you can prospect with a short outreach sequence you wrote and the reply rate it got.",
 "Learn one qualification method (BANT or MEDDIC) and one CRM well: interviews include a role play, and managers ask how you keep your pipeline clean."]'::jsonb);
select pg_temp.seed('sales','keyword','["Sales prospecting","Business development","B2B sales","Account management","Negotiation","Closing","Sales pipeline management","Sales targets","Solution selling","Sales methodologies","SaaS sales","Customer success","Social selling","CRM","Salesforce","Sales engagement tools","Stakeholder management","Excel","KPI","HubSpot","Tender management","Sales demos"]'::jsonb);

-- =====================================================================================
-- Learning tracks. Step = [title, description, kind, provider, url, est_hours, is_free?]
-- kind: learn | practice | project | certification.  Hours are rough estimates.
-- Step ids are derived from (track id, title): renaming a step resets its progress.
-- =====================================================================================
create or replace function pg_temp.track(
  p text, tid text, ttl text, lvl public.training_level, summ text, outc text, ord int, steps jsonb)
returns void language plpgsql as $$
begin
  insert into public.training_tracks (id, path_id, title, summary, outcome, level, sort_order)
  values (tid, p, ttl, summ, outc, lvl, ord)
  on conflict (id) do update set title = excluded.title, summary = excluded.summary,
    outcome = excluded.outcome, level = excluded.level, sort_order = excluded.sort_order;

  insert into public.training_steps (id, track_id, title, description, kind, provider, url, est_hours, is_free, sort_order)
  select md5(tid || ':' || (s.e->>0))::uuid, tid, s.e->>0, coalesce(s.e->>1, ''),
         (s.e->>2)::public.step_kind, coalesce(s.e->>3, ''), nullif(s.e->>4, ''),
         (s.e->>5)::numeric, coalesce((s.e->>6)::boolean, true), s.ord::int
  from jsonb_array_elements(steps) with ordinality as s(e, ord)
  on conflict (id) do update set description = excluded.description, kind = excluded.kind,
    provider = excluded.provider, url = excluded.url, est_hours = excluded.est_hours,
    is_free = excluded.is_free, sort_order = excluded.sort_order;
end;
$$;

-- Data Engineer -------------------------------------------------------------------------
select pg_temp.track('de','de-foundations','Foundations: SQL, Python, Git','beginner',
 'The core toolkit every data engineering interview checks first.',
 'Query and transform data with SQL, write clean Python scripts, and keep everything in Git.',1,'[
 ["SQL basics","Select, filter, join and aggregate with interactive lessons.","learn","Kaggle Learn","https://www.kaggle.com/learn/intro-to-sql",4],
 ["Advanced SQL: CTEs and window functions","Analytic functions, nested data and query structure.","learn","Kaggle Learn","https://www.kaggle.com/learn/advanced-sql",5],
 ["Python tutorial","The official walkthrough: data structures, modules, errors, files.","learn","Python docs","https://docs.python.org/3/tutorial/",8],
 ["pandas getting started","Load, clean, reshape and export tabular data.","learn","pandas docs","https://pandas.pydata.org/docs/getting_started/index.html",5],
 ["Git fundamentals","Commits, branches and pull requests.","learn","Pro Git book","https://git-scm.com/book/en/v2",4],
 ["Practice: clean a messy CSV and load it into PostgreSQL","Pick a public dataset, script the cleaning in Python, load it into Postgres, commit with a README.","practice","Your repo","",4]]'::jsonb);
select pg_temp.track('de','de-pipelines','Pipelines and orchestration','intermediate',
 'Move from scripts to scheduled, tested, reproducible pipelines.',
 'Build a scheduled ELT pipeline with a warehouse, dbt models and tests.',2,'[
 ["Docker: get started","Containers for reproducible local pipelines.","learn","Docker docs","https://docs.docker.com/get-started/",3],
 ["Airflow tutorial","Write your first DAG, tasks, schedules and dependencies.","learn","Apache Airflow","https://airflow.apache.org/docs/apache-airflow/stable/tutorial/index.html",4],
 ["dbt Fundamentals","Models, tests, documentation and deployment.","learn","dbt Learn","https://learn.getdbt.com",6],
 ["Data modeling", "HelloKhedma course: star schemas, facts and dimensions, slowly changing dimensions and data vault: the warehouse design questions every data engineering interview asks.", "learn", "HelloKhedma", "", 4],
 ["BigQuery sandbox","Load data into a cloud warehouse without a credit card.","practice","Google Cloud","https://cloud.google.com/bigquery/docs/sandbox",3],
 ["Data Engineering Zoomcamp","Free, project-based course covering Docker, Postgres, orchestration, dbt, Spark and Kafka. Do it alongside or instead of the steps above.","learn","DataTalks.Club","https://github.com/DataTalksClub/data-engineering-zoomcamp",40]]'::jsonb);
select pg_temp.track('de','de-advanced','Scale, streaming and certification','advanced',
 'What separates a junior portfolio from a hireable one.',
 'Design reliable pipelines, explain trade-offs, and back it with a project and a cloud certification.',3,'[
 ["Spark quick start","DataFrames and SQL on a distributed engine.","learn","Apache Spark","https://spark.apache.org/docs/latest/quick-start.html",5],
 ["Kafka quickstart","Topics, producers and consumers.","learn","Apache Kafka","https://kafka.apache.org/quickstart",3],
 ["Designing Data-Intensive Applications","Reference book on storage, replication and streaming. Read the chapters you need.","learn","dataintensive.net","https://dataintensive.net",20,false],
 ["Portfolio project: end-to-end pipeline","Ingest a public API daily, orchestrate it, transform with dbt, add data tests and a dashboard. Write down your trade-offs.","project","Your repo","",25],
 ["Azure data engineering: Data Factory, Databricks and Fabric", "HelloKhedma course: ADLS, Data Factory pipelines, Databricks and Delta, Microsoft Fabric, identities and cost: the cloud most French data offers ask for.", "learn", "HelloKhedma", "", 8],
 ["Associate data engineer certification (Databricks or Microsoft Fabric)", "The first certification to aim for in France: Databricks Certified Data Engineer Associate, or Microsoft’s Fabric Data Engineer Associate (DP-700) for companies on Azure. Within reach after this roadmap.", "certification", "Databricks / Microsoft", "https://www.databricks.com/learn/certification/data-engineer-associate", 40, false],
 ["Cloud data engineer certification","For experienced engineers: Google Professional Data Engineer (Google recommends 3 or more years in data, including a year on Google Cloud); AWS Data Engineer Associate is the AWS equivalent. On a first data job, start with the associate certification above.","certification","Google Cloud","https://cloud.google.com/learn/certification/data-engineer",30,false]]'::jsonb);

-- Business Analyst ------------------------------------------------------------------------
select pg_temp.track('ba','ba-foundations','Core business analysis','beginner',
 'Requirements, stories and the agile vocabulary used in every team.',
 'Elicit requirements and write clear user stories with acceptance criteria.',1,'[
 ["User stories","Write stories with a clear who, what and why.","learn","Atlassian","https://www.atlassian.com/agile/project-management/user-stories",1],
 ["The Scrum Guide","The short source of truth for Scrum roles and events.","learn","scrumguides.org","https://scrumguides.org",1],
 ["Jira and agile tutorials","Epics, stories, boards and workflows.","learn","Atlassian","https://www.atlassian.com/agile/tutorials",2],
 ["SQL practice","Check requirements against real data.","learn","SQLZoo","https://sqlzoo.net",5],
 ["Excel for analysis", "HelloKhedma course: lookups, pivot tables and charts: the tool BAs use to check data and share requirements.", "learn", "HelloKhedma", "", 4],
 ["Practice: write 10 user stories for an app you use","Include acceptance criteria and a prioritised backlog.","practice","Your notes","",3]]'::jsonb);
select pg_temp.track('ba','ba-process','Process modeling and reporting','intermediate',
 'Show how work flows today, where it breaks, and what changes would be worth it.',
 'Map as-is and to-be processes and quantify the impact with a report.',2,'[
 ["BPMN overview","Notation for events, tasks and gateways.","learn","Camunda","https://camunda.com/bpmn/",2],
 ["Data modeling", "HelloKhedma course: entities, relationships and keys, to read a data model and talk with data teams about what a requirement needs.", "learn", "HelloKhedma", "", 3],
 ["Practice: model a process in draw.io","Draw the as-is flow of a process you know and mark the pain points.","practice","draw.io","https://www.drawio.com",3],
 ["Power BI documentation and training","Build a report from Excel or SQL data.","learn","Microsoft Learn","https://learn.microsoft.com/power-bi/",8],
 ["Practice: as-is, to-be and gap list","Produce a one-page process change proposal with expected KPIs.","practice","Your notes","",4]]'::jsonb);
select pg_temp.track('ba','ba-advanced','Case study and certification','advanced',
 'Proof that you can run a requirement from idea to delivery.',
 'Present a complete requirements pack and hold a recognised credential.',3,'[
 ["Case study: full requirements pack","Stakeholder map, BPMN flows, user stories, acceptance criteria and KPIs for one realistic project.","project","Your repo","",15],
 ["IIBA entry-level certification (ECBA)","Optional: known in some international companies, less asked for in France than Scrum certifications such as PSPO I. Check the current exam requirements on the IIBA site.","certification","IIBA","https://www.iiba.org/",30,false],
 ["Professional Scrum certification","Optional if the target roles mention Product Owner or Scrum.","certification","Scrum.org","https://www.scrum.org",15,false],
 ["Practice: interview stories","Prepare two STAR stories and walk through your case study out loud.","practice","Your notes","",3]]'::jsonb);

-- Application Support -------------------------------------------------------------------------
select pg_temp.track('as','as-foundations','Linux, SQL and incident basics','beginner',
 'The daily toolkit of an L1/L2 support analyst.',
 'Navigate a Linux server, read logs, query a database and follow an incident process.',1,'[
 ["Linux Journey","Beginner-friendly Linux lessons.","learn","linuxjourney.com","https://linuxjourney.com",8],
 ["OverTheWire: Bandit","Learn the shell by solving small challenges.","practice","OverTheWire","https://overthewire.org/wargames/bandit/",6],
 ["SQL basics","Select, filter, join and aggregate.","learn","Kaggle Learn","https://www.kaggle.com/learn/intro-to-sql",4],
 ["Incident management guide","Severity levels, roles, communication and escalation.","learn","Atlassian","https://www.atlassian.com/incident-management",2]]'::jsonb);
select pg_temp.track('as','as-monitoring','Monitoring, APIs and automation','intermediate',
 'Spot problems before users do, and stop repeating manual work.',
 'Read dashboards and logs, test APIs and automate a recurring task.',2,'[
 ["Prometheus: first steps","Metrics, targets and queries.","learn","Prometheus","https://prometheus.io/docs/introduction/first_steps/",2],
 ["Grafana tutorials","Build dashboards and alerts.","learn","Grafana Labs","https://grafana.com/tutorials/",4],
 ["Postman Learning Center","Send requests, inspect responses, write simple tests.","learn","Postman","https://learning.postman.com",3],
 ["Python tutorial","Enough Python to automate checks and parse logs.","learn","Python docs","https://docs.python.org/3/tutorial/",6],
 ["Practice: log summary script","Write a Bash or Python script that scans a log file and reports error counts by type.","practice","Your repo","",4]]'::jsonb);
select pg_temp.track('as','as-advanced','Reliability and certification','advanced',
 'Move from fixing incidents to preventing them.',
 'Run an incident, write a blameless post-mortem and hold an ITIL credential.',3,'[
 ["SRE book: effective troubleshooting","A systematic method for diagnosing production problems.","learn","Google SRE","https://sre.google/sre-book/effective-troubleshooting/",1.5],
 ["SRE book: postmortem culture","How to write blameless post-mortems that lead to change.","learn","Google SRE","https://sre.google/sre-book/postmortem-culture/",1],
 ["Project: runbook and post-mortem","Break a small Dockerised app on purpose, monitor it with Grafana, then write the runbook and a post-mortem.","project","Your repo","",10],
 ["ITIL 4 Foundation","Check current exam details with the certification body.","certification","PeopleCert","https://www.peoplecert.org",20,false]]'::jsonb);
select pg_temp.track('as','as-cib','Application support in investment banks (CIB)','intermediate',
 'What CIB application support interviews check: the financial products, the life of a trade across the systems, and how to handle incidents when traders are waiting.',
 'Explain the main capital markets products and their cash flows, follow a trade from booking to settlement, and tell three CIB incident stories.',4,'[
 ["Financial products for CIB support","HelloKhedma course: money market and repo, bonds, FX, swaps, futures, options, CDS and structured products, for support interviews.","learn","HelloKhedma","",4],
 ["Trade lifecycle, systems and risk in CIB","HelloKhedma course: static and market data, Murex and Calypso interfaces, SWIFT, settlement, margin, the end-of-day batch, EMIR and incident handling.","learn","HelloKhedma","",4],
 ["Interest rate swaps explained","A plain-language explanation of swaps, their legs and their uses.","learn","Investopedia","https://www.investopedia.com/terms/i/interestrateswap.asp",0.5],
 ["Practice: tell the journey of one trade","Pick an FX swap or an interest rate swap and write, in one page, its journey front to back: systems, messages, dates, amounts and what could go wrong at each step.","practice","Your notes","",2],
 ["Practice: three CIB incident stories","Prepare three STAR stories (situation, task, action, result) with times and amounts: a trade missing downstream, a P&L jump from market data, a late end-of-day batch.","practice","Your notes","",2]]'::jsonb);

-- Data Analyst --------------------------------------------------------------------------------
select pg_temp.track('da','da-foundations','SQL, statistics and clean data','beginner',
 'Answer business questions correctly before making them pretty.',
 'Query data with SQL, clean it, and use basic statistics to support a conclusion.',1,'[
 ["Excel for analysts","Lookups, pivot tables, conditional sums and clean data: still the daily tool of most analysts.","learn","HelloKhedma","",4],
 ["Intro to SQL","Select, filter, join and aggregate.","learn","Kaggle Learn","https://www.kaggle.com/learn/intro-to-sql",4],
 ["Advanced SQL","CTEs and window functions for analysis.","learn","Kaggle Learn","https://www.kaggle.com/learn/advanced-sql",5],
 ["Statistics and probability","Distributions, sampling, confidence and tests.","learn","Khan Academy","https://www.khanacademy.org/math/statistics-probability",10],
 ["Data cleaning","Missing values, scaling, parsing dates and inconsistent text.","learn","Kaggle Learn","https://www.kaggle.com/learn/data-cleaning",4],
 ["Practice: analyse a public dataset in SQL","Choose a dataset, write 5 business questions and answer them with queries.","practice","data.gouv.fr","https://www.data.gouv.fr",5]]'::jsonb);
select pg_temp.track('da','da-viz','Python, BI and visual storytelling','intermediate',
 'Turn analysis into something a manager can act on.',
 'Build dashboards that lead to a decision and explain them clearly.',2,'[
 ["Python essentials", "HelloKhedma course: variables, lists, functions, files and errors: the Python you need before pandas.", "learn", "HelloKhedma", "", 4],
 ["pandas","Manipulate and summarise data in Python.","learn","Kaggle Learn","https://www.kaggle.com/learn/pandas",4],
 ["Data visualization","Charts that show the right comparison.","learn","Kaggle Learn","https://www.kaggle.com/learn/data-visualization",4],
 ["Power BI","Pick Power BI or Tableau and stay with one. Power BI documentation and training.","learn","Microsoft Learn","https://learn.microsoft.com/power-bi/",8],
 ["DAX: measures, CALCULATE and time intelligence","The formulas behind every Power BI report: filter context, CALCULATE, year-over-year, ranking.","learn","HelloKhedma","",5],
 ["Tableau free training","The alternative if your target employers use Tableau.","learn","Tableau","https://www.tableau.com/learn/training",8],
 ["Storytelling with Data","Declutter charts, focus attention, lead with the insight.","learn","storytellingwithdata.com","https://www.storytellingwithdata.com",3]]'::jsonb);
select pg_temp.track('da','da-advanced','Portfolio and certification','advanced',
 'Evidence beats claims. Ship three small, finished projects.',
 'Show dashboards on public data and hold a recognised credential.',3,'[
 ["Portfolio: three dashboards on public data","Each answers one clear business question and ends with a recommendation.","project","Your portfolio","",20],
 ["Google Data Analytics Certificate","Beginner-friendly professional certificate. Hours are approximate and vary by pace.","certification","Coursera","https://www.coursera.org/professional-certificates/google-data-analytics",150,false],
 ["Microsoft Power BI Data Analyst (PL-300)","Recognised if you chose Power BI.","certification","Microsoft Learn","https://learn.microsoft.com/credentials/certifications/data-analyst-associate/",30,false],
 ["Practice: SQL and metric definition drills","Define conversion, retention and churn out loud, then write the SQL for each.","practice","Your notes","",4]]'::jsonb);

-- DevOps Engineer -----------------------------------------------------------------------------
select pg_temp.track('do','do-foundations','Linux, Git, networking and scripting','beginner',
 'The everyday base of every DevOps and cloud role.',
 'Work comfortably on a Linux server, version everything with Git, understand how requests travel and automate small tasks.',1,'[
 ["Linux Journey","Beginner-friendly Linux lessons.","learn","linuxjourney.com","https://linuxjourney.com",8],
 ["OverTheWire: Bandit","Learn the shell by solving small challenges.","practice","OverTheWire","https://overthewire.org/wargames/bandit/",6],
 ["Pro Git book","Chapters 1 to 3: basics and branching.","learn","git-scm.com","https://git-scm.com/book/en/v2",5],
 ["Learn Git Branching","Interactive exercises on branches, merges and rebases.","practice","learngitbranching.js.org","https://learngitbranching.js.org",3],
 ["Cloudflare Learning Center","How DNS, HTTP, TLS, load balancing and CDNs work.","learn","Cloudflare","https://www.cloudflare.com/learning/",4]]'::jsonb);
select pg_temp.track('do','do-delivery','Containers, CI/CD and Kubernetes','intermediate',
 'Ship applications the way modern teams do: in containers, through a pipeline, onto a cluster.',
 'Containerise an app, build and test it in a pipeline and deploy it to Kubernetes.',2,'[
 ["Docker: get started","Images, containers, volumes and Compose.","learn","Docker docs","https://docs.docker.com/get-started/",6],
 ["GitHub Actions documentation","Workflows, jobs, secrets and environments.","learn","GitHub Docs","https://docs.github.com/en/actions",4],
 ["Kubernetes basics","Deploy, expose, scale and update an app on a cluster.","learn","Kubernetes docs","https://kubernetes.io/docs/tutorials/kubernetes-basics/",6],
 ["Project: ship a containerised API","Dockerise a small API, add a pipeline that tests and builds the image, and deploy it to a local kind cluster.","project","Your repo","",12]]'::jsonb);
select pg_temp.track('do','do-cloud','Cloud, Infrastructure as Code and reliability','advanced',
 'Run real infrastructure from code and keep it healthy.',
 'Create cloud infrastructure with Terraform from a pipeline, monitor it with SLOs and hold a recognised certification.',3,'[
 ["Terraform tutorials","Get started with Terraform on AWS, Azure or Google Cloud.","learn","HashiCorp","https://developer.hashicorp.com/terraform/tutorials",8],
 ["Ansible and configuration management", "HelloKhedma course: inventories, playbooks, roles, Vault and safe runs: the configuration tool most French DevOps offers ask for next to Terraform.", "learn", "HelloKhedma", "", 8],
 ["AWS Skill Builder","Free cloud fundamentals courses, including Cloud Practitioner Essentials.","learn","AWS","https://skillbuilder.aws",10],
 ["Prometheus: first steps","Metrics, targets and queries.","learn","Prometheus","https://prometheus.io/docs/introduction/first_steps/",2],
 ["SRE book: service level objectives","Define SLIs, SLOs and error budgets.","learn","Google SRE","https://sre.google/sre-book/service-level-objectives/",1.5],
 ["Project: infrastructure as code","Create the cloud resources of your API with Terraform from a pipeline, with remote state, a dashboard and one alert.","project","Your repo","",15],
 ["AWS Certified Cloud Practitioner or CKA","For a first job: AWS Cloud Practitioner covers the cloud fundamentals in one exam. The CKA (Kubernetes administration, CNCF) is harder and is worth it once you run clusters; see the next step.","certification","AWS / CNCF","https://aws.amazon.com/certification/",25,false],
 ["Associate cloud or Kubernetes certification (AZ-104, AWS Solutions Architect or CKA)", "With some experience, the certifications DevOps offers ask for most: Azure Administrator (AZ-104), AWS Solutions Architect Associate, or the CNCF’s Certified Kubernetes Administrator (a hands-on exam).", "certification", "Microsoft / AWS / CNCF", "https://www.cncf.io/training/certification/cka/", 60, false]]'::jsonb);

-- AI Engineer ---------------------------------------------------------------------------------
-- The nine HelloKhedma AI courses show under these tracks (course list of the path); steps point to official material.
select pg_temp.track('ai','ai-foundations','LLM basics, prompting and the Claude API','beginner',
 'How LLMs work, how to write prompts for an app, and how to call Claude from Python safely.',
 'Explain tokens, cost and hallucinations, write a system prompt with examples, and build a small Python app that returns JSON you can trust.',1,'[
 ["Anthropic courses: API fundamentals","Free notebooks from Anthropic: first calls, messages, models and parameters.","learn","Anthropic","https://github.com/anthropics/courses",6],
 ["Prompt engineering interactive tutorial","Chapters of exercises on clear prompts, roles, examples and avoiding hallucinations.","practice","Anthropic","https://github.com/anthropics/prompt-eng-interactive-tutorial",8],
 ["Anthropic Python SDK","Read the README and run the examples: client, streaming, errors and retries.","learn","GitHub","https://github.com/anthropics/anthropic-sdk-python",3],
 ["Structured outputs","Get JSON that follows your schema, and know what the schema does not guarantee.","learn","Claude docs","https://platform.claude.com/docs/en/build-with-claude/structured-outputs",2],
 ["Project: a ticket classifier for Derja, French and Arabic","Classify 30 real-looking support messages into a JSON ticket, with a small test set and the cost per message in the README.","project","Your repo","",10]]'::jsonb);
select pg_temp.track('ai','ai-build','Tools, agents and RAG','intermediate',
 'Give the model your functions and your data: tool use, MCP, embeddings and answers with sources.',
 'Build an agent loop with budgets and a RAG assistant that cites its sources and says when it does not know.',2,'[
 ["Tool use overview","Define tools, run the loop, return results and errors.","learn","Claude docs","https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview",3],
 ["MCP Python SDK","Write a small MCP server and connect it to a client.","practice","GitHub","https://github.com/modelcontextprotocol/python-sdk",4],
 ["Embeddings","What embeddings are and where to get them (Claude has no embeddings endpoint).","learn","Claude docs","https://platform.claude.com/docs/en/build-with-claude/embeddings",2],
 ["pgvector","Store embeddings in PostgreSQL, search them and index them.","learn","GitHub","https://github.com/pgvector/pgvector",3],
 ["Citations","Answers that quote the passages they come from.","learn","Claude docs","https://platform.claude.com/docs/en/build-with-claude/citations",2],
 ["Claude cookbooks","Worked notebooks on RAG, tool use, agents and evaluation to read and adapt.","practice","Anthropic","https://github.com/anthropics/claude-cookbooks",8],
 ["Project: a documentation assistant with citations","RAG over a public documentation, with sources, an I do not know path and an eval set (see the portfolio projects below).","project","Your repo","",16]]'::jsonb);
select pg_temp.track('ai','ai-production','Evaluation, production and maintenance','advanced',
 'Measure quality, run the feature safely in production and keep it working when models change.',
 'Ship an AI feature with an eval in CI, logs, budgets, a canary and a rollback, and migrate it to a new model without breaking it.',3,'[
 ["Prompt caching","Lower cost and latency on the fixed part of the prompt, and check that it works.","learn","Claude docs","https://platform.claude.com/docs/en/build-with-claude/prompt-caching",2],
 ["Rate limits","How limits work and what to do when you reach them.","learn","Claude docs","https://platform.claude.com/docs/en/api/rate-limits",1],
 ["Practice: an eval set for your project","Write 30 to 50 real cases with the expected answer, grade them in code or with a calibrated judge, and run them after every change.","practice","Your repo","",6],
 ["Project: a support agent ready for production","Tools, guardrails, logs, cost per ticket, an eval in GitHub Actions and Docker (see the portfolio projects below).","project","Your repo","",20],
 ["Project: a documented model migration","Move one of your projects to a newer model or SDK version with an eval, a canary and a CHANGELOG entry with the numbers.","project","Your repo","",6]]'::jsonb);

-- Digital Marketing ---------------------------------------------------------------------
select pg_temp.track('mk','mk-foundations','Marketing foundations: funnel, channels and analytics','beginner',
 'The base every digital marketing interview checks: how customers are found, converted and measured.',
 'Explain the funnel and the main channels, set up and read Google Analytics 4, and build a KPI sheet a manager can use.',1,'[
 ["HubSpot Academy courses","Free courses on inbound marketing, content, e-mail and social media, with certificates.","learn","HubSpot Academy","https://academy.hubspot.com/courses",6],
 ["Set up Google Analytics 4","Create a property, add the tag and check that data arrives.","learn","Google Analytics Help","https://support.google.com/analytics/answer/9304153",2],
 ["Google Analytics demo account","Explore real GA4 data from the Google Merchandise Store: channels, pages, conversions.","practice","Google Analytics Help","https://support.google.com/analytics/answer/6367342",3],
 ["Google Analytics certification","The free official course and exam.","learn","Google Skillshop","https://skillshop.withgoogle.com/",6],
 ["Practice: a marketing KPI sheet","In Google Sheets or Excel, track sessions, leads, cost, conversion rate, cost per lead and revenue per channel over 8 weeks of sample data, with one chart per KPI.","practice","Your sheet","",3]]'::jsonb);
select pg_temp.track('mk','mk-acquisition','Acquisition: SEO, paid search and paid social','intermediate',
 'The channels that bring visitors and leads, and how to work each one.',
 'Audit a site for SEO, plan a Google Ads campaign, set up paid social and read the results of each channel.',2,'[
 ["SEO Starter Guide","Google’s own guide: how search works, titles, content, links and what to avoid.","learn","Google Search Central","https://developers.google.com/search/docs/fundamentals/seo-starter-guide",3],
 ["Beginner’s Guide to SEO","Keyword research, on-page, technical SEO and links, step by step.","learn","Moz","https://moz.com/beginners-guide-to-seo",6],
 ["Search Console Help","Read the queries, pages and indexing reports of a site.","learn","Google","https://support.google.com/webmasters",2],
 ["Google Ads Help","Campaign types, keywords, bidding and conversion tracking.","learn","Google","https://support.google.com/google-ads",4],
 ["Google Ads certifications", "Free official courses and exams (Search, Display, Video, Measurement) on Skillshop: recruiters look for them on junior CVs.", "certification", "Google Skillshop", "https://skillshop.withgoogle.com/", 8],
 ["Meta Blueprint","Free courses on Facebook and Instagram advertising.","learn","Meta","https://www.facebook.com/business/learn",5],
 ["Practice: an SEO audit of a real site","Pick a small site (a local business, an association), list its technical, content and link problems and write a prioritised plan.","practice","Your document","",6]]'::jsonb);
select pg_temp.track('mk','mk-analytics','Measurement, experiments and reporting','advanced',
 'What separates a marketer who reports from one who decides: clean data, tests and clear dashboards.',
 'Query marketing data with SQL, size and read an A/B test, and publish a dashboard that answers a business question.',3,'[
 ["Market research for marketers", "HelloKhedma course: study design, interviews, questionnaires, sampling and margin of error, cross-tabs and a report that leads to a decision, for chargé d’études roles.", "learn", "HelloKhedma", "", 8],
 ["Intro to SQL","Select, filter, join and aggregate: enough to query marketing data.","learn","Kaggle Learn","https://www.kaggle.com/learn/intro-to-sql",4],
 ["GA4 e-commerce sample dataset","A real anonymised GA4 export of the Google Merchandise Store in BigQuery, free with the sandbox.","practice","Google Analytics","https://developers.google.com/analytics/bigquery/web-ecommerce-demo-dataset",5],
 ["A/B test sample size calculator","How many visitors a test needs before its result means anything.","practice","Evan Miller","https://www.evanmiller.org/ab-testing/sample-size.html",1],
 ["Looker Studio Help","Connect GA4 and Sheets, build charts and filters, share a report.","learn","Google","https://support.google.com/looker-studio",3],
 ["Project: a campaign performance dashboard","A Looker Studio report with the funnel, cost per lead and conversion by channel, and three written recommendations.","project","Your report","",10]]'::jsonb);

-- Financial Analyst ---------------------------------------------------------------------
select pg_temp.track('fa','fa-foundations','Finance foundations: accounting and the three statements','beginner',
 'The base every finance interview checks: how a company records its activity and how to read its accounts.',
 'Read an income statement, a balance sheet and a cash flow statement, explain how they link, and compute the ratios a manager asks for.',1,'[
 ["Principles of Financial Accounting","Free open textbook: the accounting cycle, the three statements, receivables, inventory and long-term assets.","learn","OpenStax","https://openstax.org/details/books/principles-financial-accounting",15],
 ["Finance and capital markets","Free video lessons on accounting, the financial statements, interest and valuation.","learn","Khan Academy","https://www.khanacademy.org/economics-finance-domain/core-finance",8],
 ["Excel essentials for analysts","Formulas, lookups, pivot tables and charts: the tool every finance team works in.","learn","Microsoft Support","https://support.microsoft.com/en-us/office/excel-video-training-9bc05390-e94c-46af-a5b3-d7c22f6990bb",4],
 ["Practice: read a real annual report","Download the latest annual report (a 10-K on EDGAR, or a European company’s universal registration document) of a company you know and write one page: growth, margins, cash flow and debt.","practice","SEC EDGAR","https://www.sec.gov/edgar/search/",3]]'::jsonb);
select pg_temp.track('fa','fa-modeling','Financial modelling and valuation','intermediate',
 'The technical core of analyst roles: models that forecast a business and the methods that value it.',
 'Build a linked three-statement model in Excel, value a company with a DCF and multiples, and defend your assumptions.',2,'[
 ["Free financial modelling courses","Introductory courses on Excel, accounting and modelling, with certificates.","learn","Corporate Finance Institute","https://corporatefinanceinstitute.com/collections/free-courses/",6],
 ["Principles of Finance","Free open textbook: time value of money, NPV and IRR, cost of capital and company valuation.","learn","OpenStax","https://openstax.org/details/books/principles-finance",15],
 ["Finance Theory I","MIT course with lecture videos and notes: present value, capital budgeting, CAPM and the cost of capital.","learn","MIT OpenCourseWare","https://ocw.mit.edu/courses/15-401-finance-theory-i-fall-2008/",20],
 ["Valuation data by industry","Cost of capital, betas and multiples by industry, updated every January, free.","practice","NYU Stern (Aswath Damodaran)","https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datacurrent.html",2],
 ["Project: a three-statement model and DCF of a listed company","Five years of history from the annual reports, a five-year forecast, a DCF with a sensitivity table and a one-page recommendation (see the portfolio projects below).","project","Your model","",15]]'::jsonb);
select pg_temp.track('fa','fa-fpa','FP&A, reporting and business partnering','advanced',
 'What finance teams do every month: budgets, forecasts, variance analysis and reports that lead to decisions.',
 'Build a budget and a rolling forecast, explain budget vs actual with price, volume and mix, and publish a monthly finance dashboard.',3,'[
 ["Principles of Managerial Accounting","Free open textbook: cost behaviour, budgets, standard costs and variances, performance measurement.","learn","OpenStax","https://openstax.org/details/books/principles-managerial-accounting",12],
 ["Intro to SQL","Select, filter, join and aggregate: enough to pull finance data from a database yourself.","learn","Kaggle Learn","https://www.kaggle.com/learn/intro-to-sql",4],
 ["Power BI financial sample","A sample workbook of sales, costs and profit by segment and country, to build a finance dashboard.","practice","Microsoft Learn","https://learn.microsoft.com/en-us/power-bi/create-reports/sample-financial-download",3],
 ["FRED economic data","Interest rates, inflation and growth series, to ground the assumptions of a forecast.","practice","Federal Reserve Bank of St. Louis","https://fred.stlouisfed.org/",2],
 ["Project: a budget vs actual pack","A monthly pack in Power BI or Excel: P&L against budget and last year, a variance bridge, a rolling forecast and three written comments.","project","Your report","",10]]'::jsonb);

-- Product Owner -----------------------------------------------------------------------
select pg_temp.track('po','po-foundations','Product Owner foundations: Scrum, the backlog and user stories','beginner',
 'What every Product Owner interview checks first: how Scrum works and how a backlog turns needs into work.',
 'Explain the Product Owner’s accountabilities in Scrum, write user stories with acceptance criteria and order a backlog.',1,'[
 ["The Scrum Guide","The official guide (13 pages): roles, events, artifacts and what the Product Owner is accountable for.","learn","Scrum.org","https://scrumguides.org/scrum-guide.html",2],
 ["Agile & Scrum","HelloKhedma course: Scrum roles and events, estimation, Kanban and the metrics teams use, with exercises.","learn","HelloKhedma","",6],
 ["Requirements & user stories","HelloKhedma course: needs, user stories, acceptance criteria in Given / When / Then, and backlog refinement.","learn","HelloKhedma","",6],
 ["Backlog, user stories and prioritisation", "HelloKhedma course: a healthy backlog, slicing stories, acceptance criteria, refinement, and prioritising with RICE, MoSCoW and Kano.", "learn", "HelloKhedma", "", 4],
 ["Practice: write the backlog of an app you use","Pick an app you use every day: write 3 epics and 12 user stories with acceptance criteria, then order them and say why.","practice","Your notes","",4],
 ["Professional Scrum Product Owner I (PSPO I)","The best-known Product Owner certification: an online exam, no course required.","certification","Scrum.org","https://www.scrum.org/assessments/professional-scrum-product-owner-i-certification",20,false]]'::jsonb);
select pg_temp.track('po','po-discovery','Product discovery, prioritisation and metrics','intermediate',
 'How good Product Owners decide what to build: talking to users, choosing with a method, and checking the result in the data.',
 'Run user interviews, prioritise with RICE or MoSCoW, define success metrics and read them yourself with SQL.',2,'[
 ["Product discovery and user research", "HelloKhedma course: interviews that do not lead, jobs to be done, opportunity trees and testing assumptions before building.", "learn", "HelloKhedma", "", 4],
 ["User interviews","How to prepare, run and analyse interviews with users without leading them.","learn","Nielsen Norman Group","https://www.nngroup.com/articles/user-interviews/",2],
 ["Intro to SQL","Select, filter, join and aggregate: enough to answer your own product questions in the database.","learn","Kaggle Learn","https://www.kaggle.com/learn/intro-to-sql",4],
 ["Statistics & A/B testing","HelloKhedma course: averages, variation, significance and how to read an A/B test without fooling yourself.","learn","HelloKhedma","",6],
 ["Product metrics and experiments", "HelloKhedma course: North Star and input metrics, funnels, retention cohorts, OKRs and A/B tests in practice.", "learn", "HelloKhedma", "", 4],
 ["A/B test sample size calculator","How many users a test needs before its result means anything.","practice","Evan Miller","https://www.evanmiller.org/ab-testing/sample-size.html",1],
 ["Project: a product case study","Five user interviews, a prioritised backlog and a one-page roadmap for a real app (see the portfolio projects below).","project","Your case study","",15]]'::jsonb);
select pg_temp.track('po','po-delivery','Roadmaps, stakeholders and delivery','advanced',
 'The day-to-day of a senior Product Owner: a roadmap people trust, stakeholders who agree on priorities, and releases that move a metric.',
 'Build an outcome-based roadmap, run a sprint review that leads to decisions, and report the value delivered.',3,'[
 ["Roadmaps, stakeholders and delivery", "HelloKhedma course: vision, outcome roadmaps, saying no, the Product Owner in Scrum events and release forecasts.", "learn", "HelloKhedma", "", 4],
 ["Evidence-Based Management guide","Scrum.org’s guide to measuring value: current value, time to market, ability to innovate.","learn","Scrum.org","https://www.scrum.org/resources/evidence-based-management-guide",2],
 ["Excel for analysis","HelloKhedma course: lookups, pivot tables and charts, for release reports and business cases.","learn","HelloKhedma","",6],
 ["Practice: turn a feature list into an outcome roadmap","Take 10 feature requests, group them under 3 outcomes with a metric each, and place them in Now / Next / Later.","practice","Your roadmap","",3],
 ["Project: a release plan and a stakeholder update","A release plan for one quarter, the risks and dependencies, and the one-page update you would send to sponsors.","project","Your plan","",10]]'::jsonb);

-- Project Manager ---------------------------------------------------------------------
select pg_temp.track('pm','pm-foundations','Project management foundations: scope, plan, budget and risks','beginner',
 'The base every project manager interview checks: how to frame a project and plan it so it can be followed.',
 'Write a project charter, break the work down, build a Gantt chart with the critical path, a budget and a risk log.',1,'[
 ["Project management guide","Free guides on project phases, charters, planning, risk and status reports.","learn","Atlassian","https://www.atlassian.com/work-management/project-management",4],
 ["Project planning: scope, schedule and critical path", "HelloKhedma course: charter, WBS, estimates, dependencies, the critical path, the Gantt chart and the baseline.", "learn", "HelloKhedma", "", 4],
 ["Project budget, cost control and earned value", "HelloKhedma course: cost estimates, contingency, tracking actuals and earned value (CPI, SPI, EAC).", "learn", "HelloKhedma", "", 4],
 ["Risks, issues and change control", "HelloKhedma course: the risk register, scoring and responses, issues and escalation, change requests and the people side of change.", "learn", "HelloKhedma", "", 4],
 ["Excel for analysis","HelloKhedma course: formulas, lookups, pivot tables and charts: the tool for plans, budgets and logs.","learn","HelloKhedma","",6],
 ["BPMN & process mapping","HelloKhedma course: map how work flows today and after the project, to agree on the scope.","learn","HelloKhedma","",5],
 ["Practice: plan a project you know","A move, an event or a small app: write the scope, a work breakdown, a Gantt chart in Excel, a budget and five risks with their responses.","practice","Your plan","",4],
 ["Certified Associate in Project Management (CAPM)","PMI’s entry-level certification: no project experience needed, 23 hours of training.","certification","PMI","https://www.pmi.org/certifications/certified-associate-capm",40,false]]'::jsonb);
select pg_temp.track('pm','pm-agile','Agile and hybrid delivery','intermediate',
 'Most IT projects mix a fixed plan with agile teams: how to run both and report on them.',
 'Run a project with Scrum or Kanban teams inside a milestone plan, and report progress with a dashboard.',2,'[
 ["Agile & Scrum","HelloKhedma course: Scrum roles and events, estimation, Kanban and the metrics teams use, with exercises.","learn","HelloKhedma","",6],
 ["The Kanban Guide","The short official guide to Kanban: visualise work, limit work in progress, measure flow.","learn","ProKanban.org","https://kanbanguides.org/english/",1],
 ["Requirements & user stories","HelloKhedma course: gather needs and turn them into user stories the team can deliver.","learn","HelloKhedma","",6],
 ["Power BI & DAX","HelloKhedma course: build the dashboard a steering committee reads: progress, budget, risks.","learn","HelloKhedma","",8],
 ["PMI Agile Certified Practitioner (PMI-ACP)","PMI’s agile certification, for people already working in agile teams: about 2 years of agile experience and 21 hours of training. Later than PSM I or CAPM.","certification","PMI","https://www.pmi.org/certifications/agile-acp",50,false],
 ["Project: a project status dashboard","A one-page Power BI or Excel dashboard for a real or sample project: milestones, budget used, top risks and decisions needed.","project","Your dashboard","",10]]'::jsonb);
select pg_temp.track('pm','pm-certification','Certifications and larger projects','advanced',
 'What senior project manager offers ask for: a recognised certification and experience with budgets, vendors and change.',
 'Prepare a PMP, PRINCE2 or PSM certification, and lead the people side of change on a larger project.',3,'[
 ["Stakeholders, communication and steering", "HelloKhedma course: RACI, the communication plan, honest status reports, steering committees, closing a project, and PMP / PRINCE2 in short.", "learn", "HelloKhedma", "", 4],
 ["Professional Scrum Master I (PSM I)","An online exam on Scrum, no course required: proof that you can run agile teams.","certification","Scrum.org","https://www.scrum.org/assessments/professional-scrum-master-i-certification",15,false],
 ["Project Management Professional (PMP)","The global reference certification: 3 to 5 years of leading projects and 35 hours of training required.","certification","PMI","https://www.pmi.org/certifications/project-management-pmp",80,false],
 ["PRINCE2 Foundation","The process-based method common in the UK, Europe and public projects. Take the current version, PRINCE2 7; the certificate is renewed every 3 years.","certification","PeopleCert","https://www.peoplecert.org/browse-certifications/project-programme-and-portfolio-management/PRINCE2-2/PRINCE2-7-foundation-3579",30,false],
 ["PM² methodology","The European Commission’s project management method, open to all: a guide and ready-to-use templates, useful for European institutions and public-sector projects.","learn","European Commission","https://pm2.europa.eu/pm2-methodologies/pm2-project-management_en",6],
 ["Project: a full plan for a real initiative","A charter, plan, budget, risk log, RACI and communication plan for a real initiative of an association or company you know (see the portfolio projects below).","project","Your plan","",15]]'::jsonb);

-- GRC Analyst -------------------------------------------------------------------------
select pg_temp.track('grc','grc-foundations','GRC foundations: security basics, risks and controls','beginner',
 'What every GRC interview checks first: the basics of information security, how a risk is assessed and how a control reduces it.',
 'Explain confidentiality, integrity and availability, assess a risk (likelihood × impact), link it to controls and keep a risk register.',1,'[
 ["Security and GRC foundations", "HelloKhedma course: the CIA triad, controls, governance roles, NIST CSF 2.0, security policies and the GRC analyst’s week.", "learn", "HelloKhedma", "", 4],
 ["NIST Cybersecurity Framework 2.0","The free framework most GRC teams map to: Govern, Identify, Protect, Detect, Respond, Recover.","learn","NIST","https://www.nist.gov/cyberframework",4],
 ["SecNumacadémie","The free online course of the French national cybersecurity agency (ANSSI): the basics of security, with a certificate.","learn","ANSSI","https://secnumacademie.gouv.fr/",20],
 ["Incident management & ITIL","HelloKhedma course: incidents, problems, changes and SLAs: the IT processes that security controls rely on.","learn","HelloKhedma","",6],
 ["Excel for analysis","HelloKhedma course: lookups, conditional formatting and pivot tables, for risk registers and control matrices.","learn","HelloKhedma","",6],
 ["IT risk management", "HelloKhedma course: scoring risks, the risk register, treatment and residual risk, appetite, supplier risk and business continuity.", "learn", "HelloKhedma", "", 4],
 ["Practice: a risk register for a small company","For a small company you know (a shop, an agency): list 10 assets, 10 risks with likelihood and impact, and one control for each.","practice","Your register","",4],
 ["ISO/IEC 27001 Foundation", "The entry certification most asked for in French GRC offers: the vocabulary, clauses and Annex A of ISO 27001, one short exam, no experience needed.", "certification", "PECB", "https://pecb.com/", 15, false],
 ["CompTIA Security+","The best-known entry-level security certification internationally: threats, controls, risk and compliance. In France, ISO 27001 Foundation (above) is asked for more often.","certification","CompTIA","https://www.comptia.org/certifications/security",60,false],
 ["Microsoft Security, Compliance and Identity Fundamentals (SC-900)", "Free learning paths and a short exam on Microsoft 365 and Azure security and compliance (Entra ID, Purview, Defender), the tools most French companies use.", "certification", "Microsoft Learn", "https://learn.microsoft.com/en-us/credentials/certifications/security-compliance-and-identity-fundamentals/", 10, false]]'::jsonb);
select pg_temp.track('grc','grc-standards','Standards and regulations: ISO 27001, GDPR, NIS2 and DORA','intermediate',
 'The texts GRC offers name: the ISO 27001 management system, personal data protection and the new European rules for critical sectors and finance.',
 'Explain the ISO 27001 clauses and Annex A, keep a GDPR record of processing, and say which obligations NIS2 and DORA add.',2,'[
 ["ISO/IEC 27001","The official page of the standard: what an information security management system (ISMS) is and how certification works.","learn","ISO","https://www.iso.org/standard/27001",2],
 ["ISO 27001 and audits in practice", "HelloKhedma course: the ISMS clauses, Annex A, the statement of applicability, evidence, internal and certification audits, and SOC 2.", "learn", "HelloKhedma", "", 4],
 ["GDPR text, article by article","The regulation with its recitals, easy to search: principles, rights, records, data protection impact assessments.","learn","Intersoft Consulting","https://gdpr-info.eu/",4],
 ["NIS2 directive","The European Commission’s page on NIS2: which organisations it covers and what it requires.","learn","European Commission","https://digital-strategy.ec.europa.eu/en/policies/nis2-directive",2],
 ["GDPR, NIS2 and DORA for analysts", "HelloKhedma course: GDPR in operations, DPIAs and breaches, NIS2 duties, DORA for financial entities, and turning rules into controls and evidence.", "learn", "HelloKhedma", "", 4],
 ["BPMN & process mapping","HelloKhedma course: map a process to see where a control belongs and who performs it.","learn","HelloKhedma","",5],
 ["SQL for data jobs","HelloKhedma course: query user lists, access rights and logs yourself to gather audit evidence.","learn","HelloKhedma","",6],
 ["Project: an ISO 27001 gap assessment","Compare a real or sample organisation with the ISO 27001 controls and write the action plan (see the portfolio projects below).","project","Your assessment","",15]]'::jsonb);
select pg_temp.track('grc','grc-audit','Audits, third parties and certifications','advanced',
 'What senior GRC offers ask for: running audits, assessing suppliers and the cloud, reporting to management, and a recognised certification.',
 'Plan and run an IT audit, assess a supplier and a cloud service, report risks with a dashboard, and prepare CISA, CRISC, CISM or an ISO 27001 Lead certification.',3,'[
 ["Cloud fundamentals with AWS","HelloKhedma course: shared responsibility, identities and access, logs: what an auditor checks in the cloud.","learn","HelloKhedma","",8],
 ["Power BI & DAX","HelloKhedma course: build the risk and compliance dashboard a management committee reads.","learn","HelloKhedma","",8],
 ["Practice: a supplier security questionnaire","Write 20 questions to assess a SaaS supplier (access, encryption, backups, incidents, certifications), then answer them for a service you use from its public trust page.","practice","Your questionnaire","",3],
 ["ISO/IEC 27001 Lead Implementer","The certification to run an ISO 27001 project: five days of training and an exam, common in GRC consulting offers.","certification","PECB","https://pecb.com/",40,false],
 ["ISO/IEC 27001 Lead Auditor","The certification to audit an ISMS, often named in French GRC consulting offers: five days with the exam. Without experience you pass the exam first and get the full title after 5 years of work and 300 hours of audits.","certification","PECB","https://pecb.com/en/education-and-certification-for-individuals/iso-iec-27001/iso-iec-27001-lead-auditor",40,false],
 ["ISO/IEC 27005 Risk Manager","Three days on information security risk management, with an exam: a good match with EBIOS RM, the French method.","certification","PECB","https://pecb.com/en/education-and-certification-for-individuals/iso-iec-27005/iso-iec-27005-risk-manager",24,false],
 ["Certified Information Systems Auditor (CISA)","The reference certification for IT auditors; experience is needed for the title, not for the exam.","certification","ISACA","https://www.isaca.org/credentialing/cisa",120,false],
 ["Certified in Risk and Information Systems Control (CRISC)","ISACA’s certification for IT risk managers.","certification","ISACA","https://www.isaca.org/credentialing/crisc",100,false],
 ["Certified Information Security Manager (CISM)","ISACA’s certification for future security managers: the exam is open to all, the title needs 5 years of experience.","certification","ISACA","https://www.isaca.org/credentialing/cism",100,false]]'::jsonb);

-- Sales ---------------------------------------------------------------------------------
select pg_temp.track('sales','sales-foundations','Sales foundations: customers, prospecting and the CRM','beginner',
 'The base of every sales job: who buys, why, and how to start conversations with the right people.',
 'Describe an ideal customer and its buyers, build a list of target accounts, write a prospecting sequence and log it all in a CRM.',1,'[
 ["Digital marketing foundations","HelloKhedma course: the funnel, customers and positioning, where every sale starts.","learn","HelloKhedma","",2],
 ["HubSpot Academy sales courses","Free courses on inbound sales, prospecting and sales enablement, with certificates.","learn","HubSpot Academy","https://academy.hubspot.com/courses",6],
 ["E-mail marketing, CRM and automation","HelloKhedma course: the CRM, lifecycle stages and lead scoring that sales teams work with every day.","learn","HelloKhedma","",2],
 ["Practice: an ideal customer profile and 30 target accounts","Pick a product you know, write its ideal customer profile and buyer personas, then list 30 real target companies and why each one fits.","practice","Your sheet","",4]]'::jsonb);
select pg_temp.track('sales','sales-deals','Discovery, negotiation and closing','intermediate',
 'What turns a meeting into a signed deal: questions, a clear value story, objections and negotiation.',
 'Run a discovery call that qualifies a deal (BANT or MEDDIC), answer the classic objections and negotiate without giving the price away.',2,'[
 ["Successful Negotiation: Essential Strategies and Skills","Course from the University of Michigan, free to audit: preparation, anchoring, concessions and closing.","learn","Coursera","https://www.coursera.org/learn/negotiation-skills",10],
 ["Program on Negotiation: free articles","Articles from Harvard Law School’s negotiation programme on price, objections and agreements that last.","learn","Harvard PON","https://www.pon.harvard.edu/blog/",3],
 ["Practice: a recorded mock discovery call","Record a 20-minute discovery call with a friend playing the buyer: open questions, pain, impact, budget, decision process; then score yourself.","practice","Your recording","",3],
 ["Practice: answer the ten classic objections","Write your answer to too expensive, no time, we already have a supplier, send me an e-mail and six more, then rehearse them out loud.","practice","Your document","",2]]'::jsonb);
select pg_temp.track('sales','sales-pipeline','Pipeline, forecast and key accounts','advanced',
 'What account executives and key account managers are judged on: a clean pipeline, a reliable forecast and growing accounts.',
 'Manage a pipeline in a CRM, forecast the quarter from it, and write a plan to grow a key account.',3,'[
 ["Salesforce Trailhead","Free modules on Sales Cloud: leads, opportunities, pipeline and reports, with badges recruiters recognise.","learn","Salesforce Trailhead","https://trailhead.salesforce.com/",8],
 ["HubSpot free CRM","Run a real pipeline: deals, stages, tasks and sequences, for free.","practice","HubSpot","https://www.hubspot.com/products/crm",3],
 ["Excel for analysis","HelloKhedma course: pivot tables and lookups for pipeline reports and forecasts.","learn","HelloKhedma","",4],
 ["Project: a pipeline analysis and next-quarter forecast","Win rates, sales cycle and a forecast from a real CRM dataset (see the portfolio projects below).","project","Your report","",10],
 ["Project: a key account plan","Priorities, buying committee, MEDDIC and a 90-day plan for a real company (see the portfolio projects below).","project","Your plan","",8]]'::jsonb);

-- =====================================================================================
-- HelloKhedma courses on the roadmaps (needs migration 20261109000600_step_course.sql). A step with a course opens our
-- course first (its outside resource stays as an extra). Matched on (track id, English step title), like the step ids.
-- =====================================================================================
update public.training_steps s set course_id = v.c from (values
  ('de-foundations','SQL basics','sql'), ('de-foundations','Advanced SQL: CTEs and window functions','sql'),
  ('de-foundations','Python tutorial','python'), ('de-foundations','pandas getting started','pandas'),
  ('de-foundations','Git fundamentals','git'),
  ('de-pipelines','Docker: get started','docker'), ('de-pipelines','Airflow tutorial','airflow'),
  ('de-pipelines','dbt Fundamentals','dbt'), ('de-pipelines','BigQuery sandbox','cloud-warehouses'),
  ('de-advanced','Spark quick start','spark'), ('de-advanced','Kafka quickstart','kafka'),
  ('ba-foundations','User stories','requirements'), ('ba-foundations','The Scrum Guide','agile-scrum'),
  ('ba-foundations','Jira and agile tutorials','agile-scrum'), ('ba-foundations','SQL practice','sql'),
  ('ba-process','BPMN overview','bpmn'), ('ba-process','Power BI documentation and training','power-bi'),
  ('as-foundations','Linux Journey','linux-bash'), ('as-foundations','OverTheWire: Bandit','linux-bash'),
  ('as-foundations','SQL basics','sql'), ('as-foundations','Incident management guide','itil-incidents'),
  ('as-monitoring','Prometheus: first steps','logs-monitoring'), ('as-monitoring','Grafana tutorials','logs-monitoring'),
  ('as-monitoring','Python tutorial','python'),
  ('as-advanced','SRE book: effective troubleshooting','itil-incidents'), ('as-advanced','SRE book: postmortem culture','itil-incidents'),
  ('da-foundations','Excel for analysts','excel'), ('da-foundations','Intro to SQL','sql'), ('da-foundations','Advanced SQL','sql'),
  ('da-foundations','Statistics and probability','statistics'), ('da-foundations','Data cleaning','pandas'),
  ('da-viz','pandas','pandas'), ('da-viz','Data visualization','bi-tools'), ('da-viz','Power BI','power-bi'),
  ('da-viz','DAX: measures, CALCULATE and time intelligence','dax'), ('da-viz','Tableau free training','bi-tools'),
  ('da-viz','Storytelling with Data','bi-tools'),
  ('do-foundations','Linux Journey','linux-bash'), ('do-foundations','Pro Git book','git'), ('do-foundations','Learn Git Branching','git'),
  ('do-delivery','Docker: get started','docker'), ('do-delivery','GitHub Actions documentation','ci-cd'),
  ('do-delivery','Kubernetes basics','kubernetes'),
  ('do-cloud','Terraform tutorials','terraform'), ('do-cloud','AWS Skill Builder','cloud-aws'),
  ('do-cloud','Prometheus: first steps','logs-monitoring'), ('do-cloud','SRE book: service level objectives','logs-monitoring'),
  ('ai-foundations','Anthropic courses: API fundamentals','ai-claude-api'), ('ai-foundations','Prompt engineering interactive tutorial','ai-prompting'),
  ('ai-foundations','Anthropic Python SDK','ai-claude-api'), ('ai-foundations','Structured outputs','ai-claude-api'),
  ('ai-build','Tool use overview','ai-tools-agents'), ('ai-build','MCP Python SDK','ai-tools-agents'),
  ('ai-build','Embeddings','ai-rag'), ('ai-build','pgvector','ai-rag'), ('ai-build','Citations','ai-rag'),
  ('ai-production','Prompt caching','ai-production'), ('ai-production','Rate limits','ai-production'),
  ('ai-production','Practice: an eval set for your project','ai-evals'),
  ('mk-foundations','HubSpot Academy courses','marketing-foundations'), ('mk-foundations','Set up Google Analytics 4','ga4'),
  ('mk-foundations','Google Analytics demo account','ga4'), ('mk-foundations','Google Analytics certification','ga4'),
  ('mk-acquisition','SEO Starter Guide','seo'), ('mk-acquisition','Beginner’s Guide to SEO','seo'),
  ('mk-acquisition','Search Console Help','seo'), ('mk-acquisition','Google Ads Help','paid-ads'),
  ('mk-acquisition','Meta Blueprint','paid-ads'),
  ('mk-analytics','Intro to SQL','sql'), ('mk-analytics','A/B test sample size calculator','statistics'),
  ('mk-analytics','Looker Studio Help','marketing-analytics'),
  ('fa-foundations','Principles of Financial Accounting','finance-foundations'), ('fa-foundations','Finance and capital markets','finance-foundations'),
  ('fa-foundations','Excel essentials for analysts','excel'),
  ('fa-modeling','Free financial modelling courses','financial-modeling'), ('fa-modeling','Principles of Finance','valuation'),
  ('fa-modeling','Finance Theory I','valuation'),
  ('fa-fpa','Principles of Managerial Accounting','fpa'), ('fa-fpa','Intro to SQL','sql'), ('fa-fpa','Power BI financial sample','power-bi'),
  ('po-foundations','The Scrum Guide','agile-scrum'), ('po-foundations','Agile & Scrum','agile-scrum'),
  ('po-foundations','Requirements & user stories','requirements'),
  ('po-discovery','Intro to SQL','sql'), ('po-discovery','Statistics & A/B testing','statistics'),
  ('po-discovery','A/B test sample size calculator','statistics'), ('po-delivery','Excel for analysis','excel'),
  ('pm-foundations','Excel for analysis','excel'), ('pm-foundations','BPMN & process mapping','bpmn'),
  ('pm-agile','Agile & Scrum','agile-scrum'), ('pm-agile','The Kanban Guide','agile-scrum'),
  ('pm-agile','Requirements & user stories','requirements'), ('pm-agile','Power BI & DAX','power-bi'),
  ('pm-certification','Professional Scrum Master I (PSM I)','agile-scrum'),
  ('grc-foundations','Incident management & ITIL','itil-incidents'), ('grc-foundations','Excel for analysis','excel'),
  ('grc-standards','BPMN & process mapping','bpmn'), ('grc-standards','SQL for data jobs','sql'),
  ('grc-audit','Cloud fundamentals with AWS','cloud-aws'), ('grc-audit','Power BI & DAX','power-bi'),
  ('as-cib','Financial products for CIB support','cib-products'), ('as-cib','Interest rate swaps explained','cib-products'),
  ('as-cib','Trade lifecycle, systems and risk in CIB','cib-trade-lifecycle'),
  ('sales-foundations','Digital marketing foundations','marketing-foundations'),
  ('sales-foundations','E-mail marketing, CRM and automation','email-crm'), ('sales-pipeline','Excel for analysis','excel'),
  ('sales-foundations','HubSpot Academy sales courses','sales-prospecting'),
  ('sales-foundations','Practice: an ideal customer profile and 30 target accounts','sales-prospecting'),
  ('sales-deals','Practice: a recorded mock discovery call','sales-discovery'),
  ('sales-deals','Successful Negotiation: Essential Strategies and Skills','sales-negotiation'),
  ('sales-deals','Program on Negotiation: free articles','sales-negotiation'),
  ('sales-deals','Practice: answer the ten classic objections','sales-negotiation'),
  ('sales-pipeline','Salesforce Trailhead','sales-pipeline'), ('sales-pipeline','HubSpot free CRM','sales-pipeline'),
  ('po-foundations','Backlog, user stories and prioritisation','po-backlog'),
  ('po-discovery','Product discovery and user research','po-discovery'),
  ('po-discovery','Product metrics and experiments','po-metrics'),
  ('po-delivery','Roadmaps, stakeholders and delivery','po-roadmap'),
  ('pm-foundations','Project planning: scope, schedule and critical path','pm-planning'),
  ('pm-foundations','Project budget, cost control and earned value','pm-budget'),
  ('pm-foundations','Risks, issues and change control','pm-risks'),
  ('pm-certification','Stakeholders, communication and steering','pm-stakeholders'),
  ('grc-foundations','Security and GRC foundations','grc-basics'),
  ('grc-foundations','IT risk management','grc-risk'),
  ('grc-standards','ISO 27001 and audits in practice','grc-iso27001'),
  ('grc-standards','GDPR, NIS2 and DORA for analysts','grc-regulations'),
  ('de-pipelines','Data modeling','data-modeling'),
  ('da-viz','Python essentials','python'),
  ('ba-foundations','Excel for analysis','excel'),
  ('ba-process','Data modeling','data-modeling'),
  ('do-cloud','Ansible and configuration management','ansible'),
  ('de-advanced','Azure data engineering: Data Factory, Databricks and Fabric','azure-data'),
  ('mk-analytics','Market research for marketers','market-research')
) as v(tid, title, c)
where s.id = md5(v.tid || ':' || v.title)::uuid;

-- =====================================================================================
-- French texts (shown when the interface is French). Needs migration 20261029000200_content_fr.sql.
-- Rows are matched on their English title (the id key): when you rename an English title, update it here too.
-- Resources: [english title, french title, french description]; tips: [english, french].
-- Steps: [english title, french title, french description]. Use ’ for apostrophes (never a straight quote).
-- Skill keywords and job titles stay English (CV matching and offer search rely on them).
-- =====================================================================================
update public.career_paths p set name_fr = v.n, blurb_fr = v.b
from (values
  ('de', 'Data Engineer', 'Pipelines, entrepôts de données, cloud'),
  ('ba', 'Business Analyst', 'Besoins, processus, parties prenantes'),
  ('as', 'Support applicatif', 'Incidents, supervision, run'),
  ('da', 'Data Analyst', 'Analyses, tableaux de bord, storytelling'),
  ('do', 'DevOps Engineer', 'CI/CD, conteneurs, cloud, automatisation'),
  ('ai', 'AI Engineer', 'Applications LLM, agents, RAG, évaluations'),
  ('mk', 'Marketing digital', 'SEO, publicité, analytics, campagnes'),
  ('fa', 'Analyste financier', 'Modélisation, FP&A, reporting, valorisation'),
  ('po', 'Product Owner', 'Backlog, découverte, roadmap, livraison'),
  ('pm', 'Chef de projet', 'Planning, risques, budget, parties prenantes'),
  ('grc', 'Analyste GRC', 'Risques cyber, ISO 27001, RGPD, audits'),
  ('sales', 'Commercial', 'Prospection, ventes B2B, grands comptes, CRM')
) as v(id, n, b)
where p.id = v.id;

create or replace function pg_temp.res_fr(p text, k public.resource_kind, items jsonb)
returns void language sql as $$
  update public.path_resources r
  set title_fr = x.e->>1, description_fr = nullif(coalesce(x.e->>2, ''), '')
  from jsonb_array_elements(items) as x(e)
  where r.id = md5(p || ':' || k::text || ':' || (x.e->>0))::uuid;
$$;

create or replace function pg_temp.track_fr(tid text, ttl text, summ text, outc text, steps jsonb)
returns void language sql as $$
  update public.training_tracks set title_fr = ttl, summary_fr = summ, outcome_fr = outc where id = tid;
  update public.training_steps s
  set title_fr = x.e->>1, description_fr = nullif(coalesce(x.e->>2, ''), '')
  from jsonb_array_elements(steps) as x(e)
  where s.id = md5(tid || ':' || (x.e->>0))::uuid;
$$;

-- Data Engineer ---------------------------------------------------------------
select pg_temp.res_fr('de','tool','[
 ["PostgreSQL / DuckDB","PostgreSQL / DuckDB","Pratiquer gratuitement en local"],["Airflow or Dagster","Airflow ou Dagster","Orchestration"],
 ["dbt Core","dbt Core","Transformations et tests"],["Docker","Docker","Environnements reproductibles"],
 ["GitHub","GitHub","Portfolio de projets de pipelines"]]'::jsonb);
select pg_temp.res_fr('de','tip','[
 ["Build one end-to-end project: API, storage, transform, dashboard. Document it in the README.","Réalisez un projet de bout en bout : API, stockage, transformation, tableau de bord. Documentez-le dans le README."],
 ["Show data quality checks and tests; recruiters look for reliability, not only tools.","Montrez vos contrôles de qualité et vos tests : les recruteurs cherchent de la fiabilité, pas seulement des outils."],
 ["Quantify results on your CV: rows per day, runtime cut, cost saved.","Chiffrez vos résultats sur le CV : lignes par jour, temps d’exécution réduit, coûts économisés."]]'::jsonb);

-- Business Analyst ---------------------------------------------------------------
select pg_temp.res_fr('ba','tool','[
 ["Jira + Confluence","Jira + Confluence","Backlog et documentation"],["Miro / draw.io","Miro / draw.io","Ateliers et schémas de flux"],
 ["Power BI","Power BI","Montrer l’impact avec des données"],["Excel","Excel","Analyse rapide et prototypage"],
 ["Figma","Figma","Lire et commenter des maquettes"]]'::jsonb);
select pg_temp.res_fr('ba','tip','[
 ["Prepare two STAR stories: a requirement conflict you solved and a process you improved.","Préparez deux histoires STAR : un conflit sur un besoin que vous avez résolu et un processus que vous avez amélioré."],
 ["Show you can talk to both business and tech: plain words first, then precise ones.","Montrez que vous savez parler au métier comme à la technique : des mots simples d’abord, puis des termes précis."],
 ["Bring a sample artifact: a BPMN diagram or a user story set from a personal project.","Apportez un exemple de livrable : un diagramme BPMN ou un lot de user stories issu d’un projet personnel."]]'::jsonb);

-- Application Support ------------------------------------------------------------
select pg_temp.res_fr('as','tool','[
 ["ServiceNow / Jira Service Management","ServiceNow / Jira Service Management","Gestion des tickets"],["Grafana / Kibana","Grafana / Kibana","Supervision et logs"],
 ["Postman","Postman","Tester des API pendant un diagnostic"],["Bash + SQL","Bash + SQL","La boîte à outils quotidienne d’investigation"],
 ["Splunk","Splunk","Courant dans les grandes entreprises"]]'::jsonb);
select pg_temp.res_fr('as','tip','[
 ["Describe an incident end to end: symptom, diagnosis, fix, prevention. That is the interview.","Racontez un incident de bout en bout : symptôme, diagnostic, correction, prévention. C’est tout l’entretien."],
 ["Mention calm under pressure and clear written updates; they matter as much as technical skill.","Parlez de votre calme sous pression et de communications écrites claires : elles comptent autant que la technique."],
 ["Automate one repetitive task with a script and put it on your CV.","Automatisez une tâche répétitive avec un script et mettez-la sur votre CV."]]'::jsonb);

-- Data Analyst ------------------------------------------------------------------------
select pg_temp.res_fr('da','tool','[
 ["Power BI / Tableau","Power BI / Tableau","Tableaux de bord"],["Excel / Google Sheets","Excel / Google Sheets","Analyse rapide"],
 ["Jupyter","Jupyter","Notebooks d’exploration"],["Metabase / Looker Studio","Metabase / Looker Studio","Reporting gratuit"],
 ["Kaggle / data.gouv.fr","Kaggle / data.gouv.fr","Jeux de données publics pour vos projets"]]'::jsonb);
select pg_temp.res_fr('da','tip','[
 ["Publish 2 or 3 dashboards on public data, each answering a clear business question.","Publiez 2 ou 3 tableaux de bord sur des données publiques, chacun répondant à une question métier claire."],
 ["Lead with the insight, then the method; recruiters skim.","Commencez par l’enseignement, puis la méthode : les recruteurs lisent en diagonale."],
 ["Practise explaining a metric definition out loud: it is a classic interview test.","Entraînez-vous à expliquer à voix haute la définition d’un indicateur : c’est un test classique en entretien."]]'::jsonb);

-- Learning tracks: Data Engineer ---------------------------------------------------
select pg_temp.track_fr('de-foundations','Fondamentaux : SQL, Python, Git',
 'La boîte à outils que chaque entretien de data engineer vérifie en premier.',
 'Interroger et transformer des données en SQL, écrire des scripts Python propres et tout versionner avec Git.','[
 ["SQL basics","Les bases du SQL","Sélectionner, filtrer, joindre et agréger avec des leçons interactives."],
 ["Advanced SQL: CTEs and window functions","SQL avancé : CTE et fonctions de fenêtrage","Fonctions analytiques, données imbriquées et structure des requêtes."],
 ["Python tutorial","Tutoriel Python","Le parcours officiel : structures de données, modules, erreurs, fichiers."],
 ["pandas getting started","Premiers pas avec pandas","Charger, nettoyer, remodeler et exporter des données tabulaires."],
 ["Git fundamentals","Les fondamentaux de Git","Commits, branches et pull requests."],
 ["Practice: clean a messy CSV and load it into PostgreSQL","Pratique : nettoyer un CSV désordonné et le charger dans PostgreSQL","Choisissez un jeu de données public, scriptez le nettoyage en Python, chargez-le dans Postgres et committez avec un README."]]'::jsonb);
select pg_temp.track_fr('de-pipelines','Pipelines et orchestration',
 'Passer des scripts à des pipelines planifiés, testés et reproductibles.',
 'Construire un pipeline ELT planifié avec un entrepôt de données, des modèles dbt et des tests.','[
 ["Docker: get started","Docker : premiers pas","Des conteneurs pour des pipelines locaux reproductibles."],
 ["Airflow tutorial","Tutoriel Airflow","Écrire votre premier DAG : tâches, planification et dépendances."],
 ["dbt Fundamentals","Les fondamentaux de dbt","Modèles, tests, documentation et déploiement."],
 ["BigQuery sandbox","Bac à sable BigQuery","Charger des données dans un entrepôt cloud sans carte bancaire."],
 ["Data Engineering Zoomcamp","Data Engineering Zoomcamp","Cours gratuit par projets : Docker, Postgres, orchestration, dbt, Spark et Kafka. À suivre en parallèle ou à la place des étapes ci-dessus."],
 ["Data modeling", "Modélisation des données", "Cours HelloKhedma : schémas en étoile, faits et dimensions, dimensions à évolution lente et data vault : les questions de conception d’entrepôt de tout entretien data engineer."]]'::jsonb);
select pg_temp.track_fr('de-advanced','Passage à l’échelle, streaming et certification',
 'Ce qui sépare un portfolio junior d’un profil qu’on embauche.',
 'Concevoir des pipelines fiables, expliquer vos arbitrages et l’appuyer par un projet et une certification cloud.','[
 ["Spark quick start","Démarrage rapide Spark","DataFrames et SQL sur un moteur distribué."],
 ["Kafka quickstart","Démarrage rapide Kafka","Topics, producteurs et consommateurs."],
 ["Designing Data-Intensive Applications","Designing Data-Intensive Applications","Livre de référence sur le stockage, la réplication et le streaming. Lisez les chapitres dont vous avez besoin."],
 ["Portfolio project: end-to-end pipeline","Projet portfolio : pipeline de bout en bout","Ingérez une API publique chaque jour, orchestrez-la, transformez avec dbt, ajoutez des tests de données et un tableau de bord. Notez vos arbitrages."],
 ["Cloud data engineer certification","Certification data engineer cloud","Pour les profils expérimentés : Google Professional Data Engineer (Google conseille au moins 3 ans en data, dont un an sur Google Cloud) ; AWS Data Engineer Associate est l’équivalent AWS. Pour un premier poste data, commencez par la certification de niveau associé ci-dessus."],
 ["Associate data engineer certification (Databricks or Microsoft Fabric)", "Certification data engineer de niveau associé (Databricks ou Microsoft Fabric)", "La première certification à viser en France : Databricks Certified Data Engineer Associate, ou Fabric Data Engineer Associate (DP-700) de Microsoft pour les entreprises sur Azure. Accessible après cette feuille de route."],
 ["Azure data engineering: Data Factory, Databricks and Fabric", "Data engineering sur Azure : Data Factory, Databricks et Fabric", "Cours HelloKhedma : ADLS, pipelines Data Factory, Databricks et Delta, Microsoft Fabric, identités et coûts : le cloud que demandent la plupart des offres data en France."]]'::jsonb);

-- Learning tracks: Business Analyst ------------------------------------------------
select pg_temp.track_fr('ba-foundations','Les bases de l’analyse métier',
 'Les besoins, les user stories et le vocabulaire agile utilisés dans toutes les équipes.',
 'Recueillir des besoins et écrire des user stories claires avec leurs critères d’acceptation.','[
 ["User stories","User stories","Écrire des stories avec un qui, un quoi et un pourquoi clairs."],
 ["The Scrum Guide","Le Guide Scrum","La source de référence, courte, sur les rôles et les événements Scrum."],
 ["Jira and agile tutorials","Tutoriels Jira et agilité","Epics, stories, tableaux et workflows."],
 ["SQL practice","Pratique du SQL","Vérifier les besoins sur des données réelles."],
 ["Practice: write 10 user stories for an app you use","Pratique : écrire 10 user stories pour une application que vous utilisez","Avec des critères d’acceptation et un backlog priorisé."],
 ["Excel for analysis", "Excel pour l’analyse", "Cours HelloKhedma : recherches, tableaux croisés dynamiques et graphiques : l’outil des BA pour vérifier les données et partager les besoins."]]'::jsonb);
select pg_temp.track_fr('ba-process','Modélisation des processus et reporting',
 'Montrer comment le travail circule aujourd’hui, où il bloque et quels changements en valent la peine.',
 'Cartographier les processus actuels et cibles et chiffrer l’impact dans un rapport.','[
 ["BPMN overview","Introduction à BPMN","La notation des événements, tâches et passerelles."],
 ["Practice: model a process in draw.io","Pratique : modéliser un processus dans draw.io","Dessinez le flux actuel d’un processus que vous connaissez et repérez les points de friction."],
 ["Power BI documentation and training","Documentation et formation Power BI","Construire un rapport à partir de données Excel ou SQL."],
 ["Practice: as-is, to-be and gap list","Pratique : existant, cible et liste des écarts","Rédigez une proposition d’évolution de processus d’une page avec les KPI attendus."],
 ["Data modeling", "Modélisation des données", "Cours HelloKhedma : entités, relations et clés, pour lire un modèle de données et discuter avec les équipes data de ce qu’un besoin demande."]]'::jsonb);
select pg_temp.track_fr('ba-advanced','Étude de cas et certification',
 'La preuve que vous savez mener un besoin de l’idée à la livraison.',
 'Présenter un dossier de besoins complet et détenir une certification reconnue.','[
 ["Case study: full requirements pack","Étude de cas : dossier de besoins complet","Cartographie des parties prenantes, flux BPMN, user stories, critères d’acceptation et KPI pour un projet réaliste."],
 ["IIBA entry-level certification (ECBA)","Certification IIBA de premier niveau (ECBA)","Facultative : connue dans certaines entreprises internationales, moins demandée en France que les certifications Scrum comme PSPO I. Vérifiez les conditions d’examen actuelles sur le site de l’IIBA."],
 ["Professional Scrum certification","Certification Professional Scrum","Facultative, sauf si les postes visés mentionnent Product Owner ou Scrum."],
 ["Practice: interview stories","Pratique : histoires pour l’entretien","Préparez deux histoires STAR et présentez votre étude de cas à voix haute."]]'::jsonb);

-- Learning tracks: Application Support ---------------------------------------------
select pg_temp.track_fr('as-foundations','Linux, SQL et bases des incidents',
 'La boîte à outils quotidienne d’un analyste support N1/N2.',
 'Naviguer sur un serveur Linux, lire des logs, interroger une base de données et suivre un processus d’incident.','[
 ["Linux Journey","Linux Journey","Des leçons Linux accessibles aux débutants."],
 ["OverTheWire: Bandit","OverTheWire : Bandit","Apprendre le shell en résolvant de petits défis."],
 ["SQL basics","Les bases du SQL","Sélectionner, filtrer, joindre et agréger."],
 ["Incident management guide","Guide de la gestion des incidents","Niveaux de gravité, rôles, communication et escalade."]]'::jsonb);
select pg_temp.track_fr('as-monitoring','Supervision, API et automatisation',
 'Repérer les problèmes avant les utilisateurs et arrêter de répéter le travail manuel.',
 'Lire des tableaux de bord et des logs, tester des API et automatiser une tâche récurrente.','[
 ["Prometheus: first steps","Prometheus : premiers pas","Métriques, cibles et requêtes."],
 ["Grafana tutorials","Tutoriels Grafana","Construire des tableaux de bord et des alertes."],
 ["Postman Learning Center","Postman Learning Center","Envoyer des requêtes, inspecter les réponses, écrire des tests simples."],
 ["Python tutorial","Tutoriel Python","Assez de Python pour automatiser des contrôles et analyser des logs."],
 ["Practice: log summary script","Pratique : script de synthèse de logs","Écrivez un script Bash ou Python qui parcourt un fichier de logs et compte les erreurs par type."]]'::jsonb);
select pg_temp.track_fr('as-advanced','Fiabilité et certification',
 'Passer de la correction des incidents à leur prévention.',
 'Piloter un incident, rédiger un post-mortem sans reproche et détenir une certification ITIL.','[
 ["SRE book: effective troubleshooting","Livre SRE : un diagnostic efficace","Une méthode systématique pour diagnostiquer les problèmes de production."],
 ["SRE book: postmortem culture","Livre SRE : la culture du post-mortem","Rédiger des post-mortems sans reproche qui mènent à des changements."],
 ["Project: runbook and post-mortem","Projet : runbook et post-mortem","Cassez volontairement une petite application Docker, supervisez-la avec Grafana, puis rédigez le runbook et un post-mortem."],
 ["ITIL 4 Foundation","ITIL 4 Foundation","Vérifiez les détails actuels de l’examen auprès de l’organisme de certification."]]'::jsonb);
select pg_temp.track_fr('as-cib','Support applicatif en banque d’investissement (BFI)',
 'Ce que vérifient les entretiens de support applicatif en BFI : les produits financiers, le parcours d’une opération dans les systèmes, et la gestion des incidents quand les traders attendent.',
 'Expliquer les principaux produits de marché et leurs flux, suivre une opération de la saisie au règlement, et raconter trois incidents en BFI.','[
 ["Financial products for CIB support","Les produits financiers pour le support en BFI","Cours HelloKhedma : marché monétaire et pensions, obligations, change, swaps, futures, options, CDS et produits structurés, pour les entretiens de support."],
 ["Trade lifecycle, systems and risk in CIB","Cycle de vie des opérations, systèmes et risques en BFI","Cours HelloKhedma : données statiques et de marché, interfaces Murex et Calypso, SWIFT, règlement, marges, batch de fin de journée, EMIR et gestion des incidents."],
 ["Interest rate swaps explained","Les swaps de taux expliqués","Une explication simple des swaps, de leurs jambes et de leurs usages (en anglais)."],
 ["Practice: tell the journey of one trade","Pratique : raconter le parcours d’une opération","Choisissez un swap de change ou un swap de taux et écrivez, en une page, son parcours du front au back : systèmes, messages, dates, montants et ce qui peut mal tourner à chaque étape."],
 ["Practice: three CIB incident stories","Pratique : trois histoires d’incidents en BFI","Préparez trois histoires STAR (situation, tâche, action, résultat) avec heures et montants : une opération absente en aval, un saut de P&L dû aux données de marché, un batch de fin de journée en retard."]]'::jsonb);

-- Learning tracks: Data Analyst ------------------------------------------------------
select pg_temp.track_fr('da-foundations','SQL, statistiques et données propres',
 'Répondre correctement aux questions métier avant de les rendre jolies.',
 'Interroger des données en SQL, les nettoyer et utiliser des statistiques simples pour étayer une conclusion.','[
 ["Excel for analysts","Excel pour l’analyste","Recherches, tableaux croisés dynamiques, sommes conditionnelles et données propres : encore l’outil quotidien de la plupart des analystes."],
 ["Intro to SQL","Introduction au SQL","Sélectionner, filtrer, joindre et agréger."],
 ["Advanced SQL","SQL avancé","CTE et fonctions de fenêtrage pour l’analyse."],
 ["Statistics and probability","Statistiques et probabilités","Distributions, échantillonnage, intervalles de confiance et tests."],
 ["Data cleaning","Nettoyage de données","Valeurs manquantes, mise à l’échelle, dates à parser et textes incohérents."],
 ["Practice: analyse a public dataset in SQL","Pratique : analyser un jeu de données public en SQL","Choisissez un jeu de données, écrivez 5 questions métier et répondez-y avec des requêtes."]]'::jsonb);
select pg_temp.track_fr('da-viz','Python, BI et storytelling visuel',
 'Transformer une analyse en quelque chose sur quoi un manager peut agir.',
 'Construire des tableaux de bord qui mènent à une décision et les expliquer clairement.','[
 ["pandas","pandas","Manipuler et résumer des données en Python."],
 ["Data visualization","Visualisation de données","Des graphiques qui montrent la bonne comparaison."],
 ["Power BI","Power BI","Choisissez Power BI ou Tableau et tenez-vous-en à un seul. Documentation et formation Power BI."],
 ["DAX: measures, CALCULATE and time intelligence","DAX : mesures, CALCULATE et intelligence temporelle","Les formules derrière chaque rapport Power BI : contexte de filtre, CALCULATE, comparaison à l’année précédente, classement."],
 ["Tableau free training","Formation gratuite Tableau","L’alternative si vos employeurs cibles utilisent Tableau."],
 ["Storytelling with Data","Storytelling with Data","Épurer les graphiques, guider l’attention, commencer par l’enseignement."],
 ["Python essentials", "Les bases de Python", "Cours HelloKhedma : variables, listes, fonctions, fichiers et erreurs : le Python qu’il faut avant pandas."]]'::jsonb);
select pg_temp.track_fr('da-advanced','Portfolio et certification',
 'Les preuves valent mieux que les promesses. Livrez trois petits projets terminés.',
 'Présenter des tableaux de bord sur des données publiques et détenir une certification reconnue.','[
 ["Portfolio: three dashboards on public data","Portfolio : trois tableaux de bord sur des données publiques","Chacun répond à une question métier claire et se termine par une recommandation."],
 ["Google Data Analytics Certificate","Google Data Analytics Certificate","Certificat professionnel accessible aux débutants. Les heures sont approximatives et dépendent de votre rythme."],
 ["Microsoft Power BI Data Analyst (PL-300)","Microsoft Power BI Data Analyst (PL-300)","Reconnue si vous avez choisi Power BI."],
 ["Practice: SQL and metric definition drills","Pratique : exercices de SQL et de définition d’indicateurs","Définissez à voix haute la conversion, la rétention et le churn, puis écrivez le SQL de chacun."]]'::jsonb);

-- DevOps Engineer ------------------------------------------------------------------------
select pg_temp.res_fr('do','tool','[
 ["GitHub Actions / GitLab CI","GitHub Actions / GitLab CI","Pipelines de build, de test et de déploiement"],["Docker","Docker","Empaqueter les applications en images"],
 ["Kubernetes + Helm","Kubernetes + Helm","Faire tourner des conteneurs à grande échelle"],["Terraform","Terraform","Infrastructure as Code"],
 ["Prometheus + Grafana","Prometheus + Grafana","Métriques, tableaux de bord et alertes"]]'::jsonb);
select pg_temp.res_fr('do','tip','[
 ["Build one project end to end: a small API in Docker, a CI/CD pipeline, infrastructure in Terraform and a dashboard. Link it on your CV.","Construisez un projet de bout en bout : une petite API dans Docker, un pipeline CI/CD, l’infrastructure en Terraform et un tableau de bord. Mettez le lien sur votre CV."],
 ["Talk about incidents you handled and what you automated afterwards; DevOps interviews test judgement as much as tools.","Parlez des incidents que vous avez gérés et de ce que vous avez automatisé ensuite : les entretiens DevOps testent le jugement autant que les outils."],
 ["Quantify your impact: deployment time cut, releases per week, incidents avoided, cloud costs saved.","Chiffrez votre impact : temps de déploiement réduit, livraisons par semaine, incidents évités, coûts cloud économisés."]]'::jsonb);

-- Learning tracks: DevOps Engineer --------------------------------------------------
select pg_temp.track_fr('do-foundations','Linux, Git, réseau et scripts',
 'La base quotidienne de tout poste DevOps et cloud.',
 'Travailler à l’aise sur un serveur Linux, tout versionner avec Git, comprendre le trajet des requêtes et automatiser de petites tâches.','[
 ["Linux Journey","Linux Journey","Des leçons Linux accessibles aux débutants."],
 ["OverTheWire: Bandit","OverTheWire : Bandit","Apprendre le shell en résolvant de petits défis."],
 ["Pro Git book","Le livre Pro Git","Chapitres 1 à 3 : les bases et les branches."],
 ["Learn Git Branching","Learn Git Branching","Exercices interactifs sur les branches, les fusions et les rebases."],
 ["Cloudflare Learning Center","Cloudflare Learning Center","Comment fonctionnent DNS, HTTP, TLS, la répartition de charge et les CDN."]]'::jsonb);
select pg_temp.track_fr('do-delivery','Conteneurs, CI/CD et Kubernetes',
 'Livrer des applications comme les équipes modernes : en conteneurs, via un pipeline, sur un cluster.',
 'Conteneuriser une application, la construire et la tester dans un pipeline et la déployer sur Kubernetes.','[
 ["Docker: get started","Docker : premiers pas","Images, conteneurs, volumes et Compose."],
 ["GitHub Actions documentation","Documentation GitHub Actions","Workflows, jobs, secrets et environnements."],
 ["Kubernetes basics","Les bases de Kubernetes","Déployer, exposer, faire évoluer et mettre à jour une application sur un cluster."],
 ["Project: ship a containerised API","Projet : livrer une API conteneurisée","Conteneurisez une petite API, ajoutez un pipeline qui teste et construit l’image, et déployez-la sur un cluster kind local."]]'::jsonb);
select pg_temp.track_fr('do-cloud','Cloud, Infrastructure as Code et fiabilité',
 'Gérer une vraie infrastructure depuis du code et la garder en bonne santé.',
 'Créer une infrastructure cloud avec Terraform depuis un pipeline, la superviser avec des SLO et détenir une certification reconnue.','[
 ["Terraform tutorials","Tutoriels Terraform","Bien démarrer avec Terraform sur AWS, Azure ou Google Cloud."],
 ["AWS Skill Builder","AWS Skill Builder","Des cours gratuits sur les fondamentaux du cloud, dont Cloud Practitioner Essentials."],
 ["Prometheus: first steps","Prometheus : premiers pas","Métriques, cibles et requêtes."],
 ["SRE book: service level objectives","Livre SRE : les objectifs de niveau de service","Définir SLI, SLO et budgets d’erreur."],
 ["Project: infrastructure as code","Projet : infrastructure as code","Créez les ressources cloud de votre API avec Terraform depuis un pipeline, avec un état distant, un tableau de bord et une alerte."],
 ["AWS Certified Cloud Practitioner or CKA","AWS Certified Cloud Practitioner ou CKA","Pour un premier poste : AWS Cloud Practitioner couvre les fondamentaux du cloud en un examen. La CKA (administration Kubernetes, CNCF) est plus difficile et vaut le coup une fois que vous gérez des clusters ; voir l’étape suivante."],
 ["Associate cloud or Kubernetes certification (AZ-104, AWS Solutions Architect or CKA)", "Certification cloud ou Kubernetes de niveau associé (AZ-104, AWS Solutions Architect ou CKA)", "Avec un peu d’expérience, les certifications que demandent le plus les offres DevOps : Azure Administrator (AZ-104), AWS Solutions Architect Associate, ou la Certified Kubernetes Administrator de la CNCF (un examen pratique)."],
 ["Ansible and configuration management", "Ansible et la gestion de configuration", "Cours HelloKhedma : inventaires, playbooks, rôles, Vault et exécutions sûres : l’outil de configuration que demandent la plupart des offres DevOps en France, à côté de Terraform."]]'::jsonb);

-- AI Engineer ----------------------------------------------------------------------------
select pg_temp.res_fr('ai','tool','[
 ["Claude API + Python SDK","Claude API + SDK Python","Construire des fonctionnalités avec Claude : messages, streaming, outils, sorties structurées"],
 ["Claude Code","Claude Code","Un agent de code pour le terminal, l’IDE et le bureau"],
 ["pgvector","pgvector","La recherche vectorielle dans PostgreSQL, pour le RAG"],
 ["FastAPI","FastAPI","Un petit backend qui garde la clé API et appelle le modèle"],
 ["MCP (Model Context Protocol)","MCP (Model Context Protocol)","Brancher des outils et des sources de données prêts à l’emploi sur un agent"]]'::jsonb);
select pg_temp.res_fr('ai','tip','[
 ["Show numbers, not demos: an eval set, the score, the cost per task and the limits in every project README.","Montrez des chiffres, pas des démos : un jeu d’évaluation, le score, le coût par tâche et les limites dans le README de chaque projet."],
 ["Build one project with Derja, French and Arabic users in mind: few candidates in Europe can show that, and Tunisian clients need it.","Construisez un projet pensé pour des utilisateurs en derja, en français et en arabe : peu de candidats en Europe peuvent le montrer, et les clients tunisiens en ont besoin."],
 ["In interviews, tell the story of a mistake the model made, how you measured it and how you fixed it.","En entretien, racontez une erreur du modèle, comment vous l’avez mesurée et comment vous l’avez corrigée."]]'::jsonb);

-- Learning tracks: AI Engineer -----------------------------------------------------------
select pg_temp.track_fr('ai-foundations','Les bases des LLM, le prompting et l’API Claude',
 'Comment fonctionnent les LLM, comment écrire des prompts pour une application et comment appeler Claude en Python en toute sécurité.',
 'Expliquer les tokens, le coût et les hallucinations, écrire un system prompt avec des exemples et construire une petite application Python qui renvoie un JSON fiable.','[
 ["Anthropic courses: API fundamentals","Cours Anthropic : les fondamentaux de l’API","Des notebooks gratuits d’Anthropic : premiers appels, messages, modèles et paramètres."],
 ["Prompt engineering interactive tutorial","Tutoriel interactif de prompt engineering","Des chapitres d’exercices sur les prompts clairs, les rôles, les exemples et la prévention des hallucinations."],
 ["Anthropic Python SDK","Le SDK Python d’Anthropic","Lisez le README et lancez les exemples : client, streaming, erreurs et nouvelles tentatives."],
 ["Structured outputs","Les sorties structurées","Obtenir un JSON qui suit votre schéma, et savoir ce que le schéma ne garantit pas."],
 ["Project: a ticket classifier for Derja, French and Arabic","Projet : un classifieur de tickets en derja, français et arabe","Classez 30 messages de support réalistes en ticket JSON, avec un petit jeu de test et le coût par message dans le README."]]'::jsonb);
select pg_temp.track_fr('ai-build','Outils, agents et RAG',
 'Donner au modèle vos fonctions et vos données : tool use, MCP, embeddings et réponses sourcées.',
 'Construire une boucle d’agent avec des budgets et un assistant RAG qui cite ses sources et dit quand il ne sait pas.','[
 ["Tool use overview","Présentation du tool use","Définir des outils, faire tourner la boucle, renvoyer les résultats et les erreurs."],
 ["MCP Python SDK","Le SDK Python de MCP","Écrire un petit serveur MCP et le connecter à un client."],
 ["Embeddings","Les embeddings","Ce que sont les embeddings et où les obtenir (Claude n’a pas d’endpoint d’embeddings)."],
 ["pgvector","pgvector","Stocker des embeddings dans PostgreSQL, les rechercher et les indexer."],
 ["Citations","Les citations","Des réponses qui citent les passages dont elles viennent."],
 ["Claude cookbooks","Les Claude cookbooks","Des notebooks commentés sur le RAG, le tool use, les agents et l’évaluation, à lire et à adapter."],
 ["Project: a documentation assistant with citations","Projet : un assistant de documentation avec citations","Un RAG sur une documentation publique, avec les sources, une réponse « je ne sais pas » et un jeu d’évaluation (voir les projets de portfolio plus bas)."]]'::jsonb);
select pg_temp.track_fr('ai-production','Évaluation, production et maintenance',
 'Mesurer la qualité, faire tourner la fonctionnalité en production en toute sécurité et la garder fonctionnelle quand les modèles changent.',
 'Livrer une fonctionnalité IA avec une évaluation en CI, des logs, des budgets, un canary et un retour arrière, puis la migrer vers un nouveau modèle sans la casser.','[
 ["Prompt caching","Le prompt caching","Réduire le coût et la latence sur la partie fixe du prompt, et vérifier que cela fonctionne."],
 ["Rate limits","Les limites de débit","Comment fonctionnent les limites et que faire quand vous les atteignez."],
 ["Practice: an eval set for your project","Pratique : un jeu d’évaluation pour votre projet","Écrivez 30 à 50 cas réels avec la réponse attendue, notez-les en code ou avec un juge calibré, et relancez-les après chaque changement."],
 ["Project: a support agent ready for production","Projet : un agent de support prêt pour la production","Outils, garde-fous, logs, coût par ticket, une évaluation dans GitHub Actions et Docker (voir les projets de portfolio plus bas)."],
 ["Project: a documented model migration","Projet : une migration de modèle documentée","Passez l’un de vos projets à un modèle ou à une version de SDK plus récents avec une évaluation, un canary et une entrée de CHANGELOG avec les chiffres."]]'::jsonb);

-- Digital Marketing ---------------------------------------------------------------------
select pg_temp.res_fr('mk','tool','[
 ["Google Analytics 4","Google Analytics 4","Mesurer le trafic, les conversions et le tunnel ; un compte de démonstration gratuit pour s’entraîner"],
 ["Google Search Console","Google Search Console","Voir comment un site apparaît dans Google : requêtes, pages, indexation"],
 ["Google Ads + Meta Ads Manager","Google Ads + Meta Ads Manager","Lancer et lire des campagnes de référencement payant et de publicité sur les réseaux sociaux"],
 ["HubSpot or Brevo","HubSpot ou Brevo","CRM, e-mails et marketing automation, avec des offres gratuites"],
 ["Looker Studio + Google Sheets","Looker Studio + Google Sheets","Un reporting gratuit : connecter GA4 et un tableur, construire un tableau de bord"]]'::jsonb);
select pg_temp.res_fr('mk','tip','[
 ["Build one public case study: a real website or campaign, the goal, what you changed and the numbers before and after.","Construisez une étude de cas publique : un vrai site ou une vraie campagne, l’objectif, ce que vous avez changé et les chiffres avant et après."],
 ["Learn to read the funnel: impressions, clicks, sessions, leads, sales. Interviews test whether you know which metric answers which question.","Apprenez à lire le tunnel : impressions, clics, sessions, leads, ventes. Les entretiens vérifient que vous savez quel indicateur répond à quelle question."],
 ["Take the free Google Analytics and Google Ads certifications (Skillshop) and add them to your CV and LinkedIn.","Passez les certifications gratuites Google Analytics et Google Ads (Skillshop) et ajoutez-les à votre CV et à LinkedIn."]]'::jsonb);

-- Learning tracks: Digital Marketing ----------------------------------------------------
select pg_temp.track_fr('mk-foundations','Les bases du marketing : tunnel, canaux et analytics',
 'La base que vérifie tout entretien en marketing digital : comment les clients sont trouvés, convertis et mesurés.',
 'Expliquer le tunnel et les principaux canaux, configurer et lire Google Analytics 4, et construire un tableau d’indicateurs utile à un manager.','[
 ["HubSpot Academy courses","Les cours HubSpot Academy","Des cours gratuits sur l’inbound marketing, le contenu, l’e-mail et les réseaux sociaux, avec certificats."],
 ["Set up Google Analytics 4","Configurer Google Analytics 4","Créer une propriété, ajouter la balise et vérifier que les données arrivent."],
 ["Google Analytics demo account","Le compte de démonstration Google Analytics","Explorer de vraies données GA4 du Google Merchandise Store : canaux, pages, conversions."],
 ["Google Analytics certification","La certification Google Analytics","Le cours et l’examen officiels, gratuits."],
 ["Practice: a marketing KPI sheet","Pratique : un tableau d’indicateurs marketing","Dans Google Sheets ou Excel, suivez sessions, leads, coût, taux de conversion, coût par lead et chiffre d’affaires par canal sur 8 semaines de données d’exemple, avec un graphique par indicateur."]]'::jsonb);
select pg_temp.track_fr('mk-acquisition','Acquisition : SEO, référencement payant et réseaux sociaux',
 'Les canaux qui apportent visiteurs et leads, et comment travailler chacun.',
 'Auditer le SEO d’un site, préparer une campagne Google Ads, mettre en place de la publicité sur les réseaux sociaux et lire les résultats de chaque canal.','[
 ["SEO Starter Guide","Le guide de démarrage SEO","Le guide de Google lui-même : le fonctionnement de la recherche, les titres, le contenu, les liens et ce qu’il faut éviter."],
 ["Beginner’s Guide to SEO","Le guide du SEO pour débutants","Recherche de mots-clés, optimisation des pages, SEO technique et liens, étape par étape."],
 ["Search Console Help","L’aide de Search Console","Lire les rapports de requêtes, de pages et d’indexation d’un site."],
 ["Google Ads Help","L’aide de Google Ads","Types de campagnes, mots-clés, enchères et suivi des conversions."],
 ["Meta Blueprint","Meta Blueprint","Des cours gratuits sur la publicité Facebook et Instagram."],
 ["Practice: an SEO audit of a real site","Pratique : l’audit SEO d’un vrai site","Choisissez un petit site (un commerce local, une association), listez ses problèmes techniques, de contenu et de liens, et écrivez un plan par priorité."],
 ["Google Ads certifications", "Les certifications Google Ads", "Cours et examens officiels gratuits (Search, Display, Vidéo, Mesure) sur Skillshop : les recruteurs les cherchent sur les CV juniors."]]'::jsonb);
select pg_temp.track_fr('mk-analytics','Mesure, tests et reporting',
 'Ce qui distingue le marketeur qui rapporte de celui qui décide : des données propres, des tests et des tableaux de bord clairs.',
 'Interroger des données marketing en SQL, dimensionner et lire un test A/B, et publier un tableau de bord qui répond à une question métier.','[
 ["Intro to SQL","Introduction au SQL","Sélectionner, filtrer, joindre et agréger : de quoi interroger des données marketing."],
 ["GA4 e-commerce sample dataset","Le jeu de données e-commerce GA4","Un vrai export GA4 anonymisé du Google Merchandise Store dans BigQuery, gratuit avec le bac à sable."],
 ["A/B test sample size calculator","Le calculateur de taille d’échantillon d’un test A/B","Combien de visiteurs il faut à un test avant que son résultat veuille dire quelque chose."],
 ["Looker Studio Help","L’aide de Looker Studio","Connecter GA4 et Sheets, construire graphiques et filtres, partager un rapport."],
 ["Project: a campaign performance dashboard","Projet : un tableau de bord de performance des campagnes","Un rapport Looker Studio avec le tunnel, le coût par lead et la conversion par canal, et trois recommandations écrites."],
 ["Market research for marketers", "Les études de marché pour le marketing", "Cours HelloKhedma : conception d’une étude, entretiens, questionnaires, échantillonnage et marge d’erreur, tris croisés et un rapport qui mène à une décision, pour les postes de chargé d’études."]]'::jsonb);

-- Financial Analyst ---------------------------------------------------------------------
select pg_temp.res_fr('fa','tool','[
 ["Excel","Excel","Modèles, budgets et analyses : l’outil principal de l’analyste (recherches, tableaux croisés dynamiques, tables de données, raccourcis)"],
 ["Power BI or Tableau","Power BI ou Tableau","Tableaux de bord financiers : compte de résultat par activité, budget contre réel, indicateurs"],
 ["SAP or Oracle ERP","Un ERP SAP ou Oracle","D’où viennent les données comptables : grand livre, centres de coûts, commandes"],
 ["Anaplan, Pigment or Adaptive Planning","Anaplan, Pigment ou Adaptive Planning","Des outils EPM pour les budgets et les prévisions dans les grandes entreprises"],
 ["SEC EDGAR + annual reports","SEC EDGAR + rapports annuels","Les publications gratuites des sociétés cotées, pour s’entraîner à l’analyse et à la valorisation sur de vrais chiffres"]]'::jsonb);
select pg_temp.res_fr('fa','tip','[
 ["Build one public model: a listed company’s three statements and a DCF, with the source of each assumption written next to it.","Construisez un modèle public : les trois états financiers d’une société cotée et un DCF, avec la source de chaque hypothèse écrite à côté."],
 ["Interviews test the basics every time: walk through the three statements, say how a 10 rise in depreciation flows through them, and walk through a DCF.","Les entretiens vérifient toujours les bases : présenter les trois états financiers, dire comment une hausse de 10 des amortissements les traverse, et dérouler un DCF."],
 ["End every analysis with what the manager should do, not only the numbers: business partnering is what gets analysts promoted.","Terminez chaque analyse par ce que le manager doit faire, pas seulement par les chiffres : c’est le business partnering qui fait progresser un analyste."]]'::jsonb);

-- Learning tracks: Financial Analyst ----------------------------------------------------
select pg_temp.track_fr('fa-foundations','Les bases de la finance : la comptabilité et les trois états financiers',
 'La base que vérifie tout entretien en finance : comment une entreprise enregistre son activité et comment lire ses comptes.',
 'Lire un compte de résultat, un bilan et un tableau des flux de trésorerie, expliquer leurs liens, et calculer les ratios qu’un manager demande.','[
 ["Principles of Financial Accounting","Principles of Financial Accounting (OpenStax)","Un manuel ouvert et gratuit, en anglais : le cycle comptable, les trois états financiers, les créances, les stocks et les immobilisations."],
 ["Finance and capital markets","Finance et marchés de capitaux","Des leçons vidéo gratuites, en anglais, sur la comptabilité, les états financiers, les intérêts et la valorisation."],
 ["Excel essentials for analysts","Les bases d’Excel pour l’analyste","Formules, recherches, tableaux croisés dynamiques et graphiques : l’outil de toutes les équipes finance."],
 ["Practice: read a real annual report","Pratique : lire un vrai rapport annuel","Téléchargez le dernier rapport annuel (un 10-K sur EDGAR, ou le document d’enregistrement universel d’une société européenne) d’une entreprise que vous connaissez et écrivez une page : croissance, marges, trésorerie et dette."]]'::jsonb);
select pg_temp.track_fr('fa-modeling','Modélisation financière et valorisation',
 'Le cœur technique des postes d’analyste : des modèles qui projettent une activité et les méthodes qui la valorisent.',
 'Construire sous Excel un modèle à trois états liés, valoriser une entreprise par DCF et par multiples, et défendre ses hypothèses.','[
 ["Free financial modelling courses","Cours gratuits de modélisation financière","Des cours d’introduction, en anglais, à Excel, à la comptabilité et à la modélisation, avec certificats."],
 ["Principles of Finance","Principles of Finance (OpenStax)","Un manuel ouvert et gratuit, en anglais : valeur temps de l’argent, VAN et TRI, coût du capital et valorisation d’entreprise."],
 ["Finance Theory I","Finance Theory I (MIT)","Un cours du MIT avec vidéos et notes, en anglais : valeur actuelle, choix d’investissement, MEDAF et coût du capital."],
 ["Valuation data by industry","Données de valorisation par secteur","Coût du capital, bêtas et multiples par secteur, mis à jour chaque janvier, gratuits."],
 ["Project: a three-statement model and DCF of a listed company","Projet : un modèle à trois états et un DCF d’une société cotée","Cinq ans d’historique tirés des rapports annuels, cinq ans de prévisions, un DCF avec une table de sensibilité et une recommandation d’une page (voir les projets de portfolio plus bas)."]]'::jsonb);
select pg_temp.track_fr('fa-fpa','FP&A, reporting et business partnering',
 'Ce que font les équipes finance chaque mois : budgets, prévisions, analyse des écarts et reportings qui mènent à des décisions.',
 'Construire un budget et une prévision glissante, expliquer le budget contre le réel par les effets prix, volume et mix, et publier un tableau de bord financier mensuel.','[
 ["Principles of Managerial Accounting","Principles of Managerial Accounting (OpenStax)","Un manuel ouvert et gratuit, en anglais : comportement des coûts, budgets, coûts standards et écarts, mesure de la performance."],
 ["Intro to SQL","Introduction au SQL","Sélectionner, filtrer, joindre et agréger : de quoi extraire vous-même des données financières d’une base."],
 ["Power BI financial sample","L’exemple financier de Power BI","Un classeur d’exemple de ventes, coûts et marges par segment et par pays, pour construire un tableau de bord financier."],
 ["FRED economic data","Les données économiques FRED","Taux d’intérêt, inflation et croissance, pour appuyer les hypothèses d’une prévision."],
 ["Project: a budget vs actual pack","Projet : un reporting budget contre réel","Un reporting mensuel sous Power BI ou Excel : compte de résultat contre budget et année précédente, un pont des écarts, une prévision glissante et trois commentaires écrits."]]'::jsonb);

-- Product Owner -----------------------------------------------------------------------
select pg_temp.res_fr('po','tool','[
 ["Jira","Jira","Backlog, sprints et tableaux : l’outil où planifient la plupart des équipes produit"],
 ["Confluence or Notion","Confluence ou Notion","Les pages produit : vision, spécifications, décisions et notes de version au même endroit"],
 ["Figma","Figma","Consulter et commenter les écrans des designers ; esquisser un parcours vous-même"],
 ["Miro","Miro","Story maps, ateliers et tableaux de découverte avec l’équipe"],
 ["Mixpanel, Amplitude or GA4","Mixpanel, Amplitude ou GA4","L’analytics produit : tunnels, rétention et effet d’une mise en production"]]'::jsonb);
select pg_temp.res_fr('po','tip','[
 ["Show one product case study: the problem, what users told you, what you chose not to build and why, and what changed after release.","Montrez une étude de cas produit : le problème, ce que les utilisateurs vous ont dit, ce que vous avez choisi de ne pas faire et pourquoi, et ce qui a changé après la mise en production."],
 ["Interviews always ask how you say no: practise answering with a prioritisation method (RICE, MoSCoW) and a real example.","Les entretiens demandent toujours comment vous dites non : entraînez-vous à répondre avec une méthode de priorisation (RICE, MoSCoW) et un exemple réel."],
 ["Learn to read product data yourself (SQL, an analytics tool): a PO who checks the numbers earns the team’s trust.","Apprenez à lire vous-même les données produit (SQL, un outil d’analytics) : un PO qui vérifie les chiffres gagne la confiance de l’équipe."]]'::jsonb);

-- Project Manager ---------------------------------------------------------------------
select pg_temp.res_fr('pm','tool','[
 ["MS Project or Smartsheet","MS Project ou Smartsheet","Des plannings avec tâches, dépendances, jalons et chemin critique"],
 ["Jira","Jira","Les projets agiles : backlog, sprints, tableaux et rapports"],
 ["Excel","Excel","Budgets, plannings, registres des risques et des actions : toujours l’outil quotidien du chef de projet"],
 ["Power BI","Power BI","Un tableau de bord du portefeuille de projets : avancement, budget et risques pour le comité de pilotage"],
 ["Trello, Asana or Monday.com","Trello, Asana ou Monday.com","Des tableaux de tâches légers pour les petites équipes et les projets hors IT"]]'::jsonb);
select pg_temp.res_fr('pm','tip','[
 ["Bring one real plan to interviews: a project you ran (studies, an event, an association) with its scope, Gantt chart, budget and risk log.","Apportez un vrai planning en entretien : un projet que vous avez mené (études, événement, association) avec son périmètre, son Gantt, son budget et son registre des risques."],
 ["Recruiters ask for a certification more and more: CAPM or PSM I are within reach without experience, PMP or PRINCE2 later.","Les recruteurs demandent de plus en plus une certification : CAPM ou PSM I sont accessibles sans expérience, PMP ou PRINCE2 plus tard."],
 ["Talk about trade-offs, not tools: what you cut, delayed or escalated when time, budget or scope moved, and how you told the sponsor.","Parlez d’arbitrages, pas d’outils : ce que vous avez coupé, décalé ou remonté quand le délai, le budget ou le périmètre ont bougé, et comment vous l’avez dit au sponsor."]]'::jsonb);

-- Learning tracks: Product Owner --------------------------------------------------------
select pg_temp.track_fr('po-foundations','Les bases du Product Owner : Scrum, le backlog et les user stories',
 'Ce que vérifie d’abord tout entretien de Product Owner : comment fonctionne Scrum et comment un backlog transforme des besoins en travail.',
 'Expliquer les responsabilités du Product Owner dans Scrum, écrire des user stories avec critères d’acceptation et ordonner un backlog.','[
 ["The Scrum Guide","Le Guide Scrum","Le guide officiel (13 pages, aussi en français) : rôles, événements, artefacts et responsabilités du Product Owner."],
 ["Agile & Scrum","Agile et Scrum","Cours HelloKhedma : rôles et événements Scrum, estimation, Kanban et les indicateurs des équipes, avec exercices."],
 ["Requirements & user stories","Besoins et user stories","Cours HelloKhedma : besoins, user stories, critères d’acceptation en Étant donné / Quand / Alors, et affinage du backlog."],
 ["Practice: write the backlog of an app you use","Pratique : écrire le backlog d’une application que vous utilisez","Choisissez une application de votre quotidien : écrivez 3 epics et 12 user stories avec critères d’acceptation, puis ordonnez-les et justifiez."],
 ["Professional Scrum Product Owner I (PSPO I)","Professional Scrum Product Owner I (PSPO I)","La certification de Product Owner la plus connue : un examen en ligne, en anglais, sans formation obligatoire."],
 ["Backlog, user stories and prioritisation", "Backlog, user stories et priorisation", "Cours HelloKhedma : un backlog sain, découper les stories, critères d’acceptation, affinage, et prioriser avec RICE, MoSCoW et Kano."]]'::jsonb);
select pg_temp.track_fr('po-discovery','Découverte produit, priorisation et indicateurs',
 'Comment les bons Product Owners décident quoi construire : parler aux utilisateurs, choisir avec une méthode, vérifier le résultat dans les données.',
 'Mener des entretiens utilisateurs, prioriser avec RICE ou MoSCoW, définir des indicateurs de succès et les lire vous-même en SQL.','[
 ["User interviews","Les entretiens utilisateurs","Comment préparer, mener et analyser des entretiens avec des utilisateurs sans les influencer (en anglais)."],
 ["Intro to SQL","Introduction au SQL","Sélectionner, filtrer, joindre et agréger : de quoi répondre vous-même à vos questions produit dans la base."],
 ["Statistics & A/B testing","Statistiques et tests A/B","Cours HelloKhedma : moyennes, variation, significativité et comment lire un test A/B sans se tromper."],
 ["A/B test sample size calculator","Le calculateur de taille d’échantillon d’un test A/B","Combien d’utilisateurs il faut à un test avant que son résultat veuille dire quelque chose."],
 ["Project: a product case study","Projet : une étude de cas produit","Cinq entretiens utilisateurs, un backlog priorisé et une roadmap d’une page pour une vraie application (voir les projets de portfolio plus bas)."],
 ["Product discovery and user research", "Découverte produit et recherche utilisateur", "Cours HelloKhedma : des entretiens qui n’orientent pas, les jobs to be done, les arbres d’opportunités et tester ses hypothèses avant de construire."],
 ["Product metrics and experiments", "Indicateurs produit et expérimentation", "Cours HelloKhedma : North Star et leviers, entonnoirs, cohortes de rétention, OKR et tests A/B en pratique."]]'::jsonb);
select pg_temp.track_fr('po-delivery','Roadmaps, parties prenantes et livraison',
 'Le quotidien d’un Product Owner confirmé : une roadmap crédible, des parties prenantes d’accord sur les priorités, et des livraisons qui font bouger un indicateur.',
 'Construire une roadmap orientée résultats, animer une sprint review qui mène à des décisions, et rendre compte de la valeur livrée.','[
 ["Evidence-Based Management guide","Le guide Evidence-Based Management","Le guide de Scrum.org pour mesurer la valeur : valeur actuelle, délai de mise sur le marché, capacité à innover (en anglais)."],
 ["Excel for analysis","Excel pour l’analyse","Cours HelloKhedma : recherches, tableaux croisés dynamiques et graphiques, pour les bilans de livraison et les business cases."],
 ["Practice: turn a feature list into an outcome roadmap","Pratique : transformer une liste de fonctionnalités en roadmap orientée résultats","Prenez 10 demandes de fonctionnalités, regroupez-les sous 3 résultats avec un indicateur chacun, et placez-les en Maintenant / Ensuite / Plus tard."],
 ["Project: a release plan and a stakeholder update","Projet : un plan de livraison et un point aux parties prenantes","Un plan de livraison sur un trimestre, les risques et dépendances, et le point d’une page que vous enverriez aux sponsors."],
 ["Roadmaps, stakeholders and delivery", "Roadmaps, parties prenantes et livraison", "Cours HelloKhedma : vision, roadmaps par résultats, savoir dire non, le Product Owner dans les événements Scrum et les prévisions de release."]]'::jsonb);

-- Learning tracks: Project Manager ------------------------------------------------------
select pg_temp.track_fr('pm-foundations','Les bases de la gestion de projet : périmètre, planning, budget et risques',
 'La base que vérifie tout entretien de chef de projet : comment cadrer un projet et le planifier pour qu’il puisse être suivi.',
 'Rédiger une charte projet, découper le travail, construire un Gantt avec le chemin critique, un budget et un registre des risques.','[
 ["Project management guide","Le guide de la gestion de projet","Des guides gratuits, en anglais, sur les phases d’un projet, la charte, le planning, les risques et les points d’avancement."],
 ["Excel for analysis","Excel pour l’analyse","Cours HelloKhedma : formules, recherches, tableaux croisés dynamiques et graphiques, l’outil des plannings, budgets et registres."],
 ["BPMN & process mapping","BPMN et cartographie des processus","Cours HelloKhedma : cartographier le travail avant et après le projet, pour s’accorder sur le périmètre."],
 ["Practice: plan a project you know","Pratique : planifier un projet que vous connaissez","Un déménagement, un événement ou une petite application : écrivez le périmètre, un découpage du travail, un Gantt sous Excel, un budget et cinq risques avec leurs réponses."],
 ["Certified Associate in Project Management (CAPM)","Certified Associate in Project Management (CAPM)","La certification d’entrée du PMI : aucune expérience de projet exigée, 23 heures de formation."],
 ["Project planning: scope, schedule and critical path", "Planifier un projet : périmètre, planning et chemin critique", "Cours HelloKhedma : charte, WBS, estimations, dépendances, chemin critique, diagramme de Gantt et référence de base."],
 ["Project budget, cost control and earned value", "Budget projet, maîtrise des coûts et valeur acquise", "Cours HelloKhedma : estimation des coûts, provisions, suivi du réel et valeur acquise (IPC, IPD, EAC)."],
 ["Risks, issues and change control", "Risques, problèmes et maîtrise des changements", "Cours HelloKhedma : le registre des risques, cotation et réponses, problèmes et escalade, demandes de changement et accompagnement du changement."]]'::jsonb);
select pg_temp.track_fr('pm-agile','Livraison agile et hybride',
 'La plupart des projets IT mélangent un planning fixe et des équipes agiles : comment piloter les deux et en rendre compte.',
 'Piloter un projet avec des équipes Scrum ou Kanban à l’intérieur d’un planning à jalons, et suivre l’avancement avec un tableau de bord.','[
 ["Agile & Scrum","Agile et Scrum","Cours HelloKhedma : rôles et événements Scrum, estimation, Kanban et les indicateurs des équipes, avec exercices."],
 ["The Kanban Guide","Le Guide Kanban","Le court guide officiel de Kanban : visualiser le travail, limiter le travail en cours, mesurer le flux."],
 ["Requirements & user stories","Besoins et user stories","Cours HelloKhedma : recueillir les besoins et les transformer en user stories que l’équipe peut livrer."],
 ["Power BI & DAX","Power BI et DAX","Cours HelloKhedma : construire le tableau de bord que lit un comité de pilotage : avancement, budget, risques."],
 ["PMI Agile Certified Practitioner (PMI-ACP)","PMI Agile Certified Practitioner (PMI-ACP)","La certification agile du PMI, pour ceux qui travaillent déjà dans des équipes agiles : environ 2 ans d’expérience agile et 21 heures de formation. À viser après PSM I ou CAPM."],
 ["Project: a project status dashboard","Projet : un tableau de bord d’avancement","Un tableau de bord d’une page sous Power BI ou Excel pour un projet réel ou d’exemple : jalons, budget consommé, risques principaux et décisions attendues."]]'::jsonb);
select pg_temp.track_fr('pm-certification','Certifications et projets plus importants',
 'Ce que demandent les offres de chef de projet confirmé : une certification reconnue et l’expérience des budgets, des fournisseurs et du changement.',
 'Préparer une certification PMP, PRINCE2 ou PSM, et piloter le volet humain du changement sur un projet plus important.','[
 ["Professional Scrum Master I (PSM I)","Professional Scrum Master I (PSM I)","Un examen en ligne sur Scrum, en anglais, sans formation obligatoire : la preuve que vous savez animer des équipes agiles."],
 ["Project Management Professional (PMP)","Project Management Professional (PMP)","La certification de référence mondiale : 3 à 5 ans de pilotage de projets et 35 heures de formation exigés."],
 ["PRINCE2 Foundation","PRINCE2 Foundation","La méthode par processus répandue au Royaume-Uni, en Europe et dans les projets publics. Passez la version actuelle, PRINCE2 7 ; le certificat se renouvelle tous les 3 ans."],
 ["PM² methodology","La méthode PM²","La méthode de gestion de projet de la Commission européenne, ouverte à tous : un guide et des modèles prêts à l’emploi, utile pour les institutions européennes et les projets publics."],
 ["Project: a full plan for a real initiative","Projet : un plan complet pour une initiative réelle","Une charte, un planning, un budget, un registre des risques, une matrice RACI et un plan de communication pour l’initiative réelle d’une association ou d’une entreprise que vous connaissez (voir les projets de portfolio plus bas)."],
 ["Stakeholders, communication and steering", "Parties prenantes, communication et pilotage", "Cours HelloKhedma : RACI, plan de communication, rapports d’avancement honnêtes, comités de pilotage, clôture de projet, et PMP / PRINCE2 en bref."]]'::jsonb);

-- GRC Analyst -------------------------------------------------------------------------
select pg_temp.res_fr('grc','tool','[
 ["Excel","Excel","Registres des risques, matrices de contrôles et suivis d’audit : c’est encore là que commence l’essentiel du travail GRC"],
 ["ServiceNow GRC, Archer or OneTrust","ServiceNow GRC, Archer ou OneTrust","Les plateformes GRC : risques, contrôles, politiques, audits et évaluations des fournisseurs au même endroit"],
 ["Vanta or Drata","Vanta ou Drata","L’automatisation de la conformité pour les start-ups : les preuves SOC 2 et ISO 27001 collectées dans le cloud et les outils RH"],
 ["Microsoft Purview","Microsoft Purview","Protection des données et conformité dans Microsoft 365 : classification, conservation, journaux d’audit"],
 ["Power BI","Power BI","Les tableaux de bord des risques et de la conformité pour le comité de direction"]]'::jsonb);
select pg_temp.res_fr('grc','tip','[
 ["GRC hires people from many backgrounds (IT support, audit, law, project management): say what you bring and show one GRC deliverable, such as a risk register or an ISO 27001 gap assessment.","La GRC recrute des profils très variés (support IT, audit, droit, gestion de projet) : dites ce que vous apportez et montrez un livrable GRC, par exemple un registre des risques ou un état des lieux ISO 27001."],
 ["Learn the vocabulary of one framework well (ISO 27001 and its Annex A, or NIST CSF) rather than a little of everything: interviews go into the details.","Maîtrisez bien le vocabulaire d’un référentiel (ISO 27001 et son annexe A, ou le NIST CSF) plutôt qu’un peu de tout : les entretiens entrent dans le détail."],
 ["European rules (GDPR, NIS2, DORA) create many offers in France and Europe: name the ones you know on your CV, with what you did with them.","Les règles européennes (RGPD, NIS2, DORA) créent beaucoup d’offres en France et en Europe : citez celles que vous connaissez sur votre CV, avec ce que vous en avez fait."]]'::jsonb);

-- Learning tracks: GRC Analyst ----------------------------------------------------------
select pg_temp.track_fr('grc-foundations','Les bases de la GRC : sécurité, risques et contrôles',
 'Ce que vérifie d’abord tout entretien GRC : les bases de la sécurité de l’information, comment on évalue un risque et comment un contrôle le réduit.',
 'Expliquer confidentialité, intégrité et disponibilité, évaluer un risque (probabilité × impact), le relier à des contrôles et tenir un registre des risques.','[
 ["NIST Cybersecurity Framework 2.0","Le NIST Cybersecurity Framework 2.0","Le référentiel gratuit sur lequel s’appuient la plupart des équipes GRC : Gouverner, Identifier, Protéger, Détecter, Répondre, Rétablir (en anglais)."],
 ["SecNumacadémie","SecNumacadémie","Le MOOC gratuit de l’ANSSI : les bases de la cybersécurité, en français, avec une attestation."],
 ["Incident management & ITIL","Gestion des incidents et ITIL","Cours HelloKhedma : incidents, problèmes, changements et SLA : les processus IT sur lesquels reposent les contrôles de sécurité."],
 ["Excel for analysis","Excel pour l’analyse","Cours HelloKhedma : recherches, mise en forme conditionnelle et tableaux croisés dynamiques, pour les registres des risques et les matrices de contrôles."],
 ["Practice: a risk register for a small company","Pratique : un registre des risques pour une petite entreprise","Pour une petite entreprise que vous connaissez (un commerce, une agence) : listez 10 actifs, 10 risques avec probabilité et impact, et un contrôle pour chacun."],
 ["CompTIA Security+","CompTIA Security+","La certification d’entrée en sécurité la plus connue à l’international : menaces, contrôles, risques et conformité (examen en anglais). En France, ISO 27001 Foundation (ci-dessus) est plus souvent demandée."],
 ["Security and GRC foundations", "Les bases de la sécurité et de la GRC", "Cours HelloKhedma : la triade CID, les mesures de sécurité, les rôles de gouvernance, le NIST CSF 2.0, les politiques de sécurité et la semaine d’un analyste GRC."],
 ["IT risk management", "La gestion des risques IT", "Cours HelloKhedma : coter les risques, le registre, le traitement et le risque résiduel, l’appétence, le risque fournisseurs et la continuité d’activité."],
 ["ISO/IEC 27001 Foundation", "ISO/IEC 27001 Foundation", "La certification d’entrée la plus demandée dans les offres GRC en France : le vocabulaire, les chapitres et l’annexe A de l’ISO 27001, un examen court, sans expérience requise."],
 ["Microsoft Security, Compliance and Identity Fundamentals (SC-900)", "Microsoft Security, Compliance and Identity Fundamentals (SC-900)", "Des parcours gratuits et un examen court sur la sécurité et la conformité de Microsoft 365 et Azure (Entra ID, Purview, Defender), les outils de la plupart des entreprises françaises."]]'::jsonb);
select pg_temp.track_fr('grc-standards','Normes et réglementations : ISO 27001, RGPD, NIS2 et DORA',
 'Les textes que citent les offres GRC : le système de management ISO 27001, la protection des données personnelles et les nouvelles règles européennes des secteurs critiques et de la finance.',
 'Expliquer les clauses et l’annexe A de l’ISO 27001, tenir un registre des traitements RGPD, et dire ce qu’ajoutent NIS2 et DORA.','[
 ["ISO/IEC 27001","ISO/IEC 27001","La page officielle de la norme : ce qu’est un système de management de la sécurité de l’information (SMSI) et comment se passe la certification."],
 ["GDPR text, article by article","Le texte du RGPD, article par article","Le règlement avec ses considérants, facile à parcourir : principes, droits, registre, analyses d’impact (en anglais ; le texte français est sur le site de la CNIL)."],
 ["NIS2 directive","La directive NIS2","La page de la Commission européenne sur NIS2 : quelles organisations sont concernées et ce qui est exigé."],
 ["BPMN & process mapping","BPMN et cartographie des processus","Cours HelloKhedma : cartographier un processus pour voir où placer un contrôle et qui l’exécute."],
 ["SQL for data jobs","SQL pour les métiers de la data","Cours HelloKhedma : interroger vous-même les listes d’utilisateurs, les droits d’accès et les journaux pour réunir des preuves d’audit."],
 ["Project: an ISO 27001 gap assessment","Projet : un état des lieux ISO 27001","Comparer une organisation réelle ou fictive aux contrôles de l’ISO 27001 et écrire le plan d’action (voir les projets de portfolio plus bas)."],
 ["ISO 27001 and audits in practice", "ISO 27001 et les audits en pratique", "Cours HelloKhedma : les chapitres du SMSI, l’annexe A, la déclaration d’applicabilité, les preuves, les audits internes et de certification, et SOC 2."],
 ["GDPR, NIS2 and DORA for analysts", "RGPD, NIS2 et DORA pour les analystes", "Cours HelloKhedma : le RGPD au quotidien, AIPD et violations, obligations NIS2, DORA pour les entités financières, et traduire les règles en mesures et en preuves."]]'::jsonb);
select pg_temp.track_fr('grc-audit','Audits, tiers et certifications',
 'Ce que demandent les offres GRC confirmées : mener des audits, évaluer les fournisseurs et le cloud, rendre compte à la direction, et une certification reconnue.',
 'Planifier et mener un audit IT, évaluer un fournisseur et un service cloud, présenter les risques dans un tableau de bord, et préparer CISA, CRISC, CISM ou une certification ISO 27001 Lead.','[
 ["Cloud fundamentals with AWS","Les fondamentaux du cloud avec AWS","Cours HelloKhedma : responsabilité partagée, identités et accès, journaux : ce qu’un auditeur vérifie dans le cloud."],
 ["Power BI & DAX","Power BI et DAX","Cours HelloKhedma : construire le tableau de bord des risques et de la conformité que lit un comité de direction."],
 ["Practice: a supplier security questionnaire","Pratique : un questionnaire de sécurité fournisseur","Écrivez 20 questions pour évaluer un fournisseur SaaS (accès, chiffrement, sauvegardes, incidents, certifications), puis répondez-y pour un service que vous utilisez à partir de sa page de confiance publique."],
 ["ISO/IEC 27001 Lead Implementer","ISO/IEC 27001 Lead Implementer","La certification pour mener un projet ISO 27001 : cinq jours de formation et un examen, fréquente dans les offres de conseil GRC."],
 ["ISO/IEC 27001 Lead Auditor","ISO/IEC 27001 Lead Auditor","La certification pour auditer un SMSI, souvent citée dans les offres de conseil GRC en France : cinq jours, examen compris. Sans expérience, on passe d’abord l’examen ; le titre complet vient après 5 ans d’expérience et 300 heures d’audit."],
 ["ISO/IEC 27005 Risk Manager","ISO/IEC 27005 Risk Manager","Trois jours sur la gestion des risques de sécurité de l’information, avec un examen : un bon complément d’EBIOS RM, la méthode française."],
 ["Certified Information Systems Auditor (CISA)","Certified Information Systems Auditor (CISA)","La certification de référence des auditeurs IT ; l’expérience est exigée pour le titre, pas pour l’examen."],
 ["Certified in Risk and Information Systems Control (CRISC)","Certified in Risk and Information Systems Control (CRISC)","La certification de l’ISACA pour les responsables des risques IT."],
 ["Certified Information Security Manager (CISM)","Certified Information Security Manager (CISM)","La certification de l’ISACA pour les futurs responsables de la sécurité : l’examen est ouvert à tous, le titre demande 5 ans d’expérience."]]'::jsonb);

-- Sales ---------------------------------------------------------------------------------
select pg_temp.res_fr('sales','tool','[
 ["Salesforce or HubSpot CRM","Salesforce ou le CRM HubSpot","Là où chaque lead, opportunité et appel est noté : le pipeline et les prévisions en sortent"],
 ["LinkedIn Sales Navigator","LinkedIn Sales Navigator","Trouver les bons comptes et les bonnes personnes, suivre leur actualité et les contacter"],
 ["Lemlist, Apollo or La Growth Machine","Lemlist, Apollo ou La Growth Machine","Des séquences de prospection : e-mails, appels et étapes LinkedIn, avec les taux de réponse"],
 ["Gong or Modjo","Gong ou Modjo","Enregistrement et coaching des appels : réécouter ses rendez-vous de découverte et ses démos"],
 ["Excel or Google Sheets","Excel ou Google Sheets","Listes de comptes, plans de territoire et le reporting de pipeline que demande votre manager"]]'::jsonb);
select pg_temp.res_fr('sales','tip','[
 ["Sales hires on proof of results: put numbers on your CV (quota reached, deals signed, meetings booked, revenue), even from an internship, a summer job or a student association.","La vente recrute sur des résultats : mettez des chiffres sur votre CV (objectifs atteints, contrats signés, rendez-vous obtenus, chiffre d’affaires), même d’un stage, d’un job d’été ou d’une association étudiante."],
 ["Many careers start as SDR or business developer: show you can prospect with a short outreach sequence you wrote and the reply rate it got.","Beaucoup de carrières commencent comme SDR ou business developer : montrez que vous savez prospecter avec une courte séquence que vous avez écrite et le taux de réponse obtenu."],
 ["Learn one qualification method (BANT or MEDDIC) and one CRM well: interviews include a role play, and managers ask how you keep your pipeline clean.","Maîtrisez une méthode de qualification (BANT ou MEDDIC) et un CRM : les entretiens comportent une mise en situation, et les managers demandent comment vous tenez votre pipeline à jour."]]'::jsonb);

-- Learning tracks: Sales -----------------------------------------------------------------
select pg_temp.track_fr('sales-foundations','Les bases de la vente : clients, prospection et CRM',
 'La base de tout métier commercial : qui achète, pourquoi, et comment engager la conversation avec les bonnes personnes.',
 'Décrire un client idéal et ses acheteurs, construire une liste de comptes cibles, écrire une séquence de prospection et tout suivre dans un CRM.','[
 ["Digital marketing foundations","Les bases du marketing digital","Cours HelloKhedma : le tunnel, les clients et le positionnement, là où commence toute vente."],
 ["HubSpot Academy sales courses","Les cours de vente de HubSpot Academy","Des cours gratuits, en anglais, sur la vente inbound, la prospection et l’enablement commercial, avec certificats."],
 ["E-mail marketing, CRM and automation","E-mailing, CRM et marketing automation","Cours HelloKhedma : le CRM, les étapes du cycle de vie et le lead scoring avec lesquels les équipes commerciales travaillent chaque jour."],
 ["Practice: an ideal customer profile and 30 target accounts","Pratique : un profil client idéal et 30 comptes cibles","Choisissez un produit que vous connaissez, écrivez son profil client idéal et ses personas acheteurs, puis listez 30 vraies entreprises cibles et pourquoi chacune correspond."]]'::jsonb);
select pg_temp.track_fr('sales-deals','Découverte, négociation et closing',
 'Ce qui transforme un rendez-vous en contrat signé : les questions, une proposition de valeur claire, les objections et la négociation.',
 'Mener un rendez-vous de découverte qui qualifie une affaire (BANT ou MEDDIC), répondre aux objections classiques et négocier sans brader le prix.','[
 ["Successful Negotiation: Essential Strategies and Skills","Successful Negotiation (Université du Michigan)","Un cours en anglais, gratuit en audit : préparation, ancrage, concessions et conclusion."],
 ["Program on Negotiation: free articles","Les articles gratuits du Program on Negotiation","Des articles du programme de négociation de la Harvard Law School, en anglais, sur le prix, les objections et les accords qui durent."],
 ["Practice: a recorded mock discovery call","Pratique : un rendez-vous de découverte enregistré","Enregistrez un rendez-vous de découverte de 20 minutes avec un proche dans le rôle de l’acheteur : questions ouvertes, problème, impact, budget, processus de décision ; puis notez-vous."],
 ["Practice: answer the ten classic objections","Pratique : répondre aux dix objections classiques","Écrivez votre réponse à « c’est trop cher », « pas le temps », « nous avons déjà un fournisseur », « envoyez-moi un e-mail » et six autres, puis entraînez-vous à voix haute."]]'::jsonb);
select pg_temp.track_fr('sales-pipeline','Pipeline, prévisions et grands comptes',
 'Ce sur quoi sont jugés les account executives et les responsables grands comptes : un pipeline propre, des prévisions fiables et des comptes qui grandissent.',
 'Gérer un pipeline dans un CRM, en tirer la prévision du trimestre, et écrire un plan de développement d’un grand compte.','[
 ["Salesforce Trailhead","Salesforce Trailhead","Des modules gratuits sur Sales Cloud : leads, opportunités, pipeline et rapports, avec des badges reconnus par les recruteurs."],
 ["HubSpot free CRM","Le CRM gratuit de HubSpot","Gérer un vrai pipeline : affaires, étapes, tâches et séquences, gratuitement."],
 ["Excel for analysis","Excel pour l’analyse","Cours HelloKhedma : tableaux croisés dynamiques et recherches pour les reportings de pipeline et les prévisions."],
 ["Project: a pipeline analysis and next-quarter forecast","Projet : une analyse de pipeline et la prévision du trimestre suivant","Taux de transformation, cycle de vente et prévision à partir d’un vrai jeu de données CRM (voir les projets de portfolio plus bas)."],
 ["Project: a key account plan","Projet : un plan de compte stratégique","Priorités, comité d’achat, MEDDIC et plan à 90 jours pour une vraie entreprise (voir les projets de portfolio plus bas)."]]'::jsonb);
