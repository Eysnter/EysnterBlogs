#!/usr/bin/env bash
set -euo pipefail
cd /opt/eysnter-blog
[[ ${1:-} =~ ^[a-f0-9]{40}$ ]] || exit 2
exec 9>.deploy.lock
flock -n 9 || exit 3
test -s api.env && test -s links.json || exit 4
previous=$(cat .active-release 2>/dev/null || true)
export RELEASE="$1"
docker compose config -q
docker compose pull
# Refuse a schema-incompatible release before replacing any running service.
# Run the explicit one-off maintenance command documented in backend/docs/schema-maintenance.md first.
if ! docker compose run --rm --no-deps api python -m app.services.schema_prepare --check; then
  echo 'Schema not ready; existing release left untouched. See backend/docs/schema-maintenance.md.' >&2
  exit 6
fi
start() {
  docker compose up -d --wait --wait-timeout 120 || return 1
  for attempt in {1..10}; do
    if curl -fsS --max-time 10 -o /dev/null http://127.0.0.1:13471/ &&
       curl -fsS --max-time 10 -o /dev/null http://127.0.0.1:15173/login &&
       curl -fsS --max-time 10 -o /dev/null http://127.0.0.1:15173/api/v1/site-config/public; then
      return 0
    fi
    sleep 2
  done
  return 1
}
if ! start; then
  if [[ $previous =~ ^[a-f0-9]{40}$ ]]; then
    export RELEASE="$previous"
    start || { echo 'Rollback failed' >&2; exit 5; }
  else
    docker compose stop
  fi
  exit 1
fi
printf '%s\n' "$RELEASE" > .active-release.tmp
mv .active-release.tmp .active-release
