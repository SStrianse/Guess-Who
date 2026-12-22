create table if not exists presence (
  id text primary key,
  name text not null,
  last_seen timestamptz not null default now()
);

create index if not exists presence_last_seen_idx on presence (last_seen desc);
