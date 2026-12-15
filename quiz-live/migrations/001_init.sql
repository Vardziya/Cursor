create table if not exists rooms (
  id text primary key,
  code text not null unique,
  host_password_hash text not null,
  mode text not null default 'table',
  title text not null default 'Квиз вечера',
  slide_index int not null default 0,
  phase text not null default 'lobby',
  accepting_answers boolean not null default false,
  timer_ends_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists teams (
  id text primary key,
  room_id text not null references rooms(id) on delete cascade,
  name text not null,
  r5_bank int not null default 5,
  created_at timestamptz not null default now(),
  unique (room_id, name)
);

create table if not exists answers (
  id text primary key,
  room_id text not null references rooms(id) on delete cascade,
  team_id text not null references teams(id) on delete cascade,
  question_id text not null,
  answer_text text not null default '',
  stake int,
  auto_points double precision,
  scored boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (team_id, question_id)
);

create table if not exists manual_scores (
  id text primary key,
  room_id text not null references rooms(id) on delete cascade,
  team_id text not null references teams(id) on delete cascade,
  item_id text not null,
  points double precision not null default 0,
  note text not null default '',
  updated_at timestamptz not null default now(),
  unique (team_id, item_id)
);

create index if not exists answers_room_qid on answers(room_id, question_id);
create index if not exists teams_room on teams(room_id);
