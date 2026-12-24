#!/bin/sh
# Starts the built app like the production image does, on a throwaway database, and checks its pages.
# Usage from the repository root, after `bun run build:ssr`: sh .github/workflows/smoke.sh
set -eu

database=hamflow-smoke-$$
image=${POSTGRES_IMAGE:-postgres:14-alpine}
runtime=$(mktemp -d)
server=

cleanup() {
  [ -z "$server" ] || kill "$server" 2>/dev/null || true
  docker stop "$database" >/dev/null
  rm -r "$runtime"
}

run_sql() {
  docker exec "$database" psql -U postgres -qAt -c "$1"
}

docker run --rm -d --name "$database" -p 127.0.0.1:55432:5432 --tmpfs /var/lib/postgresql/data \
  -e POSTGRES_PASSWORD=throwaway "$image" >/dev/null
trap cleanup EXIT

attempt=0
until docker exec "$database" pg_isready -q -h 127.0.0.1 -U postgres; do
  attempt=$((attempt + 1))
  [ "$attempt" -lt 30 ] || { echo "The throwaway database did not start" >&2; exit 1; }
  sleep 1
done

export NODE_ENV=production JWT_SECRET=smoke-test-only
export DATABASE_URL=postgres://postgres:throwaway@127.0.0.1:55432/postgres

bun build src/server/index.ts --outfile="$runtime/server" --compile --minify-whitespace --target=bun
[ "$(uname)" != Darwin ] || codesign --force --sign - "$runtime/server" 2>/dev/null
cp -R dist drizzle "$runtime/"
(cd "$runtime" && exec ./server >server.log 2>&1) &
server=$!

attempt=0
until curl -fs -o /dev/null http://127.0.0.1:3000/healthz; do
  attempt=$((attempt + 1))
  if [ "$attempt" -ge 60 ]; then
    tail -n 40 "$runtime/server.log"
    exit 1
  fi
  sleep 1
done

user=$(run_sql "insert into users (email, name) values ('smoke@example.com', 'Smoke') returning id")
COOKIE="auth=$(USER_ID=$user bun -e "
  const { sessionJwt } = await import('./src/server/auth/session.ts');
  console.log(await sessionJwt().decorator.jwt.sign({ userId: process.env.USER_ID }));
")"
export COOKIE

echo "Signed in"
sh .github/workflows/check-pages.sh http://127.0.0.1:3000 || { tail -n 40 "$runtime/server.log"; exit 1; }
unset COOKIE
echo "Signed out"
sh .github/workflows/check-pages.sh http://127.0.0.1:3000
