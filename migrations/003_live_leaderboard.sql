create table if not exists live_leaderboard (
  id text primary key,
  name text not null,
  name_key text not null unique,
  wins integer not null default 0,
  losses integer not null default 0,
  ties integer not null default 0,
  games_played integer not null default 0
);

create table if not exists slides_archive (
  id text primary key,
  name text not null,
  wins integer not null,
  losses integer not null,
  ties integer not null,
  games_played integer not null
);

insert into slides_archive (id, name, wins, losses, ties, games_played) values
  ('vish', 'Vish🐟', 21, 5, 6, 32),
  ('sean', 'Sean', 9, 5, 4, 18),
  ('ted', 'Ted', 3, 4, 3, 10),
  ('owen', 'Owen', 3, 6, 3, 12),
  ('fred', 'Fred', 1, 3, 0, 4),
  ('ak', 'Ak', 2, 2, 1, 5),
  ('evan', 'Evan', 3, 4, 1, 8),
  ('emma', 'Emma', 1, 3, 1, 5),
  ('zack', 'Zack', 5, 4, 4, 13),
  ('wyka', 'Wyka', 1, 2, 1, 4),
  ('dolan', 'Dolan', 1, 1, 0, 2),
  ('dunham', 'Dunham', 1, 0, 0, 1),
  ('drew', 'Drew', 0, 1, 0, 1),
  ('tuna', 'Tuna', 0, 2, 0, 2),
  ('ryan', 'Ryan', 1, 2, 0, 3),
  ('nate-l', 'Nate L', 0, 1, 1, 2),
  ('trey', 'Trey', 0, 2, 0, 2),
  ('joey', 'Joey', 1, 1, 1, 3),
  ('judy', 'Judy', 2, 2, 0, 3)
on conflict (id) do nothing;
