-- KaamSakshi: complete database setup. Paste this whole file into Supabase → SQL Editor → Run. Safe to run again.

-- KaamSakshi: accounts + two-sided marketplace schema.
-- Run once in the Supabase SQL editor (or `supabase db push`). Safe to re-run (IF NOT EXISTS).
-- All access goes through the Next.js server with the service key; RLS is enabled with NO policies,
-- so the public anon key cannot read or write any of these tables.

create table if not exists ks_users (
  id text primary key,
  role text not null check (role in ('worker', 'household')),
  phone text unique,
  phone_verified boolean not null default false,
  name text not null,
  lang text not null default 'te' check (lang in ('te', 'hi', 'en')),
  env text not null default 'live' check (env in ('live', 'demo')),
  demo_login_id text unique,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists ks_sessions (
  id text primary key,                -- sha256 of the cookie token; the raw token is never stored
  user_id text not null references ks_users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists ks_sessions_user on ks_sessions(user_id);

create table if not exists ks_otps (
  id text primary key,
  phone_hash text not null,
  code_hash text not null,
  salt text not null,
  attempts int not null default 0,
  expires_at timestamptz not null,
  verified_at timestamptz,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists ks_otps_phone on ks_otps(phone_hash, created_at desc);

-- Worker's personal ledger (work records, households, agreements, reminders, settings) as a versioned document.
create table if not exists ks_ledgers (
  id text primary key references ks_users(id) on delete cascade,
  data jsonb not null,
  rev int not null default 1,
  env text not null default 'live',
  updated_at timestamptz not null default now()
);

create table if not exists ks_worker_profiles (
  id text primary key references ks_users(id) on delete cascade,
  skills jsonb not null default '[]',
  languages jsonb not null default '[]',
  experience_years int,
  locality jsonb,                     -- {name, lat, lng, display, source} — approximate area only, never a home address
  pay_min int, pay_max int, pay_unit text,
  bio text not null default '',
  consent jsonb not null default '{}',
  verification jsonb not null default '{}',
  env text not null default 'live',
  updated_at timestamptz not null default now()
);

create table if not exists ks_household_profiles (
  id text primary key references ks_users(id) on delete cascade,
  locality jsonb,
  work_location jsonb,                -- precise; revealed to a worker only after mutual confirmation
  about text not null default '',
  env text not null default 'live',
  updated_at timestamptz not null default now()
);

create table if not exists ks_availability (
  id text primary key,
  worker_id text not null references ks_users(id) on delete cascade,
  services jsonb not null,
  kind text not null check (kind in ('temporary', 'recurring')),
  date text, end_date text,
  days jsonb not null default '[]',
  start_time text not null, end_time text not null,
  locality jsonb, radius_km numeric,
  pay_amount int, pay_unit text,
  note text not null default '',
  source text not null default 'form',
  status text not null check (status in ('published', 'paused', 'withdrawn', 'expired')),
  expires_at timestamptz,
  env text not null default 'live',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ks_availability_worker on ks_availability(worker_id);

create table if not exists ks_requirements (
  id text primary key,
  household_id text not null references ks_users(id) on delete cascade,
  service text not null,
  duties jsonb not null default '[]',
  locality jsonb,
  days jsonb not null default '[]',
  start_time text, end_time text,
  frequency text not null check (frequency in ('one_time', 'temporary', 'recurring')),
  start_date text, duration_days int,
  budget_min int, budget_max int, pay_unit text,
  notes text not null default '',
  source text not null default 'form',
  status text not null check (status in ('draft', 'published', 'fulfilled', 'expired', 'withdrawn')),
  expires_at timestamptz,
  idem_key text unique,
  env text not null default 'live',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ks_requirements_household on ks_requirements(household_id);

create table if not exists ks_connections (
  id text primary key,
  worker_id text not null references ks_users(id) on delete cascade,
  household_id text not null references ks_users(id) on delete cascade,
  requirement_id text references ks_requirements(id) on delete set null,
  availability_id text references ks_availability(id) on delete set null,
  initiated_by text not null check (initiated_by in ('worker', 'household')),
  status text not null check (status in ('invited', 'interested', 'accepted', 'negotiating', 'agreement_pending', 'confirmed', 'active', 'completed', 'declined', 'withdrawn', 'expired', 'cancelled')),
  rev int not null default 1,         -- optimistic concurrency: every transition is `update … where rev = :rev`
  current_version int not null default 0,
  confirmed_version int not null default 0,
  history jsonb not null default '[]',
  env text not null default 'live',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ks_connections_worker on ks_connections(worker_id);
create index if not exists ks_connections_household on ks_connections(household_id);
-- At most one open thread per worker/household/requirement (prevents duplicate invitations under races).
create unique index if not exists ks_connections_open_unique on ks_connections(worker_id, household_id, coalesce(requirement_id, ''))
  where status in ('invited', 'interested', 'accepted', 'negotiating', 'agreement_pending');

create table if not exists ks_agreement_versions (
  id text primary key,
  connection_id text not null references ks_connections(id) on delete cascade,
  version int not null,
  terms jsonb not null,
  proposed_by text not null check (proposed_by in ('worker', 'household')),
  worker_confirmed_at timestamptz,
  household_confirmed_at timestamptz,
  env text not null default 'live',
  created_at timestamptz not null default now(),
  unique (connection_id, version)
);

create table if not exists ks_messages (
  id text primary key,
  connection_id text not null references ks_connections(id) on delete cascade,
  sender_role text not null check (sender_role in ('worker', 'household')),
  text text not null,
  via text not null default 'text',
  env text not null default 'live',
  created_at timestamptz not null default now()
);
create index if not exists ks_messages_conn on ks_messages(connection_id);

create table if not exists ks_payments (
  id text primary key,
  connection_id text not null references ks_connections(id) on delete cascade,
  worker_id text not null, household_id text not null,
  amount int not null check (amount > 0),
  paid_on text not null,
  recorded_by text not null check (recorded_by in ('worker', 'household')),
  acknowledged_at timestamptz,        -- set only by the OTHER party
  applied_at timestamptz,             -- when it was applied to the worker's ledger
  unallocated int not null default 0,
  note text not null default '',
  idem_key text unique,
  env text not null default 'live',
  created_at timestamptz not null default now()
);
create index if not exists ks_payments_conn on ks_payments(connection_id);

create table if not exists ks_notifications (
  id text primary key,
  user_id text not null references ks_users(id) on delete cascade,
  kind text not null,
  params jsonb not null default '{}',
  link text,
  read_at timestamptz,
  env text not null default 'live',
  created_at timestamptz not null default now()
);
create index if not exists ks_notifications_user on ks_notifications(user_id, created_at desc);

create table if not exists ks_reports (
  id text primary key,
  reporter_id text not null references ks_users(id) on delete cascade,
  target_id text not null references ks_users(id) on delete cascade,
  reason text not null,
  block boolean not null default false,
  env text not null default 'live',
  created_at timestamptz not null default now()
);

create table if not exists ks_audit (
  id text primary key,
  actor_id text,
  action text not null,
  entity text not null,
  entity_id text,
  detail jsonb not null default '{}',
  env text not null default 'live',
  created_at timestamptz not null default now()
);

create table if not exists ks_geocache (
  id text primary key,                -- normalised query
  results jsonb not null,
  created_at timestamptz not null default now()
);

do $$ declare t text; begin
  foreach t in array array['ks_users','ks_sessions','ks_otps','ks_ledgers','ks_worker_profiles','ks_household_profiles','ks_availability','ks_requirements','ks_connections','ks_agreement_versions','ks_messages','ks_payments','ks_notifications','ks_reports','ks_audit','ks_geocache']
  loop execute format('alter table %I enable row level security', t); end loop;
end $$;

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


-- KaamSakshi: allow isolated showcase spaces (env 'w1'..'w9') next to 'live' and 'demo'. Safe to rerun.
alter table ks_users drop constraint if exists ks_users_env_check;
alter table ks_users add constraint ks_users_env_check check (env in ('live', 'demo') or env ~ '^w[1-9]$');
notify pgrst, 'reload schema';

-- KaamSakshi: sign up with mobile or email + password. Safe to rerun.
alter table ks_users add column if not exists email text;
alter table ks_users add column if not exists password_hash text;   -- scrypt hash with per-user salt; never returned by the API
create unique index if not exists ks_users_email_unique on ks_users (email) where email is not null;
notify pgrst, 'reload schema';
