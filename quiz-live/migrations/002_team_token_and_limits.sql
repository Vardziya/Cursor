alter table teams add column if not exists token_hash text not null default '';

create table if not exists auth_attempts (
  id text primary key,
  kind text not null,
  key text not null,
  created_at timestamptz not null default now()
);

create index if not exists auth_attempts_lookup on auth_attempts(kind, key, created_at);
