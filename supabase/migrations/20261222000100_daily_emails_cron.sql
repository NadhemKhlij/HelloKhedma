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
