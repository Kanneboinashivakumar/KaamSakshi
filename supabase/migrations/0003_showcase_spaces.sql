-- KaamSakshi: allow isolated showcase spaces (env 'w1'..'w9') next to 'live' and 'demo'. Safe to rerun.
alter table ks_users drop constraint if exists ks_users_env_check;
alter table ks_users add constraint ks_users_env_check check (env in ('live', 'demo') or env ~ '^w[1-9]$');
notify pgrst, 'reload schema';
