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
