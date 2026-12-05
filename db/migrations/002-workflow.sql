begin;
alter table jobs add column if not exists blocked_reason text;
alter table jobs add column if not exists salary_text text;
alter table jobs add column if not exists salary_source_url text;
alter table jobs drop constraint if exists jobs_stage_check;
alter table jobs add constraint jobs_stage_check check (stage in
  ('saved','tailoring','ready','blocked','applied','screening','interview','offer','rejected','ghosted'));
commit;
