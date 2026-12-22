create table if not exists lobby_chat (
  id text primary key,
  name text not null,
  text text not null,
  created_at timestamptz not null default now()
);

create index if not exists lobby_chat_created_idx on lobby_chat (created_at desc);
