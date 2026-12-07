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
