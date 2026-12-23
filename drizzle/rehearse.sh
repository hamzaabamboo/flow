#!/bin/sh
# Applies the migrations that have a rollback file, rolls them back and applies them again,
# on a throwaway database with the PostgreSQL version of production.
# Usage: sh drizzle/rehearse.sh [backup.dump]
# Without a backup it starts from the older migrations and an empty database.
set -eu

backup=${1:+$(cd "$(dirname "$1")" && pwd)/$(basename "$1")}
cd "$(dirname "$0")"
name=hamflow-rehearsal-$$

docker run --rm -d --name "$name" --tmpfs /var/lib/postgresql/data -e POSTGRES_PASSWORD=throwaway \
  "${POSTGRES_IMAGE:-postgres:14-alpine}" >/dev/null
trap 'docker stop "$name" >/dev/null' EXIT

run_sql() {
  docker exec -i "$name" psql -U postgres -v ON_ERROR_STOP=1 -qAt "$@" >/dev/null
}

fingerprint() {
  docker exec "$name" pg_dump -U postgres --exclude-schema=migration_backup |
    grep -vE '^\\(un)?restrict ' | sort | cksum
}

apply_new() {
  for file in rollback/*.sql; do run_sql <"migrations/${file##*/}"; done
}

attempt=0
until docker exec "$name" pg_isready -q -h 127.0.0.1 -U postgres; do
  attempt=$((attempt + 1))
  [ "$attempt" -lt 30 ] || { echo "The throwaway database did not start" >&2; exit 1; }
  sleep 1
done

if [ -n "$backup" ]; then
  docker exec -i "$name" pg_restore -U postgres --no-owner --no-privileges --exit-on-error --dbname=postgres <"$backup"
else
  for file in migrations/*.sql; do
    [ -e "rollback/${file##*/}" ] || run_sql <"$file"
  done
  run_sql -c 'create schema drizzle' \
    -c 'create table drizzle.__drizzle_migrations (id serial primary key, hash text not null, created_at bigint)'
fi

before=$(fingerprint)
apply_new
[ "$before" != "$(fingerprint)" ] || { echo "The migrations changed nothing" >&2; exit 1; }

for file in $(ls -r rollback/*.sql); do run_sql <"$file"; done
[ "$before" = "$(fingerprint)" ] || { echo "The rollback did not restore the database" >&2; exit 1; }

apply_new
echo "OK on $(docker exec "$name" postgres --version): applied, rolled back to an identical database, applied again"
