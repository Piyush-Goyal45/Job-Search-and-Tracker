-- Rules v4 discovery (12 Dec 2026). Additive only: new nullable columns and two new tables. No existing rows change.
alter table jobs add column if not exists source text;                 -- where dot found it (scorecard key)
alter table jobs add column if not exists apply_route text;            -- Employer ATS / Employer site / Easy Apply / Job board / Hiring post
alter table jobs add column if not exists requisition_key text;        -- one job per employer requisition
alter table jobs add column if not exists open_status text;            -- open / closed / unconfirmed
alter table jobs add column if not exists open_evidence text;
alter table jobs add column if not exists open_checked_at timestamptz;
alter table jobs add column if not exists fit_status text;             -- fit / blocked / insufficient
alter table jobs add column if not exists experience_status text;      -- met / gap / unknown
alter table jobs add column if not exists experience_evidence text;    -- quoted JD line
alter table jobs add column if not exists skills_matched int;
alter table jobs add column if not exists skills_total int;
alter table jobs add column if not exists verify_reasons text[] not null default '{}';
alter table jobs add column if not exists lead_url text;               -- original hiring post
alter table jobs add column if not exists also_on jsonb not null default '[]';
alter table jobs add column if not exists discovered_run text;
do $$ begin
  alter table jobs add constraint jobs_open_status_chk check (open_status is null or open_status in ('open','closed','unconfirmed'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table jobs add constraint jobs_fit_status_chk check (fit_status is null or fit_status in ('fit','blocked','insufficient'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table jobs add constraint jobs_experience_status_chk check (experience_status is null or experience_status in ('met','gap','unknown'));
exception when duplicate_object then null; end $$;
create index if not exists jobs_requisition_idx on jobs(requisition_key) where requisition_key is not null;

-- Outreach contacts live with referrals: recruiter / hiring manager / post author / referral.
alter table referrals add column if not exists kind text not null default 'referral';
alter table referrals add column if not exists email text;
alter table referrals add column if not exists email_status text;      -- verified / catch_all / unverified
alter table referrals add column if not exists evidence text;
alter table referrals add column if not exists subject text;
alter table referrals add column if not exists is_alumni boolean;
alter table referrals add column if not exists tenure_months int;
alter table referrals add column if not exists followup_at date;
do $$ begin
  alter table referrals add constraint referrals_kind_chk check (kind in ('referral','recruiter','hiring_manager','post_author'));
exception when duplicate_object then null; end $$;

create table if not exists scrape_runs (
  run_id text primary key,
  started_at timestamptz,
  finished_at timestamptz,
  target_min int not null default 15,
  target_max int not null default 25,
  verified_fits int not null default 0,
  expanded boolean not null default false,
  stats jsonb not null default '{}',
  sources jsonb not null default '{}',     -- {source: {found, passed, verified, ready, tailoring, verify, cost_usd}}
  errors jsonb not null default '[]'
);

create table if not exists treg_spend (
  id bigserial primary key,
  at timestamptz not null,
  account text not null check (account in ('company','personal')),
  workstream text not null default 'discovery',
  endpoint text not null,
  http_status int,
  charge_usd numeric(12,6),                -- null = provider sent no charge (unknown), kept apart from 0
  outcome text,
  run_id text,
  source text,                             -- discovery source the call served (cost per verified fit)
  dedupe_key text unique
);
alter table treg_spend add column if not exists source text;
create index if not exists treg_spend_at_idx on treg_spend(at desc);

-- Server-only, like every other tracker table (migration 008).
alter table scrape_runs enable row level security;
alter table treg_spend enable row level security;
revoke all on scrape_runs, treg_spend from public;
revoke all on sequence treg_spend_id_seq from public;
do $$
declare api_role name;
begin
  for api_role in select rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role') loop
    execute format('revoke all on scrape_runs, treg_spend from %I', api_role);
    execute format('revoke all on sequence treg_spend_id_seq from %I', api_role);
  end loop;
  -- The production dashboard role (migration 009) gets the same access it has on the other tables.
  if exists (select from pg_roles where rolname = 'company_records_app') and current_schema() = 'public' then
    grant select, insert, update, delete on scrape_runs, treg_spend to company_records_app;
    grant usage on sequence treg_spend_id_seq to company_records_app;
    if not exists (select from pg_policies where schemaname = 'public' and tablename = 'scrape_runs' and policyname = 'company_records_app_access') then
      create policy company_records_app_access on scrape_runs to company_records_app using (true) with check (true);
    end if;
    if not exists (select from pg_policies where schemaname = 'public' and tablename = 'treg_spend' and policyname = 'company_records_app_access') then
      create policy company_records_app_access on treg_spend to company_records_app using (true) with check (true);
    end if;
  end if;
end $$;
