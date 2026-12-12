-- Run once in the production database as the database owner.
-- Set the role's password through a private connection before enabling LOGIN.
do $$
declare
  tracker_table text;
begin
  if not exists (select from pg_roles where rolname = 'company_records_app') then
    create role company_records_app nologin noinherit;
  end if;

  grant usage on schema public to company_records_app;
  grant usage on sequence public.events_id_seq to company_records_app;

  foreach tracker_table in array array[
    'companies', 'jobs', 'resumes', 'referrals', 'emails', 'events',
    'meta', 'app_settings', 'answers', 'form_captures', 'dot_answer_queue'
  ] loop
    execute format(
      'grant select, insert, update, delete on public.%I to company_records_app',
      tracker_table
    );
    if not exists (
      select from pg_policies
      where schemaname = 'public' and tablename = tracker_table
        and policyname = 'company_records_app_access'
    ) then
      execute format(
        'create policy company_records_app_access on public.%I to company_records_app using (true) with check (true)',
        tracker_table
      );
    end if;
  end loop;
end $$;
