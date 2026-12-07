begin;
create table if not exists form_captures (
  id uuid primary key default gen_random_uuid(),
  page_url text not null,
  host text not null,
  job_id uuid references jobs(id),
  fields jsonb not null,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists form_captures_host_idx on form_captures(host, created_at desc);
commit;
