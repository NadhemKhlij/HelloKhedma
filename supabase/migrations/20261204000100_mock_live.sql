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
