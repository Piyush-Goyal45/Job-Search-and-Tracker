-- Company Records schema. Idempotent: safe to run repeatedly.
create extension if not exists pgcrypto;

create table if not exists companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_norm text not null unique,
  website text,
  linkedin_url text,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists jobs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references companies(id),
  title text not null,
  platform text not null default 'Other',
  url text not null unique,
  apply_url text,
  external_id text,
  location text,
  work_mode text,
  experience text,
  match_pct int,
  why_fit text,
  gaps text,
  jd_text text,
  posted_at date,
  applicants int,
  easy_apply boolean,
  is_open boolean default true,
  stage text not null default 'saved'
    check (stage in ('saved','verify','tailoring','ready','blocked','applied','screening','interview','offer','rejected','ghosted')),
  priority int,
  resume_plan text,
  blocked_reason text,
  salary_text text,
  salary_source_url text,
  applied_at timestamptz,
  follow_up_at date,
  notes text,
  archived boolean not null default false,
  created_by text not null default 'you',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists jobs_stage_idx on jobs(stage) where not archived;

create table if not exists resumes (
  id uuid primary key default gen_random_uuid(),
  job_id uuid references jobs(id),
  label text not null,
  filename text not null,
  pdf bytea not null,
  base_score int,
  tailored_score int,
  reviewer_decision text,
  report text,
  is_current boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists resumes_job_idx on resumes(job_id);

create table if not exists referrals (
  id uuid primary key default gen_random_uuid(),
  job_id uuid references jobs(id),
  name text not null,
  title text,
  linkedin_url text,
  reason text,
  message text,
  status text not null default 'to_contact'
    check (status in ('to_contact','sent','replied','referred','no_reply')),
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists referrals_job_idx on referrals(job_id);

create table if not exists emails (
  id uuid primary key default gen_random_uuid(),
  gmail_msgid text not null unique,
  job_id uuid references jobs(id),
  from_addr text,
  subject text,
  snippet text,
  received_at timestamptz,
  kind text not null default 'other'
    check (kind in ('applied_ack','assessment','interview','rejection','offer','other')),
  needs_review boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists emails_job_idx on emails(job_id);

create table if not exists events (
  id bigserial primary key,
  job_id uuid references jobs(id),
  actor text not null default 'you',
  type text not null,
  detail jsonb,
  created_at timestamptz not null default now()
);
create index if not exists events_job_idx on events(job_id, created_at desc);

create table if not exists meta (
  key text primary key,
  value text,
  updated_at timestamptz not null default now()
);

-- Apply Assistant (migration 003)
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
-- Apply Assistant form captures (migration 004): form structure only, no values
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
-- Private, short-lived ciphertext only. The web app and worker use the SQL connection.
create table if not exists dot_answer_queue (
  id uuid primary key,
  state text not null default 'pending' check (state in ('pending', 'running', 'done', 'failed')),
  payload text not null,
  result text,
  expires_at timestamptz not null
);
alter table dot_answer_queue enable row level security;
revoke all on dot_answer_queue from public, anon, authenticated, service_role;
create index if not exists dot_answer_queue_pending_idx on dot_answer_queue (state, expires_at);

-- Email triage: full message for the Gmail-style reader, plus what needs Vishal's attention.
alter table emails add column if not exists from_name text;
alter table emails add column if not exists to_addr text;
alter table emails add column if not exists cc_addr text;
alter table emails add column if not exists body_text text;
alter table emails add column if not exists body_html text;
alter table emails add column if not exists attachments jsonb not null default '[]';
-- action = needs him (interview, OA, take-home, recruiter asks, offer); update = FYI (shortlisted, rejected, viewed);
-- receipt = "application received"; noise = platform nudges, alerts, newsletters.
alter table emails add column if not exists category text;
alter table emails add column if not exists triage_state text not null default 'pending';
alter table emails add column if not exists summary text;
alter table emails add column if not exists due_text text;
alter table emails add column if not exists action_link text;
alter table emails add column if not exists triaged_at timestamptz;
alter table emails add column if not exists done_at timestamptz;
do $$ begin
  alter table emails add constraint emails_category_chk check (category is null or category in ('action','update','receipt','noise'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table emails add constraint emails_triage_state_chk check (triage_state in ('pending','rules','ai','manual','failed'));
exception when duplicate_object then null; end $$;
create index if not exists emails_triage_pending_idx on emails (triage_state) where triage_state = 'pending';
create index if not exists emails_category_idx on emails (category, done_at);
