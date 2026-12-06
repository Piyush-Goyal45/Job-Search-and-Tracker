begin;
create table if not exists app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
create table if not exists answers (
  id uuid primary key default gen_random_uuid(),
  job_id uuid references jobs(id),
  question text not null,
  answer text not null,
  source text not null default 'ai' check (source in ('ai','edited','profile')),
  provider text,
  model text,
  page_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists answers_job_idx on answers(job_id, created_at desc);
commit;
