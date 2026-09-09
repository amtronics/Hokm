#!/bin/sh
set -eu

APP_DIR="${APP_DIR:-/opt/hokm}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:3001/health}"
: "${HOKM_IMAGE:?HOKM_IMAGE must be set to an immutable container tag}"

cd "$APP_DIR"
previous_image="$(docker inspect --format '{{.Config.Image}}' hokm 2>/dev/null || true)"
export HOKM_IMAGE

wait_for_health() {
  attempts=0
  while [ "$attempts" -lt 30 ]; do
    if curl --fail --silent --show-error 'http://127.0.0.1:3001/health' >/dev/null; then
      return 0
    fi
    attempts=$((attempts + 1))
    sleep 2
  done
  return 1
}

wait_for_public_health() {
  public_attempts=0
  while [ "$public_attempts" -lt 30 ]; do
    if curl --fail --silent "$HEALTH_URL" >/dev/null; then
      return 0
    fi
    public_attempts=$((public_attempts + 1))
    sleep 2
  done
  return 1
}

rollback() {
  if [ -z "$previous_image" ]; then
    printf '%s\n' 'The first deployment failed; there is no previous image to restore.' >&2
    return
  fi

  printf 'Rolling back to %s\n' "$previous_image" >&2
  HOKM_IMAGE="$previous_image" docker compose up -d --remove-orphans
  wait_for_health || printf '%s\n' 'Rollback container did not become healthy.' >&2
}

docker compose pull
docker compose up -d --remove-orphans

if ! wait_for_health; then
  printf 'Deployment health check failed for %s\n' "$HOKM_IMAGE" >&2
  rollback
  exit 1
fi

if ! wait_for_public_health; then
  printf 'Public health check failed for %s\n' "$HEALTH_URL" >&2
  rollback
  exit 1
fi

printf 'Deployed %s\n' "$HOKM_IMAGE"
