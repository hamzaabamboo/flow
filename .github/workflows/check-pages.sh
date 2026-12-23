#!/bin/sh
# Fails unless every page answers 200 with rendered HTML.
# Usage: sh check-pages.sh <base-url>
# With COOKIE="auth=<session token>" the pages must also be rendered for a signed-in user.
set -eu

failed=0
for page in / /boards /tasks /habits /chat /login; do
  html=$(wget -q -T 20 -O - ${COOKIE:+--header "Cookie: $COOKIE"} "$1$page") || html=
  case "$html" in
    *'id="app"'*) result=OK ;;
    *) result=FAILED ;;
  esac
  if [ -n "${COOKIE:-}" ]; then
    case "$html" in
      *'"user":{'*) ;;
      *) result=FAILED ;;
    esac
  fi
  echo "$result $page"
  [ "$result" = OK ] || failed=1
done
exit "$failed"
