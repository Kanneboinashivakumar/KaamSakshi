-- KaamSakshi: reviews after completed arrangements + household details. Additive and safe to rerun.

alter table ks_household_profiles add column if not exists home_type text;      -- 'apartment' | 'independent' | 'other'
alter table ks_household_profiles add column if not exists members integer;     -- number of people at home (approximate, optional)

-- One review per person per completed arrangement. Ratings are only ever written by a party of that arrangement.
create table if not exists ks_reviews (
  id text primary key,
  connection_id text not null references ks_connections(id) on delete cascade,
  author_id text not null references ks_users(id) on delete cascade,
  author_role text not null check (author_role in ('worker','household')),
  target_id text not null references ks_users(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  aspects jsonb not null default '{}'::jsonb,  -- e.g. {"punctuality":5,"communication":4}
  text text not null default '',
  response text,                               -- the reviewed person's public reply
  response_at timestamptz,
  env text not null default 'live',
  created_at timestamptz not null default now(),
  unique (connection_id, author_id)
);
create index if not exists ks_reviews_target on ks_reviews(target_id);
alter table ks_reviews enable row level security;
