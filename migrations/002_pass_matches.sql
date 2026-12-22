create table if not exists pass_matches (
  id text primary key,
  token_hash text not null,
  player_a text not null,
  player_b text not null,
  secret_a text,
  secret_b text,
  status text not null default 'open',
  created_at timestamptz not null default now()
);

create table if not exists write_limits (
  bucket text primary key,
  window_start timestamptz not null default now(),
  count integer not null default 0
);
