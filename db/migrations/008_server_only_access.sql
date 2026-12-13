-- The dashboard and workers connect directly to PostgreSQL.
-- Keep the queue worker's dedicated grant and policy while removing Data API access.
do $$
declare
  tracker_schema name := current_schema();
  tracker_tables text := format(
    '%1$I.companies, %1$I.jobs, %1$I.resumes, %1$I.referrals, %1$I.emails, ' ||
    '%1$I.events, %1$I.meta, %1$I.app_settings, %1$I.answers, %1$I.form_captures, %1$I.dot_answer_queue',
    tracker_schema
  );
  tracker_table text;
  api_role name;
begin
  foreach tracker_table in array array[
    'companies', 'jobs', 'resumes', 'referrals', 'emails', 'events',
    'meta', 'app_settings', 'answers', 'form_captures', 'dot_answer_queue'
  ] loop
    execute format('alter table %I.%I enable row level security', tracker_schema, tracker_table);
  end loop;

  execute format('revoke all on table %s from public', tracker_tables);
  execute format('revoke all on sequence %I.events_id_seq from public', tracker_schema);

  for api_role in select rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role') loop
    execute format('revoke all on table %s from %I', tracker_tables, api_role);
    execute format('revoke all on sequence %I.events_id_seq from %I', tracker_schema, api_role);
  end loop;
end $$;
