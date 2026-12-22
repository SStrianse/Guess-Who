alter table pass_matches add column if not exists redemption boolean not null default false;
alter table pass_matches add column if not exists turn_seat integer not null default 0;
alter table pass_matches add column if not exists guess_locked_a boolean not null default false;
alter table pass_matches add column if not exists guess_locked_b boolean not null default false;
