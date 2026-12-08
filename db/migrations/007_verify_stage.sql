begin;
alter table jobs drop constraint if exists jobs_stage_check;
alter table jobs add constraint jobs_stage_check check (stage in
  ('saved','verify','tailoring','ready','blocked','applied','screening','interview','offer','rejected','ghosted'));
update jobs
  set stage = 'verify'
  where stage = 'saved' and not archived and title ~* '\[verify';
commit;
