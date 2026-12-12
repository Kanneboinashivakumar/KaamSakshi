-- KaamSakshi: sign up with mobile or email + password. Safe to rerun.
alter table ks_users add column if not exists email text;
alter table ks_users add column if not exists password_hash text;   -- scrypt hash with per-user salt; never returned by the API
create unique index if not exists ks_users_email_unique on ks_users (email) where email is not null;
notify pgrst, 'reload schema';
