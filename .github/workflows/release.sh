#!/bin/sh
# Backs up the database, starts one image and returns to the previous image if it is unhealthy.
# Usage on the server: sh release.sh sha-<commit>. An older commit rolls the app back.
# A local image tagged before-<name> also works and is never removed.
# Workflow logs are public, so errors that can name hosts or users stay in backups/last-error.log.
set -eu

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

# Images from before /healthz existed do not have every page either
check_pages() {
  [ "$1" = /healthz ] || return 0
  compose exec -T hamflow sh -s http://127.0.0.1:3000 <check-pages.sh
}

wait_until_healthy() {
  attempt=0
  while [ "$attempt" -lt "${HEALTH_ATTEMPTS:-60}" ]; do
    if compose exec -T hamflow wget -q -T 4 -O /dev/null "http://127.0.0.1:3000$1" 2>/dev/null; then
      return 0
    fi
    attempt=$((attempt + 1))
    sleep 2
  done
  return 1
}

start_image() {
  path=$(health_path "$1") && docker tag "$1" "$image:latest" &&
    compose up -d --no-build hamflow && wait_until_healthy "$path" && check_pages "$path"
}

umask 077
mkdir -p backups
errors=backups/last-error.log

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

running=$(compose ps -aq hamflow | head -n 1)
if [ -n "$running" ]; then
  docker tag "$(docker inspect --format '{{.Image}}' "$running")" "$image:previous"
fi

if start_image "$image:$tag"; then
  case "$tag" in
    sha-*) docker rmi "$image:$tag" >/dev/null ;;
  esac
  docker image prune -f >/dev/null
  echo "Healthy: $tag"
  exit 0
fi

[ -n "$running" ] || fail "$tag is unhealthy and there is no previous image."

if start_image "$image:previous"; then
  fail "$tag was unhealthy. The previous image is running again."
fi
fail "$tag was unhealthy and the previous image did not recover. Restore from $backup."
