#!/bin/sh
# Backs up the database, starts one image and returns to the previous image if it is unhealthy.
# Usage on the server: sh release.sh sha-<commit>. An older commit rolls the app back.
# A local image tagged before-<name> also works and is never removed.
# Workflow logs are public, so errors that can name hosts or users stay in backups/last-error.log.
# The old container stops before the new one starts, so both never need memory at the same time.
set -eu
trap '' HUP # a dropped SSH connection must not stop a release halfway

tag=${1:-}
case "$tag" in
  sha-* | before-*) ;;
  *)
    echo "usage: sh release.sh sha-<commit>" >&2
    exit 2
    ;;
esac

image=registry.ham-san.net/hamflow
client=postgres:14-alpine

compose() {
  docker compose -f docker-compose.prod.yml "$@"
}

fail() {
  echo "$1" >&2
  exit 1
}

# Images from before /healthz existed declare no health check, so they are asked for the login page
health_path() {
  docker inspect --format '{{if .Config.Healthcheck}}/healthz{{else}}/login{{end}}' "$1"
}

container() {
  compose ps -aq hamflow | head -n 1
}

# Images from before /healthz existed do not have every page either
check_pages() {
  [ "$1" = /healthz ] || return 0
  compose exec -T hamflow sh -s http://127.0.0.1:3000 <check-pages.sh >backups/last-pages.log 2>&1
}

answers() {
  compose exec -T hamflow wget -q -T 20 -O /dev/null "http://127.0.0.1:3000$1" 2>/dev/null
}

# The server swaps heavily, so a good start may take minutes. The wait ends early only for a crash
# loop, or when pages fail five times although the app answers.
wait_until_ready() {
  deadline=$(($(date +%s) + ${WAIT_SECONDS:-600}))
  page_failures=0
  while [ "$(date +%s)" -lt "$deadline" ] && [ "$page_failures" -lt 5 ]; do
    if answers "$1"; then
      if check_pages "$1"; then return 0; fi
      page_failures=$((page_failures + 1))
    fi
    restarts=$(docker inspect --format '{{.RestartCount}}' "$(container)" 2>/dev/null) || restarts=0
    if [ "$restarts" -ge 5 ]; then break; fi
    sleep "${WAIT_INTERVAL:-5}"
  done
  return 1
}

start_image() {
  path=$(health_path "$1") && docker tag "$1" "$image:latest" &&
    compose up -d --no-build hamflow >backups/last-start.log 2>&1 && wait_until_ready "$path"
}

# Only backups named by this script for a commit are counted and deleted, never one made by hand
prune_backups() {
  ls backups | grep -E '^hamflow-[0-9]{8}T[0-9]{6}Z-before-sha-[0-9a-f]+\.dump$' | sort -r | tail -n +21 |
    while read -r name; do rm -f "backups/$name"; done
}

umask 077
mkdir -p backups
errors=backups/last-error.log
rm -f backups/last-pages.log

case "$tag" in
  sha-*) docker pull -q "$image:$tag" ;;
esac

backup="backups/hamflow-$(date -u +%Y%m%dT%H%M%SZ)-before-$tag.dump"
DATABASE_URL=$(compose run --rm --no-deps -T --entrypoint printenv hamflow DATABASE_URL 2>"$errors") ||
  fail "Backup failed: DATABASE_URL is not readable. Nothing was changed."
export DATABASE_URL

docker run --rm -e DATABASE_URL --network internal-services \
  --add-host host.docker.internal:host-gateway "$client" \
  sh -c 'exec pg_dump --format=custom --no-owner --dbname="$DATABASE_URL"' \
  >"$backup.partial" 2>"$errors" ||
  fail "Backup failed, see $errors on the server. Nothing was changed."
docker run --rm -i "$client" pg_restore --list <"$backup.partial" >/dev/null 2>"$errors" ||
  fail "Backup is not restorable, see $errors on the server. Nothing was changed."
mv "$backup.partial" "$backup"
echo "Backup: $backup"

running=$(container)
if [ -n "$running" ]; then
  docker tag "$(docker inspect --format '{{.Image}}' "$running")" "$image:previous"
fi

if start_image "$image:$tag"; then
  case "$tag" in
    sha-*) docker rmi "$image:$tag" >/dev/null ;;
  esac
  docker image prune -f >/dev/null
  prune_backups || echo "Old backups could not be deleted." >&2
  echo "Healthy: $tag"
  exit 0
fi

cat backups/last-pages.log 2>/dev/null || true
[ -n "$running" ] || fail "$tag is unhealthy and there is no previous image."

if start_image "$image:previous"; then
  fail "$tag was unhealthy. The previous image is running again."
fi
fail "$tag was unhealthy and the previous image did not recover. Restore from $backup."
