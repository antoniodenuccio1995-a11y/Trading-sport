#!/usr/bin/env bash
# Prove del database (funzioni, permessi, limiti) su un PostgreSQL temporaneo con dati inventati: non tocca il database vero.
# Uso: bash tools/sql/run.sh   (serve PostgreSQL 16; da root usa l'utente "postgres")
set -euo pipefail
cd "$(dirname "$0")/../.."
bin=${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin | tail -1)}
dir=$(mktemp -d); [ "$(id -u)" = 0 ] && chown postgres "$dir"
come() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/bash -c "$1"; else bash -c "$1"; fi; }
trap 'come "$bin/pg_ctl -D $dir/data -m immediate stop" >/dev/null 2>&1 || true; rm -rf "$dir"' EXIT
come "$bin/initdb -D $dir/data -A trust -U postgres >/dev/null && $bin/pg_ctl -D $dir/data -o '-k $dir -c listen_addresses= -c fsync=off' -l $dir/log -w start >/dev/null"
sql() { PGHOST=$dir PGUSER=postgres PGOPTIONS='-c client_min_messages=warning' "$bin/psql" -d postgres -q -X -v ON_ERROR_STOP=1 "$@"; }

# quello che su Supabase c'è già, ridotto al minimo
sql <<'SQL'
create role anon; create role authenticated; create role service_role bypassrls;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
create schema auth; create schema vault; create schema net; create schema cron; create schema storage; create schema extensions;
create extension unaccent schema extensions; create extension pgcrypto schema extensions;
create table auth.users(id uuid primary key, email text);
create function auth.uid() returns uuid language sql as $f$select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid$f$;
grant usage on schema auth to anon, authenticated, service_role;
create table vault.decrypted_secrets(name text, decrypted_secret text);
create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create function cron.unschedule(text) returns boolean language sql as 'select true';
create table cron.job(jobid bigint default 1, jobname text, schedule text, command text);
create function cron.schedule(text, text, text) returns bigint language sql as 'insert into cron.job(jobname, schedule, command) values ($1, $2, $3) returning jobid';
create function net.http_post(url text, body jsonb default null, params jsonb default null, headers jsonb default null, timeout_milliseconds int default 1)
  returns bigint language sql as 'select 1::bigint';
create table net._http_response(id bigint, status_code int, content text);
SQL
for f in $(ls supabase/migrations/*_ta_*.sql | sort); do
  # queste tre vogliono pg_net o le squadre vere
  case $f in *_ta_cron.sql|*_ta_pg_net_schema.sql|*_ta_team_fixes.sql) continue ;; esac
  sql -1 -f "$f" >/dev/null
done
for t in tools/sql/ta_*.sql; do echo "== $t"; sql -A -t -F '  ' -f "$t"; done
