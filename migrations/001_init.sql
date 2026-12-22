create table if not exists leaderboard (
  id text primary key,
  name text not null,
  name_key text not null unique,
  wins integer not null default 0,
  losses integer not null default 0,
  ties integer not null default 0,
  games_played integer not null default 0,
  seeded boolean not null default false
);

create table if not exists rooms (
  code text primary key,
  state jsonb not null,
  version integer not null default 1,
  updated_at timestamptz not null default now()
);

create table if not exists match_results (
  game_id text primary key,
  room_code text,
  mode text not null,
  player_a text not null,
  player_b text not null,
  outcome text not null,
  created_at timestamptz not null default now()
);

insert into leaderboard (id, name, name_key, wins, losses, ties, games_played, seeded) values
  ('vish', 'Vish🐟', 'vish', 21, 5, 6, 32, true),
  ('sean', 'Sean', 'sean', 9, 5, 4, 18, true),
  ('ted', 'Ted', 'ted', 3, 4, 3, 10, true),
  ('owen', 'Owen', 'owen', 3, 6, 3, 12, true),
  ('fred', 'Fred', 'fred', 1, 3, 0, 4, true),
  ('ak', 'Ak', 'ak', 2, 2, 1, 5, true),
  ('evan', 'Evan', 'evan', 3, 4, 1, 8, true),
  ('emma', 'Emma', 'emma', 1, 3, 1, 5, true),
  ('zack', 'Zack', 'zack', 5, 4, 4, 13, true),
  ('wyka', 'Wyka', 'wyka', 1, 2, 1, 4, true),
  ('dolan', 'Dolan', 'dolan', 1, 1, 0, 2, true),
  ('dunham', 'Dunham', 'dunham', 1, 0, 0, 1, true),
  ('drew', 'Drew', 'drew', 0, 1, 0, 1, true),
  ('tuna', 'Tuna', 'tuna', 0, 2, 0, 2, true),
  ('ryan', 'Ryan', 'ryan', 1, 2, 0, 3, true),
  ('nate-l', 'Nate L', 'nate l', 0, 1, 1, 2, true),
  ('trey', 'Trey', 'trey', 0, 2, 0, 2, true),
  ('joey', 'Joey', 'joey', 1, 1, 1, 3, true),
  ('judy', 'Judy', 'judy', 2, 2, 0, 3, true)
on conflict (id) do nothing;
