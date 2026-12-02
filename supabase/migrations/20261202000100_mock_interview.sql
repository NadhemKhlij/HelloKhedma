-- Mock interview (#/mock, js/mock.js, 2026-12-02). Counters only: no table holds questions, answers or reports (they stay
-- in the browser; the explain-mistake function, mode "interview", stores nothing).
-- - usage_daily kind 'mock_interview': one per AI interview started (the function counts it, day + count only).
-- - count_feature() kind 'mock': the page was used today in this browser (guests included), for the admin page.
-- Keeps every earlier kind. Until this runs, the interviews work: the counter calls fail quietly. Safe to run twice.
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
