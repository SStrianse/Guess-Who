alter table pass_matches add column if not exists guesses_a integer not null default 2;
alter table pass_matches add column if not exists guesses_b integer not null default 2;
