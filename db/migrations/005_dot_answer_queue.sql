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
